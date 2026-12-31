import { internalMutation, mutation, query, type MutationCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";

import { refreshPreferred } from "./catalog";
import { scoreBands, TIERS } from "../site/rules.js";

type Old = { count: number; rate: number | null };
export const whole = (x: number, max: number) => Number.isInteger(x) && x >= 0 && x <= max;
export const MAX_REVIEWS = 10_000_000;
// Where each review range starts. Guesses used to be one of these ranges, so new ones get theirs too and can be compared.
const RANGES = [0, 10, 30, 100, 300, 1000, 3000];
const rangeOf = (reviews: number) => RANGES.filter(min => reviews >= min).length - 1;
export const aiGuess = (player: string, app: string, reviews: number) => {
  if (!player.startsWith("ai-")) throw new ConvexError(`Not an AI player: ${player}`);
  if (!whole(reviews, MAX_REVIEWS)) throw new ConvexError(`Bad number of reviews: ${reviews}`);
  return { player, app, reviews, count: rangeOf(reviews), rate: null, played: null, source: "ai" as const };
};

const existing = (ctx: MutationCtx, player: string, app: string) => ctx.db.query("guesses")
  .withIndex("by_player_app", q => q.eq("player", player).eq("app", app)).first();

// The first guess counts. Saving again changes nothing, so it's safe to retry.
async function store(ctx: MutationCtx, player: string, app: string, first: Old & { reviews?: number; source?: "human" }, played: Old | null) {
  if (!/^[0-9a-f-]{36}$/.test(player)) throw new ConvexError("Bad player id");
  const answer = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
  if (!answer) throw new ConvexError("Unknown game");
  if (!await existing(ctx, player, app)) {
    await ctx.db.insert("guesses", { player, app, ...first, played });
    if (first.reviews !== undefined) await refreshPreferred(ctx, [app], true);
  }
  return answer;
}

export const save = mutation({
  args: { player: v.string(), app: v.string(), reviews: v.number() },
  handler: async (ctx, { player, app, reviews }) => {
    if (!whole(reviews, MAX_REVIEWS)) throw new ConvexError("Incomplete guess");
    await store(ctx, player, app, { reviews, count: rangeOf(reviews), rate: null, source: "human" }, null);
    return null;
  },
});

// The histogram leaves AI guesses out once a game has this many human ones.
const ENOUGH_HUMANS = 30;
// The newest rows read per game: each kind of human row (marked, and unmarked from before there was a mark), and AI rows.
const MOST_READ = 1000;
// Where each bar starts: every third stop of the site's slider, so the bars are evenly spaced on it. Keep in step with BARS in site/result.js.
const BARS = [0, 15, 30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 15000, 30000, 60000, 120000];

// Past this many, one guess can't move the chart, so it comes from the tally.
const PLENTY = 200;
// New rows can arrive slightly out of order, and reading where they land would make people's guesses wait. Leave the newest.
const SETTLED = 10_000, BATCH = 4000, MOST_VALUES = 2000;
export const tallyOpen = internalMutation({
  args: {},
  handler: async ctx => {
    const open = await ctx.db.query("days").withIndex("by_state_day", q => q.eq("state", "open")).take(10);
    let due = 0;
    for (const app of new Set(open.flatMap(x => x.apps))) {
      const tally = await ctx.db.query("tallies").withIndex("by_app", q => q.eq("app", app)).unique();
      const fresh = await ctx.db.query("guesses").withIndex("by_app", q => q.eq("app", app)
        .gt("_creationTime", tally?.through ?? 0).lt("_creationTime", Date.now() - SETTLED)).first();
      if (fresh) { await ctx.scheduler.runAfter(0, internal.guesses.tally, { app }); due++; }
    }
    return due;
  },
});
export const tally = internalMutation({
  args: { app: v.string() },
  handler: async (ctx, { app }) => {
    const old = await ctx.db.query("tallies").withIndex("by_app", q => q.eq("app", app)).unique();
    const rows = await ctx.db.query("guesses").withIndex("by_app", q => q.eq("app", app)
      .gt("_creationTime", old?.through ?? 0).lt("_creationTime", Date.now() - SETTLED)).take(BATCH);
    if (!rows.length) return 0;
    const found = new Map((old?.values ?? []).map((value, i) => [value, old!.counts[i]]));
    let human = old?.human ?? 0;
    for (const x of rows) {
      if (x.source === "ai" || x.reviews === undefined) continue;
      // The slider has few stops, but any number can be typed. Round the rarest so this stays one small row.
      const value = found.has(x.reviews) || found.size < MOST_VALUES ? x.reviews : Number(x.reviews.toPrecision(2));
      found.set(value, (found.get(value) ?? 0) + 1);
      human++;
    }
    const row = { app, through: rows.at(-1)!._creationTime, human, values: [...found.keys()], counts: [...found.values()] };
    if (old) await ctx.db.replace("tallies", old._id, row); else await ctx.db.insert("tallies", row);
    if (rows.length === BATCH) await ctx.scheduler.runAfter(0, internal.guesses.tally, { app });
    return rows.length;
  },
});

// How many guesses fall in each bar. The player asking is left out, because the site adds their guess itself.
export const histogram = query({
  args: { app: v.string(), player: v.string() },
  handler: async (ctx, { app, player }) => {
    const tally = await ctx.db.query("tallies").withIndex("by_app", q => q.eq("app", app)).unique();
    const plenty = tally && tally.human >= PLENTY;
    const read = async (source: "human" | "ai" | undefined): Promise<[number, number][]> =>
      (await ctx.db.query("guesses").withIndex("by_app_source", q => q.eq("app", app).eq("source", source)).order("desc").take(MOST_READ))
        .flatMap(x => x.reviews === undefined || x.player === player ? [] : [[x.reviews, 1]]); // older rows have only a range
    const human = plenty ? tally.values.map((n, i): [number, number] => [n, tally.counts[i]]) : [...await read("human"), ...await read(undefined)];
    const ai = !plenty && human.length < ENOUGH_HUMANS ? await read("ai") : [];
    const bars = BARS.map(() => 0);
    const answer = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
    // Scoring is symmetric. Build the six ranges once, then count ties in each tier.
    const bands = answer && scoreBands(answer.n);
    const tiers = TIERS.map(() => 0);
    for (const [n, people] of [...human, ...ai]) {
      bars[BARS.filter(min => n >= min).length - 1] += people;
      const band = bands?.find(b => n >= b.low && n <= b.high);
      if (band) tiers[band.tier] += people;
    }
    return { bars, tiers, human: plenty ? tally.human : human.length, ai: ai.length };
  },
});

// Site versions from before the estimated distribution ask for this, and show the estimate without it.
// It read thousands of guesses for every visitor. Remove once nothing calls it.
export const scores = query({ args: { day: v.string(), player: v.string() }, handler: () => null });

// Guesses made by AI, to fill the histogram until there are enough human ones. Internal, so the website can't call it.
export const addAi = internalMutation({
  args: { guesses: v.array(v.object({ player: v.string(), app: v.string(), reviews: v.number() })) },
  handler: async (ctx, { guesses }) => {
    if (guesses.length > 500) throw new ConvexError("At most 500 guesses at a time");
    const added: string[] = [];
    for (const { player, app, reviews } of guesses) {
      const row = aiGuess(player, app, reviews);
      if (await existing(ctx, player, app)) continue;
      await ctx.db.insert("guesses", row);
      added.push(app);
    }
    await refreshPreferred(ctx, added, true);
    return { added: added.length, skipped: guesses.length - added.length };
  },
});

// Takes AI guesses out again, for one game or all of them. Run it until more is false. Human guesses can't match.
export const removeAi = internalMutation({
  args: { app: v.optional(v.string()) },
  handler: async (ctx, { app }) => {
    const rows = ctx.db.query("guesses");
    const found = await (app === undefined ? rows.withIndex("by_source", q => q.eq("source", "ai"))
      : rows.withIndex("by_app_source", q => q.eq("app", app).eq("source", "ai"))).take(501);
    const batch = found.slice(0, 500).filter(x => x.source === "ai");
    for (const { _id } of batch) await ctx.db.delete("guesses", _id);
    await refreshPreferred(ctx, batch.map(g => g.app));
    return { deleted: batch.length, more: found.length > 500 };
  },
});

// For site versions from before games.page included the answer. Remove once nothing calls it.
// They also guess a rating, and can guess again after a demo. Steam gives none under 10 reviews, so the first range has none.
const rating = v.union(v.null(), v.number());
const valid = (g: { count: number; rate: number | null }) =>
  whole(g.count, 6) && (g.count === 0 ? g.rate === null : g.rate !== null && whole(g.rate, 4));
export const reveal = mutation({
  args: {
    player: v.string(), app: v.string(), count: v.number(), rate: rating,
    played: v.union(v.null(), v.object({ count: v.number(), rate: rating })),
  },
  handler: async (ctx, { player, app, count, rate, played }) => {
    if (!/^[0-9a-f-]{36}$/.test(player)) throw new ConvexError("Bad player id");
    if (!valid({ count, rate }) || (played && !valid(played))) throw new ConvexError("Incomplete guess");
    const { _id, _creationTime, app: _app, ...result } = await store(ctx, player, app, { count, rate }, played);
    return result;
  },
});
