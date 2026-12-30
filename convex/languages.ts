import { internalAction, internalMutation, internalQuery } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";

const names = new Map(Object.entries({
  schinese: "Simplified Chinese", tchinese: "Traditional Chinese", koreana: "Korean",
  brazilian: "Brazilian Portuguese", latam: "Latin American Spanish",
  sc_schinese: "Simplified Chinese",
}));

// One recent page from Steam. Keep only aggregates, never the review text or author.
export function breakdown(languages: string[]) {
  const counts = new Map<string, number>();
  for (const language of languages) {
    if (!language) continue;
    const name = names.get(language) ?? language[0].toUpperCase() + language.slice(1);
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  const sample = [...counts.values()].reduce((a, b) => a + b, 0);
  const langs = [...counts].sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, share: 100 * count / sample }));
  return { sample, langs };
}

export const pending = internalQuery({
  args: {},
  handler: async ctx => {
    const rows = await ctx.db.query("answers").withIndex("by_languageDue", q => q.lte("languageDue", Date.now())).take(30);
    return rows.map(r => r.app);
  },
});

export const save = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), languages: v.array(v.string()) })) },
  handler: async (ctx, { rows }) => {
    let saved = 0;
    for (const { app, languages } of rows) {
      const row = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!row) continue;
      // Daily totals are frozen while Steam continues to receive reviews.
      const { sample, langs } = breakdown(languages.slice(0, row.n));
      if (sample) saved++;
      const days = sample || !row.n ? 14 : 1;
      await ctx.db.patch("answers", row._id, {
        languageDue: Date.now() + days * 86400000,
        ...(sample ? { langs, languageSample: sample } : {}),
      });
    }
    return saved;
  },
});

export const refresh = internalAction({
  args: { apps: v.optional(v.array(v.string())) },
  handler: async (ctx, { apps }): Promise<number> => {
    const queue = apps ?? await ctx.runQuery(internal.languages.pending, {});
    const rows = [];
    for (const app of queue) {
      if (rows.length) await new Promise(done => setTimeout(done, 1500));
      const input = { appid: Number(app), languages: ["all"], filter: 1, num_per_page: 100 };
      try {
        const res = await fetch("https://api.steampowered.com/IUserReviewsService/GetAppReviews/v1/?input_json=" +
          encodeURIComponent(JSON.stringify(input)), { signal: AbortSignal.timeout(8000) });
        if (res.status === 429 || res.status >= 500) {
          console.warn("Steam reviews unavailable", res.status);
          break;
        }
        const data = res.ok ? (await res.json()).response : null;
        const languages = (data?.reviews ?? []).map((r: { language?: string }) => r.language).filter(Boolean);
        rows.push({ app, languages });
      } catch (err) {
        console.warn("Steam language lookup failed", app, String(err));
        break;
      }
    }
    return rows.length ? await ctx.runMutation(internal.languages.save, { rows }) : 0;
  },
});
