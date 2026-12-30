import { internalMutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";
import { aiGuess, MAX_REVIEWS, whole } from "./guesses";
import { hasDailyDemo } from "../suits.mjs";
import { hasStarted } from "./daily";
import { type Listed, PART, relist, replacePart, hasGuess, refreshPreferred } from "./catalog";
import schema from "./schema";
import type { Doc, Id } from "./_generated/dataModel";

// Adds prepared data in small batches, touching only the fields named here. Internal, so the website can't call them.
// Running a batch again changes nothing. load.mjs sends the files.
const MOST = 200;
const few = (rows: unknown[]) => { if (rows.length > MOST) throw new ConvexError(`At most ${MOST} rows at a time`); };

// What a game's row in games copies from its page and answer. Anything that changes those must patch the row with this, then call relist().
export const listed = (page: Pick<Doc<"pages">, "genres" | "out" | "os">, answer: Pick<Doc<"answers">, "n">) =>
  ({ os: page.os, genres: page.genres, out: page.out, n: answer.n });

const { app: _g, order: _o, preferred: _pref, os: _os, genres: _genres, out: _out, n: _n, ...gameFields } = schema.tables.games.validator.fields;
const { app: _p, ...pageFields } = schema.tables.pages.validator.fields;
const { app: _a, ...answerFields } = schema.tables.answers.validator.fields;
const { app: _h, ...historyFields } = schema.tables.histories.validator.fields;
const fineHistory = (h: { up: number[]; down: number[] }) =>
  h.up.length > 0 && h.up.length === h.down.length && [...h.up, ...h.down].every(x => Number.isInteger(x) && x >= 0);

// New games, each with everything about it. A game we already have, even in part, is left exactly as it is.
// Each batch is saved whole or not at all. With dry, it only counts.
export const games = internalMutation({
  args: {
    dry: v.optional(v.boolean()),
    rows: v.array(v.object({
      app: v.string(), ...gameFields,
      page: v.object(pageFields), answer: v.object(answerFields),
      history: v.union(v.null(), v.object(historyFields)),
      guesses: v.array(v.object({ player: v.string(), reviews: v.number() })),
      unsafe: v.optional(v.string()),
    })),
  },
  handler: async (ctx, { rows, dry }) => {
    few(rows);
    const result = { added: 0, alreadyHere: 0, withHistory: 0, withNotes: 0, withCover: 0, withDescription: 0, aiGuesses: 0, unsafe: 0 };
    let order = ((await ctx.db.query("games").withIndex("by_order").order("desc").first())?.order ?? -1) + 1;
    const added: Listed[] = [];
    const seen = new Set<string>(), flagged = new Set((await ctx.db.query("unsafe").take(2000)).map(x => x.app));
    for (const { app, page, answer, history, guesses, unsafe: why, ...game } of rows) {
      if (!/^\d+$/.test(app) || seen.has(app)) throw new ConvexError(`Bad or repeated app id: ${app}`);
      seen.add(app);
      if (!whole(answer.n, MAX_REVIEWS)) throw new ConvexError(`Bad review count: ${app}`);
      if (history && !fineHistory(history)) throw new ConvexError(`Bad history: ${app}`);
      if (!game.name || !page.out || page.shots.some(x => x.length !== 2)) throw new ConvexError(`Incomplete page: ${app}`);
      const ai = guesses.map(x => aiGuess(x.player, app, x.reviews));
      if (new Set(ai.map(x => x.player)).size !== ai.length) throw new ConvexError(`An AI player guessed twice: ${app}`);
      const here = await Promise.all((["games", "pages", "answers", "histories", "guesses"] as const).map(table =>
        ctx.db.query(table).withIndex("by_app", q => q.eq("app", app)).first()));
      if (flagged.has(app) || here.some(Boolean)) { result.alreadyHere++; continue; }
      result.added++;
      if (history) result.withHistory++;
      if (page.marketing) result.withNotes++;
      if (page.cover) result.withCover++;
      if (page.html) result.withDescription++;
      if (why) result.unsafe++;
      result.aiGuesses += ai.length;
      if (dry) continue;
      const row = { app, order: order++, ...game, ...listed(page, answer), preferred: !!page.marketing.trim() && ai.length > 0 };
      await ctx.db.insert("games", row);
      added.push(row);
      await ctx.db.insert("pages", { app, ...page });
      await ctx.db.insert("answers", { app, ...answer });
      if (history) await ctx.db.insert("histories", { app, ...history });
      if (why) await ctx.db.insert("unsafe", { app, why });
      for (const x of ai) await ctx.db.insert("guesses", x);
    }
    await relist(ctx, added);
    return result;
  },
});

// Brings every game's copied fields and Free play's catalog up to date, one part at a time. load.mjs catalog runs it to the end.
export const catalog = internalMutation({
  args: { part: v.number(), dry: v.optional(v.boolean()) },
  handler: async (ctx, { part, dry }) => {
    const end = (part + 1) * PART;
    const rows = await ctx.db.query("games").withIndex("by_order", q => q.gte("order", part * PART).lt("order", end)).take(PART + 1);
    if (rows.length > PART) throw new ConvexError(`Games share places in the order, in part ${part}`);
    const result = { changed: 0, same: 0, missing: [] as string[] }, ready: Listed[] = [];
    for (const game of rows) {
      const page = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", game.app)).unique();
      const answer = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", game.app)).unique();
      if (!page || !answer) { result.missing.push(game.app); continue; }
      const next = { ...listed(page, answer), preferred: !!page.marketing.trim() && await hasGuess(ctx, game.app) };
      ready.push({ ...game, ...next });
      if (!!game.preferred === next.preferred && game.os?.join() === next.os.join() && game.n === next.n && game.out === next.out && game.genres?.join("\n") === next.genres.join("\n")) { result.same++; continue; }
      result.changed++;
      if (!dry) await ctx.db.patch("games", game._id, next);
    }
    if (!dry) await replacePart(ctx, part, ready);
    const more = await ctx.db.query("games").withIndex("by_order", q => q.gte("order", end)).first();
    return { ...result, next: more ? part + 1 : null };
  },
});

// The daily lineup. Only days that haven't started anywhere can be added. A day that's already planned is left as it is,
// unless change is set, and a day that has started always keeps its games. With dry, it only counts.
export const days = internalMutation({
  args: { rows: v.array(v.object({ day: v.string(), number: v.number(), apps: v.array(v.string()) })), change: v.optional(v.boolean()), dry: v.optional(v.boolean()) },
  handler: async (ctx, { rows, change, dry }) => {
    few(rows);
    const result = { added: 0, changed: 0, same: 0, differs: 0, started: 0, missingGames: 0 };
    const unsafe = new Set((await ctx.db.query("unsafe").take(2000)).map(x => x.app));
    const planned: { _id?: Id<"days">; day: string; number: number; apps: string[]; state?: string }[] = await ctx.db.query("days").take(2000);
    for (const row of rows) {
      if (!/^\d{4}-\d\d-\d\d$/.test(row.day) || row.apps.length !== 6 || new Set(row.apps).size !== 6) throw new ConvexError(`Bad day: ${row.day}`);
      const old = planned.find(x => x.day === row.day);
      if (old && old.number === row.number && old.apps.join() === row.apps.join()) { result.same++; continue; }
      if (old?.state || hasStarted(row.day)) { result.started++; continue; }
      if (old && !change) { result.differs++; continue; }
      if (planned.some(x => x.day !== row.day && x.number === row.number)) throw new ConvexError(`${row.day} has another day's number: ${row.number}`);
      const twice = row.apps.find(app => planned.some(x => x.day !== row.day && x.apps.includes(app)));
      if (twice) throw new ConvexError(`${row.day} has a game from another day: ${twice}`);
      let missing = 0;
      for (const app of row.apps) {
        const game = await ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).unique();
        const page = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", app)).unique();
        const answer = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
        if (unsafe.has(app)) throw new ConvexError(`${row.day} has a game that isn't safe to stream: ${app}`);
        if (game && page && !hasDailyDemo(game, page)) throw new ConvexError(`${row.day} requires a free Steam demo for ${app}`);
        if (!game || !page || !answer) missing++;
      }
      if (missing && !dry) throw new ConvexError(`${row.day} has ${missing} games we don't have. Load the games first.`);
      result.missingGames += missing;
      if (old) result.changed++; else result.added++;
      // Later rows are checked against this one too.
      if (old) Object.assign(old, row); else planned.push({ ...row });
      if (dry) continue;
      if (old?._id) await ctx.db.patch("days", old._id, row); else await ctx.db.insert("days", row);
    }
    return result;
  },
});

export const unsafe = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), why: v.string() })) },
  handler: async (ctx, { rows }) => {
    few(rows);
    const have = new Set((await ctx.db.query("unsafe").take(2000)).map(x => x.app));
    let added = 0;
    for (const row of rows) if (!have.has(row.app)) { have.add(row.app); await ctx.db.insert("unsafe", row); added++; }
    return { added, same: rows.length - added };
  },
});

// Games to leave out of the scheduled intake and planner, such as daily-skip.txt's.
export const skip = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), why: v.string() })) },
  handler: async (ctx, { rows }) => {
    few(rows);
    const result = { added: 0, same: 0 };
    for (const row of rows) {
      if (await ctx.db.query("skipped").withIndex("by_app", q => q.eq("app", row.app)).first()) { result.same++; continue; }
      await ctx.db.insert("skipped", row);
      result.added++;
    }
    return result;
  },
});

// Marketing notes, full descriptions and replacement covers, for games we already have.
export const pages = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), marketing: v.optional(v.string()), html: v.optional(v.string()), cover: v.optional(v.string()) })) },
  handler: async (ctx, { rows }) => {
    few(rows);
    const result = { changed: 0, same: 0, missing: [] as string[] };
    const changedNotes: string[] = [];
    for (const { app, marketing, html, cover } of rows) {
      const page = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!page) { result.missing.push(app); continue; }
      const next = { ...marketing !== undefined && { marketing }, ...html !== undefined && { html }, ...cover !== undefined && { cover } };
      if (Object.entries(next).every(([k, x]) => page[k as keyof typeof page] === x)) { result.same++; continue; }
      await ctx.db.patch("pages", page._id, next);
      if (marketing !== undefined && !!marketing.trim() !== !!page.marketing.trim()) changedNotes.push(app);
      result.changed++;
    }
    await refreshPreferred(ctx, changedNotes);
    return result;
  },
});

// Free games that Steam doesn't list as Free To Play. The site shows a price of 0 as free only with that genre.
export const free = internalMutation({
  args: { rows: v.array(v.object({ app: v.string() })) },
  handler: async (ctx, { rows }) => {
    few(rows);
    const result = { changed: 0, same: 0, missing: [] as string[] }, changed: Listed[] = [];
    for (const { app } of rows) {
      const page = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", app)).unique();
      const game = await ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!page || !game) { result.missing.push(app); continue; }
      if (game.price || page.genres.includes("Free To Play")) { result.same++; continue; }
      const genres = [...page.genres, "Free To Play"];
      await ctx.db.patch("pages", page._id, { genres });
      await ctx.db.patch("games", game._id, { genres }); // the copy, see listed()
      changed.push({ ...game, genres });
      result.changed++;
    }
    await relist(ctx, changed);
    return result;
  },
});

export const histories = internalMutation({
  args: {
    rows: v.array(v.object({
      app: v.string(), by: v.union(v.literal("week"), v.literal("month")), from: v.string(), end: v.string(),
      up: v.array(v.number()), down: v.array(v.number()),
    })),
  },
  handler: async (ctx, { rows }) => {
    few(rows);
    for (const row of rows) {
      if (!fineHistory(row)) throw new ConvexError(`Bad history: ${row.app}`);
      const old = await ctx.db.query("histories").withIndex("by_app", q => q.eq("app", row.app)).unique();
      if (old) await ctx.db.replace("histories", old._id, row); else await ctx.db.insert("histories", row);
    }
    return { saved: rows.length };
  },
});
