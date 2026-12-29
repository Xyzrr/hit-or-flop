import { paginationOptsValidator } from "convex/server";
import { query } from "./_generated/server";
import { v } from "convex/values";
import { reserved } from "./daily";

const MOST_UNSAFE = 2000;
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
    const known = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
    const past = await ctx.db.query("histories").withIndex("by_app", q => q.eq("app", app)).unique();
    const history = past && { by: past.by, from: past.from, end: past.end, up: past.up, down: past.down };
    if (!known) return { ...page, history, answer: null };
    const { _id: _answerId, _creationTime: _answerTime, app: _app, ...answer } = known;
    return { ...page, history, answer };
  },
});
