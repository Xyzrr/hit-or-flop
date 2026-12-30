import { action, internalMutation, internalQuery, type QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { ConvexError, v } from "convex/values";
import type { Id } from "./_generated/dataModel";
import { Busy, countOf, DAY, gameFrom, items, read, TOP, YOUNGEST } from "./steam";

// Games people suggest. Nothing joins until we approve it. Then it goes to the front of the next daily intake in upkeep.ts,
// and joins the pool like any other. Nothing here can put a game in the daily. To see what's waiting, and decide:
//   npx convex run suggestions:waiting '{}' --prod
//   npx convex run suggestions:decide '{"approve": ["620"], "decline": ["440"]}' --prod
const PER_MINUTE = 10, PER_DAY = 300, A_DAY = 12;

const have = (ctx: QueryCtx, app: string) => ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).first();
const passed = (ctx: QueryCtx, app: string) => ctx.db.query("skipped").withIndex("by_app", q => q.eq("app", app)).first();
const state = v.union(v.literal("note"), v.literal("here"), v.literal("review"), v.literal("queued"), v.literal("added"), v.literal("no"));

export const begin = internalMutation({
  args: { text: v.string(), dev: v.boolean() },
  handler: async (ctx, { text, dev }) => {
    // Anyone can write here without a profile, and most suggestions ask Steam something.
    const since = (ms: number, most: number) => ctx.db.query("suggestions").withIndex("by_creation_time", q => q.gt("_creationTime", Date.now() - ms)).take(most);
    if ((await since(6e4, PER_MINUTE)).length >= PER_MINUTE || (await since(DAY, PER_DAY)).length >= PER_DAY)
      throw new ConvexError("We’re getting a lot of suggestions. Please try again later.");
    return await ctx.db.insert("suggestions", { text, dev, state: "note" });
  },
});
const DECLINED = "declined by hand";
// Whether we already have this game, or have already passed it over.
export const known = internalMutation({
  args: { id: v.id("suggestions"), app: v.string() },
  handler: async (ctx, { id, app }): Promise<Verdict | null> => {
    const game = await have(ctx, app), skipped = game ? null : await passed(ctx, app) ??
      (await ctx.db.query("suggestions").withIndex("by_app", q => q.eq("app", app)).take(200)).find(x => x.why === DECLINED);
    await ctx.db.patch("suggestions", id, { app, ...game && { state: "here" as const }, ...skipped && { state: "no" as const, why: skipped.why! } });
    return game ? { state: "here", name: game.name } : skipped ? { state: "no", why: say(skipped.why!) } : null;
  },
});
export const settle = internalMutation({
  args: { id: v.id("suggestions"), state, name: v.optional(v.string()), why: v.optional(v.string()), due: v.optional(v.number()) },
  handler: async (ctx, { id, ...change }) => { await ctx.db.patch("suggestions", id, change); },
});
// The next approved ones for the daily intake, oldest first.
export const next = internalQuery({
  args: {},
  handler: async ctx => {
    const waiting = await ctx.db.query("suggestions").withIndex("by_state_due", q => q.eq("state", "queued").lte("due", Date.now())).take(200);
    const apps = [];
    for (const app of new Set(waiting.map(x => x.app!))) {
      if (apps.length < A_DAY && !await have(ctx, app) && !await passed(ctx, app)) apps.push(app);
    }
    return apps;
  },
});
// Each game once, most suggested first, then the notes.
export const waiting = internalQuery({
  args: {},
  handler: async ctx => {
    const all = (kind: "review" | "note") => ctx.db.query("suggestions").withIndex("by_state_due", q => q.eq("state", kind)).take(1000);
    const games = new Map<string, { app: string; name?: string; link: string; times: number; dev: boolean; said: string[] }>();
    for (const x of await all("review")) {
      const game = games.get(x.app!) ?? { app: x.app!, name: x.name, link: `https://store.steampowered.com/app/${x.app}`, times: 0, dev: false, said: [] };
      game.times++;
      game.name ??= x.name;
      game.dev ||= x.dev;
      if (game.said.length < 5) game.said.push(x.text);
      games.set(x.app!, game);
    }
    return { games: [...games.values()].sort((a, b) => b.times - a.times), notes: (await all("note")).map(x => x.text) };
  },
});
export const decide = internalMutation({
  args: { approve: v.optional(v.array(v.string())), decline: v.optional(v.array(v.string())) },
  handler: async (ctx, { approve = [], decline = [] }) => {
    const done = { approved: [] as string[], declined: [] as string[], notWaiting: [] as string[] };
    for (const app of new Set([...approve, ...decline])) {
      const rows = (await ctx.db.query("suggestions").withIndex("by_app", q => q.eq("app", app)).take(1000)).filter(x => x.state === "review");
      const yes = !decline.includes(app); // in both lists, no wins
      for (const x of rows) await ctx.db.patch("suggestions", x._id, yes ? { state: "queued", due: x.due ?? Date.now() } : { state: "no", why: DECLINED });
      done[!rows.length ? "notWaiting" : yes ? "approved" : "declined"].push(app);
    }
    return done;
  },
});

type Verdict = { state: "note" | "here" | "review" | "no"; name?: string; why?: string };
// gameFrom's reasons, for the person who suggested the game.
const REASONS: [RegExp, string][] = [
  [/safe to stream|sexual|nud/i, "Its store page is marked as adult."],
  [/released game/, "It isn’t out yet. Send it again once it has launched."],
  [/full game in English/, "We need a full game with a store page in English."],
  [/trailer or too few/, "Its store page needs a trailer and at least five screenshots."],
  [/too little text/, "Its store page needs a longer description."],
  [/a hint|after launch/, "Its store page gives away how it did."],
  [/no price/, "It isn’t for sale on Steam right now."],
  [/too many reviews/, "It has more reviews than our slider goes up to."],
];
const say = (why: string) => REASONS.find(([words]) => words.test(why))?.[1] ?? "It doesn’t suit the game.";

export const linked = (text: string) => /(?:store\.steampowered|steamcommunity)\.com\/(?:agecheck\/)?app\/([1-9]\d{0,9})\b/i.exec(text)?.[1] ?? null;
const plain = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[^\p{L}\p{N}]/gu, "");
// A name on its own counts when it's one game's whole name, or the start of only one. Demos and soundtracks add to their game's name.
async function named(text: string) {
  const words = plain(text);
  if (text.length > 80 || text.includes("\n") || words.length < 2) return null;
  const got = await read(`https://store.steampowered.com/api/storesearch/?term=${encodeURIComponent(text)}&cc=us&l=english`);
  const found: { id: number; name: string }[] = (got?.items ?? []).filter((x: any) => x?.type === "app" && Number.isInteger(x.id) && typeof x.name === "string");
  const starts = found.filter(x => plain(x.name).startsWith(words)).sort((a, b) => a.name.length - b.name.length);
  const one = found.find(x => plain(x.name) === words) ?? (words.length >= 5 && starts.every(x => plain(x.name).startsWith(plain(starts[0].name))) ? starts[0] : null);
  return one && String(one.id);
}
async function look(app: string): Promise<Verdict & { raw?: string; due?: number }> {
  const item = (await items([app], true)).get(app), count = countOf(item);
  const d = (await read(`https://store.steampowered.com/api/appdetails?appids=${app}&cc=us&l=english`))?.[app]?.data;
  if (!d) return { state: "no", raw: "not on Steam", why: "We couldn’t find that game on Steam." };
  const name = typeof d.name === "string" ? d.name : undefined;
  const game = d.release_date?.coming_soon || count ? gameFrom(d, count ?? { n: 0, pct: null }, null, null) : "no review count";
  const raw = typeof game === "string" ? game : count!.n > TOP ? "too many reviews" : null;
  if (raw) return { state: "no", name, raw, why: say(raw) };
  // The reveal needs a full first week.
  return { state: "review", name, due: Math.max(Date.now(), (item?.release?.steam_release_date ?? 0) * 1000 + YOUNGEST * DAY) };
}

export const suggest = action({
  args: { text: v.string(), dev: v.boolean() },
  handler: async (ctx, args): Promise<Verdict> => {
    const text = args.text.trim();
    if (text.length < 2 || text.length > 500) throw new ConvexError("Use 2–500 characters.");
    const id: Id<"suggestions"> = await ctx.runMutation(internal.suggestions.begin, { text, dev: args.dev });
    let app = linked(text);
    try {
      app ??= await named(text);
      if (!app) return { state: "note" };
      const had = await ctx.runMutation(internal.suggestions.known, { id, app });
      if (had) return had;
      const { raw, due, ...verdict } = await look(app);
      await ctx.runMutation(internal.suggestions.settle, { id, state: verdict.state, name: verdict.name, why: raw, due });
      return verdict;
    } catch (e) {
      if (!(e instanceof Busy)) throw e;
      // Steam is busy. The intake looks at an approved game itself anyway.
      if (!app) return { state: "note" };
      await ctx.runMutation(internal.suggestions.settle, { id, state: "review", due: Date.now() });
      return { state: "review" };
    }
  },
});
