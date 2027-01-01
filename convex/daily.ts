import { internalMutation, query, type QueryCtx } from "./_generated/server";
import { v } from "convex/values";

// One day's six games. Only days that have started somewhere can be read, so nobody can look ahead.
export const get = query({
  args: { day: v.string() },
  handler: async (ctx, { day }) => {
    const found = await ctx.db.query("days").withIndex("by_day", q => q.eq("day", day)).unique();
    if (!found?.state) return null;
    const games = await Promise.all(found.apps.map(app => ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).unique()));
    return { day, number: found.number, games: games.flatMap(x => { if (!x) return []; const { _id, _creationTime, order, ...game } = x; return [game]; }) };
  },
});

// Browse without downloading the games, hints or answers for unplayed rounds.
export const archive = query({
  args: { before: v.string() },
  handler: async (ctx, { before }) => {
    const end = before < dateIn(15) ? before : dateIn(15);
    const rows = await ctx.db.query("days").withIndex("by_day", q => q.lt("day", end))
      .order("desc").filter(q => q.neq(q.field("state"), undefined)).take(21);
    const days = rows.slice(0, 20).map(({ day, number, apps }) => ({ day, number, apps }));
    return { days, next: rows.length > 20 ? days[19].day : null };
  },
});

const MOST_DAYS = 400;
// Games in days that aren't over yet. Free play leaves them out until then, so it can't spoil a daily.
export async function reserved(ctx: QueryCtx) {
  const read = (state: "open" | undefined) => ctx.db.query("days").withIndex("by_state_day", q => q.eq("state", state)).take(MOST_DAYS);
  return new Set([...await read("open"), ...await read(undefined)].flatMap(x => x.apps));
}

export const dateIn = (hours: number) => new Date(Date.now() + hours * 36e5).toISOString().slice(0, 10);
// Whether a day has begun in any time zone, or is about to: the same moment tick opens it.
export const hasStarted = (day: string) => day <= dateIn(15);
// Runs every hour. Each player's day starts at their own midnight, so a day is open from when it begins in the first
// time zone (UTC+14, and an hour early in case this runs late) until it has ended in the last one (UTC-12).
export const tick = internalMutation({
  args: {},
  handler: async ctx => {
    const today = dateIn(15), last = dateIn(-12);
    const starting = await ctx.db.query("days").withIndex("by_state_day", q => q.eq("state", undefined).lte("day", today)).take(MOST_DAYS);
    const ending = await ctx.db.query("days").withIndex("by_state_day", q => q.eq("state", "open").lt("day", last)).take(MOST_DAYS);
    for (const x of starting) await ctx.db.patch("days", x._id, { state: x.day < last ? "over" : "open" });
    for (const x of ending) await ctx.db.patch("days", x._id, { state: "over" });
    return { started: starting.length, ended: ending.length };
  },
});
