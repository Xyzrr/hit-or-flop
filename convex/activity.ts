import { v } from "convex/values";
import { internal } from "./_generated/api";
import { internalAction, internalMutation, internalQuery } from "./_generated/server";

const DAY = 86400000;
const sample = v.object({ play: v.union(v.number(), v.null()), size: v.number() });

// Minutes played by the authors of up to 100 recent reviews across all languages.
// Store only the aggregate. No reviewer IDs, text or individual playtimes.
export function medianPlaytime(reviews: { author?: { playtime_forever?: number } }[]) {
  const times = reviews.flatMap(r => {
    const minutes = r?.author?.playtime_forever;
    return typeof minutes === "number" && Number.isSafeInteger(minutes) && minutes >= 0 ? [minutes] : [];
  }).sort((a, b) => a - b);
  const size = times.length, mid = Math.floor(size / 2);
  if (size < 3) return { play: null, size };
  const minutes = (times[mid] + times[size - 1 - mid]) / 2;
  return { play: minutes < 60 ? minutes / 60 : Math.round(minutes / 6) / 10, size };
}

// Missing due dates sort first, including new games and all pre-migration rows.
export const pending = internalQuery({
  args: {},
  handler: async ctx => {
    const now = Date.now();
    const rows = await ctx.db.query("answers").withIndex("by_activityDue", q => q.lte("activityDue", now)).take(45);
    return rows.map(r => ({ app: r.app, reviews: !r.playAt || r.playAt <= now - 14 * DAY || (!r.play && r.n >= 3 && (r.playSample ?? 0) < 3) }));
  },
});

export const save = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), at: v.number(), players: v.optional(v.union(v.number(), v.null())), median: v.optional(sample), retry: v.boolean() })) },
  handler: async (ctx, { rows }) => {
    for (const { app, at, players, median, retry } of rows) {
      const row = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!row || (row.playersAt ?? 0) > at || (row.playAt ?? 0) > at) continue;
      await ctx.db.patch("answers", row._id, {
        activityDue: at + (retry ? DAY / 24 : DAY),
        ...(players !== undefined && { now: players, playersAt: at }),
        ...(median && { play: median.play, playAt: at, playSample: median.size }),
      });
    }
  },
});

async function read(path: string) {
  const response = await fetch("https://api.steampowered.com/" + path, { signal: AbortSignal.timeout(8000) });
  if (!response.ok) throw new Error("Steam HTTP " + response.status);
  return (await response.json()).response;
}

async function players(app: string) {
  const data = await read("ISteamUserStats/GetNumberOfCurrentPlayers/v1/?appid=" + encodeURIComponent(app));
  if (data?.result === 42) return null;
  if (data?.result !== 1 || !Number.isSafeInteger(data.player_count) || data.player_count < 0) throw new Error("Missing Steam player count");
  return data.player_count as number;
}

async function playtime(app: string) {
  const input = { appid: Number(app), languages: ["all"], filter: 1, num_per_page: 100 };
  const data = await read("IUserReviewsService/GetAppReviews/v1/?input_json=" + encodeURIComponent(JSON.stringify(input)));
  if (data?.total_matching === 0) return medianPlaytime([]);
  if (!Array.isArray(data?.reviews) || !data.reviews.length) throw new Error("Missing Steam reviews");
  return medianPlaytime(data.reviews);
}

export const refresh = internalAction({
  args: {},
  handler: async ctx => {
    const queue = await ctx.runQuery(internal.activity.pending, {});
    const rows = [], start = Date.now();
    for (const { app, reviews } of queue) {
      if (Date.now() - start > 48000) break;
      if (rows.length) await new Promise(done => setTimeout(done, 1000));
      const at = Date.now();
      const [count, times] = await Promise.allSettled([players(app), reviews ? playtime(app) : undefined]);
      const retry = count.status === "rejected" || times.status === "rejected";
      rows.push({ app, at, retry, players: count.status === "fulfilled" ? count.value : undefined,
        median: times.status === "fulfilled" ? times.value : undefined });
      if (retry) {
        const errors = [count, times].flatMap(x => x.status === "rejected" ? [String(x.reason)] : []);
        console.warn("Steam activity", app, errors);
        if (errors.some(e => e.includes("HTTP 429") || e.includes("HTTP 5"))) break;
      }
    }
    if (rows.length) await ctx.runMutation(internal.activity.save, { rows });
  },
});

// Bounded pages for checking a full refresh without exporting review or player data.
export const coverage = internalQuery({
  args: { cursor: v.optional(v.string()) },
  handler: async (ctx, { cursor }) => {
    const { page, isDone, continueCursor } = await ctx.db.query("answers").paginate({ cursor: cursor ?? null, numItems: 500 });
    return {
      next: isDone ? null : continueCursor, total: page.length,
      attempted: page.filter(r => r.activityDue !== undefined).length,
      players: page.filter(r => r.playersAt && r.now !== null).length,
      medians: page.filter(r => r.playAt && r.play !== null).length,
      incomplete: page.filter(r => r.activityDue && (!r.playersAt || !r.playAt)).length,
    };
  },
});
