import { paginationOptsValidator } from "convex/server";
import { query } from "./_generated/server";
import { v } from "convex/values";
import { reserved } from "./daily";
import { appOf, GENRES } from "./catalog";

const MOST_UNSAFE = 2000;
const MOST_PARTS = 200;
// Free play's whole catalog in one small answer, about 25 bytes a game. It never reads games, so Convex keeps it
// cached until the catalog, the days or the unsafe list change.
export const catalog = query({
  args: {},
  handler: async ctx => {
    const parts = await ctx.db.query("catalog").withIndex("by_part").take(MOST_PARTS);
    const unsafe = await ctx.db.query("unsafe").take(MOST_UNSAFE);
    const hidden = new Set([...await reserved(ctx), ...unsafe.map(x => x.app)]);
    const rows = parts.flatMap(x => x.rows ? x.rows.split(";") : []).filter(row => !hidden.has(appOf(row)));
    return { genres: GENRES, rows: rows.join(";") };
  },
});

// Whole rows, a page at a time. Only sites from before catalog use it: it reads and sends over ten times as much.
export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const result = await ctx.db.query("games").withIndex("by_order").paginate(paginationOpts);
    const unsafe = await ctx.db.query("unsafe").take(MOST_UNSAFE);
    const hidden = new Set([...await reserved(ctx), ...unsafe.map(x => x.app)]);
    return { ...result, page: result.page.filter(x => !hidden.has(x.app)).map(({ _id, _creationTime, order, ...game }) => game) };
  },
});

// The answer and the review history come along, so the site can show them the moment you've guessed.
export const page = query({
  args: { app: v.string() },
  handler: async (ctx, { app }) => {
    const found = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", app)).unique();
    if (!found) return null;
    const { _id, _creationTime, ...page } = found;
    const listing = await ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).unique();
    const game = listing && { name: listing.name, art: listing.art, price: listing.price, demo: listing.demo };
    const known = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
    const past = await ctx.db.query("histories").withIndex("by_app", q => q.eq("app", app)).unique();
    const history = past && { by: past.by, from: past.from, end: past.end, up: past.up, down: past.down };
    if (!known) return { ...page, game, history, answer: null };
    const { _id: _answerId, _creationTime: _answerTime, app: _app, ...answer } = known;
    return { ...page, game, history, answer };
  },
});
