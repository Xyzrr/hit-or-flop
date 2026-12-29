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

export const page = query({
  args: { app: v.string() },
  handler: async (ctx, { app }) => {
    const found = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", app)).unique();
    if (!found) return null;
    const { _id, _creationTime, ...page } = found;
    return page;
  },
});
