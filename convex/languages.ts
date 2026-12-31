import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { languageWindow } from "./schema";
import { periodDate } from "../site/history.js";
import { v, type Infer } from "convex/values";

const names = new Map(Object.entries({
  schinese: "Simplified Chinese", tchinese: "Traditional Chinese", koreana: "Korean",
  brazilian: "Brazilian Portuguese", latam: "Latin American Spanish",
  sc_schinese: "Simplified Chinese",
}));

const codes = ("english schinese russian spanish brazilian german french japanese koreana polish tchinese " +
  "turkish italian latam thai ukrainian portuguese czech dutch swedish hungarian finnish danish norwegian " +
  "romanian indonesian vietnamese greek bulgarian arabic").split(" ");

type Counts = Map<string, number>;
const displayName = (code: string) => names.get(code) ?? code[0].toUpperCase() + code.slice(1);
export function breakdown(counts: Counts) {
  const total = [...counts.values()].reduce((a, b) => a + b, 0);
  const langs = [...counts].filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]).map(([code, n]) => ({
    name: displayName(code), share: 100 * n / total,
  }));
  return { total, langs };
}

type Page = {
  query_summary?: { total_reviews?: number };
  reviews?: { recommendationid: string; language: string; timestamp_created?: number }[];
  cursor?: string;
};
type Period = { from: string; by: "week" | "month" };
type Range = { date_range_start: number; date_range_end: number };
type Read = (language: string, cursor?: string, range?: Range) => Promise<Page>;

// Equal to the three largest languages plus Other is sufficient for the chart.
// For large games, ask Steam for whole-language counts until even the entire
// remainder couldn't displace the third largest. Never rank Other as a language.
// Steam includes both endpoints. Match the first chart bucket down to the second.
type Result = ReturnType<typeof breakdown> & { languageWindow?: Infer<typeof languageWindow> };
export async function lifetime(read: Read, period?: Period | null, summaryOnly = false): Promise<Result | null> {
  const range = period && {
    date_range_start: Date.parse(period.from) / 1000,
    date_range_end: periodDate(period, 1).getTime() / 1000 - 1,
  };
  const opening: Counts = new Map();
  let complete = !!range;
  let page = await read("all");
  const total = page.query_summary?.total_reviews;
  if (!total || !Number.isSafeInteger(total) || total < 0) return null;
  const counts: Counts = new Map();
  if (summaryOnly || total > 2000) {
    let remaining = total;
    for (const code of codes) {
      const n = (await read(code)).query_summary?.total_reviews;
      if (n == null || !Number.isSafeInteger(n) || n < 0 || n > remaining) return null;
      if (n) counts.set(code, n);
      remaining -= n;
      if (!remaining || [...counts.values()].sort((a, b) => b - a)[2] >= remaining) break;
    }
    if (remaining) counts.set("other", remaining);
    if (range) {
      // Only the individually labeled languages need another request. The rest
      // share a single Other pennant, including languages outside our code list.
      const size = async (code: string) => (await read(code, undefined, range)).query_summary?.total_reviews;
      const first = await size("all");
      if (first == null || !Number.isSafeInteger(first) || first < 0 || first > total) return null;
      let left = first, capacity = total;
      const named = [...counts].filter(([code]) => code !== "other").sort((a, b) => b[1] - a[1]);
      for (const [code, n] of named.slice(0, counts.size > 4 ? 3 : 4)) {
        const value = left ? await size(code) : 0;
        if (value == null || !Number.isSafeInteger(value) || value < 0 || value > Math.min(n, left)) return null;
        opening.set(code, value);
        left -= value;
        capacity -= n;
      }
      if (left > capacity) return null;
      if (left) opening.set("other", left);
    }
  } else {
    // Steam may return short pages. Deduplicate by review ID and reject incomplete walks.
    const seen = new Set<string>();
    for (let i = 0; i < 35; i++) {
      const before = seen.size;
      for (const { recommendationid, language, timestamp_created } of page.reviews ?? []) {
        if (!recommendationid || !language || seen.has(recommendationid)) continue;
        seen.add(recommendationid);
        if (range) {
          if (!timestamp_created || timestamp_created < range.date_range_start) complete = false;
          else if (timestamp_created <= range.date_range_end) opening.set(language, (opening.get(language) ?? 0) + 1);
        }
        counts.set(language, (counts.get(language) ?? 0) + 1);
      }
      if (seen.size >= total || seen.size === before || !page.cursor) break;
      page = await read("all", page.cursor);
    }
    // Some games have fewer pageable reviews than Steam reports. Retry once
    // using independent summary counts instead of extrapolating partial pages.
    if (period && (seen.size !== total || !complete)) return lifetime(read, period, true);
    if (seen.size !== total) return null;
  }
  return {
    ...breakdown(counts),
    ...(period && complete && { languageWindow: {
      ...period, first: [...opening].map(([code, count]) => ({ name: displayName(code), count })),
    } }),
  };
}

export const periodFor = internalQuery({
  args: { app: v.string() },
  handler: async (ctx, { app }): Promise<Period | null> => {
    const h = await ctx.db.query("histories").withIndex("by_app", q => q.eq("app", app)).unique();
    return h && { by: h.by, from: h.from };
  },
});

export const pending = internalQuery({
  args: {},
  handler: async ctx => {
    const rows = await ctx.db.query("answers").withIndex("by_lifetimeDue", q => q.lte("lifetimeDue", Date.now())).take(30);
    return rows.map(r => r.app);
  },
});

export const save = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), result: v.union(v.null(), v.object({
    languageWindow: v.optional(languageWindow), total: v.number(), langs: v.array(v.object({ name: v.string(), share: v.number() })),
  })) })) },
  handler: async (ctx, { rows }) => {
    for (const { app, result } of rows) {
      const row = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!row) continue;
      // Steam can receive more reviews while a Daily's scoring total is frozen.
      const days = result || !row.n ? 14 : 1;
      await ctx.db.patch("answers", row._id, {
        lifetimeDue: Date.now() + days * 86400000, languageDue: undefined,
        ...(result && { langs: result.langs, languageWindow: result.languageWindow, languageTotal: result.total, languageSample: undefined }),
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
        const period = await ctx.runQuery(internal.languages.periodFor, { app });
        const result = await lifetime(async (language, cursor, range) => {
          if (calls++) await new Promise(done => setTimeout(done, 1200));
          const input = { appid: Number(app), languages: [language], filter: 1, num_per_page: language === "all" && !range ? 100 : 1, cursor, ...range };
          const res = await fetch("https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?input_json=" +
            encodeURIComponent(JSON.stringify(input)), { signal: AbortSignal.timeout(8000) });
          if (res.status === 429 || res.status >= 500) throw new Error("Steam returned " + res.status);
          return res.ok ? (await res.json()).response ?? {} : {};
        }, period);
        rows.push({ app, result });
      } catch (err) {
        console.warn("Steam language lookup failed", app, String(err));
        break;
      }
    }
    return rows.length ? await ctx.runMutation(internal.languages.save, { rows }) : 0;
  },
});
