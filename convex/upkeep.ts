import { internalMutation, internalQuery, query, type MutationCtx, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { MAX_REVIEWS, whole } from "./guesses";
import { hasStarted } from "./daily";
import { type Listed, PART, relist } from "./catalog";
import type { Doc } from "./_generated/dataModel";

// Keeps the games fresh and brings in new ones, once a day: counts (every game's reviews), then pick (choose new games),
// then add (a few at a time). Each step saves its work and schedules the next one together, so a stopped run carries on where it was.
const MINUTE = 6e4, HOUR = 60 * MINUTE;
const EVERY = 20 * HOUR; // checked hourly, so a run and its retries fit inside a day
const LEASE = 15 * MINUTE; // longer than any step takes. After it, the step is taken to have died.
const WAITS = [5 * MINUTE, 15 * MINUTE, HOUR, 6 * HOUR];

const job = (ctx: QueryCtx) => ctx.db.query("jobs").withIndex("by_name", q => q.eq("name", "steam")).unique();
async function mine(ctx: QueryCtx, run: number) {
  const x = await job(ctx);
  return x && x.run === run && x.phase !== "idle" ? x : null;
}
type Job = Doc<"jobs">;
async function proceed(ctx: MutationCtx, x: Job, change: Partial<Job>) {
  const next = { failures: 0, until: Date.now() + LEASE, ...change };
  await ctx.db.patch("jobs", x._id, next);
  if ((next.phase ?? x.phase) !== "idle") await ctx.scheduler.runAfter(2000, internal.steam.step, { run: x.run });
}

// Every hour. Starts the day's run, or picks up one that stopped. Two at once can't both start, because each reads and changes the same row.
export const start = internalMutation({
  args: { now: v.optional(v.boolean()) }, // now: don't wait for the day to pass
  handler: async (ctx, args) => {
    const old = await job(ctx), now = Date.now();
    if (old && old.phase !== "idle" && old.until > now) return "running";
    if (old?.retryAt && old.retryAt > now && !args.now) return "waiting";
    if (old?.phase === "idle" && !args.now && old.startedAt > now - EVERY) return "fresh";
    const run = (old?.run ?? 0) + 1, until = now + LEASE;
    const begin = { phase: "counts" as const, cursor: null, queue: [], startedAt: now, asked: 0, answered: 0, changed: 0, added: 0, failures: 0 };
    if (!old) await ctx.db.insert("jobs", { name: "steam", run, until, ...begin });
    else await ctx.db.patch("jobs", old._id, { run, until, retryAt: undefined, ...old.phase === "idle" && begin });
    await ctx.scheduler.runAfter(0, internal.steam.step, { run });
    return old && old.phase !== "idle" ? "resumed" : "started";
  },
});
export const current = internalQuery({
  args: { run: v.number() },
  handler: async (ctx, { run }) => { const x = await mine(ctx, run); return x && { phase: x.phase, cursor: x.cursor, queue: x.queue }; },
});

// Everyone plays a day's games against the same numbers, so those stay put from when the day starts until it's over everywhere.
async function frozen(ctx: QueryCtx) {
  const open = await ctx.db.query("days").withIndex("by_state_day", q => q.eq("state", "open")).take(10);
  // A day can have started without having been opened yet.
  const next = await ctx.db.query("days").withIndex("by_state_day", q => q.eq("state", undefined)).take(3);
  return new Set([...open, ...next.filter(x => hasStarted(x.day))].flatMap(x => x.apps));
}
export const batch = internalQuery({
  args: { cursor: v.union(v.null(), v.string()) },
  handler: async (ctx, { cursor }) => {
    const got = await ctx.db.query("games").withIndex("by_order").paginate({ cursor, numItems: PART }), still = await frozen(ctx);
    // As many as fit one part of the catalog, so each part is written at most once a run.
    // n is a copy of the answer's, so there's no need to read all the answers too. Rows without it are saved as changed.
    const rows = got.page.filter(x => !still.has(x.app)).map(x => ({ app: x.app, n: x.n ?? null }));
    return { rows, next: got.isDone ? null : got.continueCursor };
  },
});
// Which changed games have a review history that no longer fits: missing, or over 10% behind. A few a step, and the rest another day.
export const outgrown = internalQuery({
  args: { rows: v.array(v.object({ app: v.string(), n: v.number(), pct: v.union(v.null(), v.number()) })) },
  handler: async (ctx, { rows }) => {
    const found = [];
    for (const { app, n } of rows) {
      const past = await ctx.db.query("histories").withIndex("by_app", q => q.eq("app", app)).unique();
      const sum = past ? [...past.up, ...past.down].reduce((a, b) => a + b, 0) : 0;
      if (n > 0 && Math.abs(n - sum) > Math.max(3, n * .1)) found.push({ app, off: Math.abs(n - sum) / n });
    }
    return found.sort((a, b) => b.off - a.off).slice(0, 40).map(x => x.app);
  },
});
const historyRow = v.object({ app: v.string(), by: v.union(v.literal("week"), v.literal("month")), from: v.string(), end: v.string(), up: v.array(v.number()), down: v.array(v.number()) });
// fresh holds only the games whose count changed, usually a few in a hundred. The rest cost no reads or writes here.
export const saveCounts = internalMutation({
  args: {
    run: v.number(), next: v.union(v.null(), v.string()), asked: v.number(), answered: v.number(),
    fresh: v.array(v.object({ app: v.string(), n: v.number(), pct: v.union(v.null(), v.number()) })), histories: v.array(historyRow),
  },
  handler: async (ctx, { run, next, asked, answered, fresh, histories }) => {
    const x = await mine(ctx, run);
    if (!x) return;
    const still = await frozen(ctx);
    const relisted: Listed[] = [];
    let changed = 0;
    for (const { app, n, pct } of fresh) {
      if (still.has(app) || !whole(n, MAX_REVIEWS)) continue;
      const answer = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
      const game = await ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!answer || !game) continue;
      // Counts dip a little when reviews are deleted. Losing half of them is a mistake somewhere, so keep what we had.
      if (answer.n >= 20 && n < answer.n / 2) { console.warn(`${app} went from ${answer.n} reviews to ${n}. Kept the old count.`); continue; }
      if (answer.n !== n || answer.pct !== pct) { await ctx.db.patch("answers", answer._id, { n, pct }); changed++; }
      if (game.n !== n) { await ctx.db.patch("games", game._id, { n }); relisted.push({ ...game, n }); }
      const past = histories.find(h => h.app === app);
      if (!past) continue;
      const old = await ctx.db.query("histories").withIndex("by_app", q => q.eq("app", app)).unique();
      if (old) await ctx.db.replace("histories", old._id, past); else await ctx.db.insert("histories", past);
    }
    await relist(ctx, relisted);
    const all = { asked: x.asked + asked, answered: x.answered + answered, changed: x.changed + changed };
    if (next) return await proceed(ctx, x, { cursor: next, ...all });
    // A few games leave the store. If a tenth didn't answer, something else is wrong, and this doesn't count as a refresh.
    const good = all.answered >= all.asked * .9;
    if (!good) console.error(`Steam answered for only ${all.answered} of ${all.asked} games.`);
    await proceed(ctx, x, { phase: "pick", cursor: null, ...all, ...good && { countedAt: x.startedAt } });
  },
});

// Which of these we've never had or passed over.
export const unknown = internalQuery({
  args: { apps: v.array(v.string()) },
  handler: async (ctx, { apps }) => {
    // Every row is tiny next to a page, and there's one lookup per app and table, so the most-played 1,800 are plenty.
    const found = await Promise.all(apps.slice(0, 1800).map(async app =>
      await ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).first() || await ctx.db.query("skipped").withIndex("by_app", q => q.eq("app", app)).first() ? [] : [app]));
    return found.flat();
  },
});
export const savePicks = internalMutation({
  args: { run: v.number(), queue: v.array(v.string()) },
  handler: async (ctx, { run, queue }) => {
    const x = await mine(ctx, run);
    if (x) await proceed(ctx, x, queue.length ? { phase: "add", queue } : { phase: "idle", addedAt: Date.now() });
  },
});
export const saveAdded = internalMutation({
  args: { run: v.number(), apps: v.array(v.string()), added: v.number(), skipped: v.array(v.object({ app: v.string(), why: v.string() })) },
  handler: async (ctx, { run, apps, added, skipped }) => {
    const x = await mine(ctx, run);
    if (!x) return;
    for (const row of skipped) await ctx.db.insert("skipped", row);
    for (const app of apps) {
      const why = skipped.find(row => row.app === app)?.why;
      for (const row of await ctx.db.query("suggestions").withIndex("by_app", q => q.eq("app", app)).take(100))
        if (row.state === "queued") await ctx.db.patch("suggestions", row._id, why ? { state: "no", why } : { state: "added" });
    }
    const queue = x.queue.filter(app => !apps.includes(app));
    await proceed(ctx, x, { queue, added: x.added + added, ...!queue.length && { phase: "idle", addedAt: Date.now() } });
  },
});
// Steam is down or asks us to slow down: wait, longer each time, and carry on from the same place. The site keeps the last good numbers.
export const failed = internalMutation({
  args: { run: v.number(), why: v.string(), steam: v.boolean(), wait: v.union(v.null(), v.number()) },
  handler: async (ctx, { run, why, steam, wait }) => {
    const x = await mine(ctx, run);
    if (!x) return;
    console.error(`Upkeep stopped at ${x.phase}: ${why}`);
    const failures = x.failures + 1;
    // The same mistake of our own four times over won't fix itself, so leave that part until tomorrow.
    if (!steam && failures >= WAITS.length) return await proceed(ctx, x, { ...x.phase === "counts" ? { phase: "pick", cursor: null } : { phase: "idle", queue: [] }, lastError: why });
    const retryAt = Date.now() + Math.max(wait ?? 0, WAITS[Math.min(failures, WAITS.length) - 1]);
    await ctx.db.patch("jobs", x._id, { failures, retryAt, until: 0, lastError: why });
    await ctx.scheduler.runAt(retryAt + 1000, internal.upkeep.start, {});
  },
});

// For checking on the site from outside. It says nothing about which games are coming.
export const health = query({
  args: {},
  handler: async ctx => {
    const x = await job(ctx), last = await ctx.db.query("days").withIndex("by_day").order("desc").first();
    return {
      plannedThrough: last?.day ?? null,
      reviewsCheckedAt: x?.countedAt ?? null, gamesAddedAt: x?.addedAt ?? null,
      lastRun: x && { startedAt: x.startedAt, phase: x.phase, asked: x.asked, answered: x.answered, changed: x.changed, added: x.added, failures: x.failures },
    };
  },
});
