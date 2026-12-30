import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

const names = new Map(Object.entries({
  schinese: "Simplified Chinese", tchinese: "Traditional Chinese", koreana: "Korean",
  brazilian: "Brazilian Portuguese", latam: "Latin American Spanish",
  sc_schinese: "Simplified Chinese",
}));

const codes = ("english schinese russian spanish brazilian german french japanese koreana polish tchinese " +
  "turkish italian latam thai ukrainian portuguese czech dutch swedish hungarian finnish danish norwegian " +
  "romanian indonesian vietnamese greek bulgarian arabic").split(" ");

type Counts = Map<string, number>;
export function breakdown(counts: Counts) {
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const langs = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([code, n]) => ({
    name: names.get(code) ?? code[0].toUpperCase() + code.slice(1), share: 100 * n / total,
  }));
  return { total, langs };
}

type Page = {
  query_summary?: { total_reviews?: number };
  reviews?: { recommendationid: string; language: string }[];
  cursor?: string;
};
type Read = (language: string, cursor?: string) => Promise<Page>;

// Equal to the three largest languages plus Other is sufficient for the chart.
// For large games, ask Steam for whole-language counts until even the entire
// remainder couldn't displace the third largest. Never rank Other as a language.
export async function lifetime(read: Read) {
  let page = await read("all");
  const total = page.query_summary?.total_reviews;
  if (!total || !Number.isSafeInteger(total) || total < 0) return null;
  const counts: Counts = new Map();
  if (total > 3000) {
    let remaining = total;
    for (const code of codes) {
      const n = (await read(code)).query_summary?.total_reviews;
      if (n == null || !Number.isSafeInteger(n) || n < 0 || n > remaining) return null;
      if (n) counts.set(code, n);
      remaining -= n;
      if (!remaining || [...counts.values()].sort((a, b) => b - a)[2] >= remaining) break;
    }
    if (remaining) counts.set("other", remaining);
  } else {
    // Steam may return short pages. Deduplicate by review ID and reject incomplete walks.
    const seen = new Set<string>();
    for (let i = 0; i < 35; i++) {
      const before = seen.size;
      for (const { recommendationid, language } of page.reviews ?? []) {
        if (!recommendationid || !language || seen.has(recommendationid)) continue;
        seen.add(recommendationid);
        counts.set(language, (counts.get(language) ?? 0) + 1);
      }
      if (seen.size >= total || seen.size === before || !page.cursor) break;
      page = await read("all", page.cursor);
    }
    if (seen.size !== total) return null;
  }
  return breakdown(counts);
}

export const pending = internalQuery({
  args: {},
  handler: async ctx => {
    const rows = await ctx.db.query("answers").withIndex("by_lifetimeDue", q => q.lte("lifetimeDue", Date.now())).take(30);
    return rows.map(r => r.app);
  },
});

export const save = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), result: v.union(v.null(), v.object({
    total: v.number(), langs: v.array(v.object({ name: v.string(), share: v.number() })),
  })) })) },
  handler: async (ctx, { rows }) => {
    for (const { app, result } of rows) {
      const row = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!row) continue;
      // Steam can receive more reviews while a Daily's scoring total is frozen.
      const days = result || !row.n ? 14 : 1;
      await ctx.db.patch("answers", row._id, {
        lifetimeDue: Date.now() + days * 86400000, languageDue: undefined,
        ...(result && { langs: result.langs, languageTotal: result.total, languageSample: undefined }),
      });
    }
    return rows.filter(x => x.result).length;
  },
});

export const refresh = internalAction({
  args: { apps: v.optional(v.array(v.string())) },
  handler: async (ctx, { apps }): Promise<number> => {
    const queue = apps ?? await ctx.runQuery(internal.languages.pending, {});
    const rows = [];
    let calls = 0;
    for (const app of queue) {
      if (!apps && calls >= 30) break;
      try {
        const result = await lifetime(async (language, cursor) => {
          if (calls++) await new Promise(done => setTimeout(done, 1200));
          const input = { appid: Number(app), languages: [language], filter: 1, num_per_page: language === "all" ? 100 : 1, cursor };
          const res = await fetch("https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?input_json=" +
            encodeURIComponent(JSON.stringify(input)), { signal: AbortSignal.timeout(8000) });
          if (res.status === 429 || res.status >= 500) throw new Error("Steam returned " + res.status);
          return res.ok ? (await res.json()).response ?? {} : {};
        });
        rows.push({ app, result });
      } catch (err) {
        console.warn("Steam language lookup failed", app, String(err));
        break;
      }
    }
    return rows.length ? await ctx.runMutation(internal.languages.save, { rows }) : 0;
  },
});
