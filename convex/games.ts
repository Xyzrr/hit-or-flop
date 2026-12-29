import { paginationOptsValidator } from "convex/server";
import { query } from "./_generated/server";
import { v } from "convex/values";

export const list = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
    const result = await ctx.db.query("games").withIndex("by_order").paginate(paginationOpts);
    return { ...result, page: result.page.map(({ _id, _creationTime, order, ...game }) => game) };
  },
});

// The answer comes along, so the site can show it the moment you've guessed.
export const page = query({
  args: { app: v.string() },
  handler: async (ctx, { app }) => {
    const found = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", app)).unique();
    if (!found) return null;
    const { _id, _creationTime, ...page } = found;
    const known = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
    if (!known) return { ...page, answer: null };
    const { _id: _answerId, _creationTime: _answerTime, app: _app, ...answer } = known;
    return { ...page, answer };
  },
});
