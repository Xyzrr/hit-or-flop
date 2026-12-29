import { internalMutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";

// Adds prepared data in small batches, touching only the fields named here. Internal, so the website can't call them.
// Running a batch again changes nothing. load.mjs sends the files.
const MOST = 200;
const few = (rows: unknown[]) => { if (rows.length > MOST) throw new ConvexError(`At most ${MOST} rows at a time`); };

// The daily lineup. A day that has started keeps its games.
export const days = internalMutation({
  args: { rows: v.array(v.object({ day: v.string(), number: v.number(), apps: v.array(v.string()) })) },
  handler: async (ctx, { rows }) => {
    few(rows);
    const result = { added: 0, changed: 0, same: 0, started: 0 };
    for (const row of rows) {
      if (!/^\d{4}-\d\d-\d\d$/.test(row.day) || row.apps.length !== 6 || new Set(row.apps).size !== 6) throw new ConvexError(`Bad day: ${row.day}`);
      for (const app of row.apps) {
        const game = await ctx.db.query("games").withIndex("by_app", q => q.eq("app", app)).unique();
        const answer = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
        if (!game || !answer) throw new ConvexError(`${row.day} has a game we don't have: ${app}`);
      }
      const old = await ctx.db.query("days").withIndex("by_day", q => q.eq("day", row.day)).unique();
      if (!old) { await ctx.db.insert("days", row); result.added++; }
      else if (old.number === row.number && old.apps.join() === row.apps.join()) result.same++;
      else if (old.state) result.started++;
      else { await ctx.db.patch("days", old._id, row); result.changed++; }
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

// Marketing notes, full descriptions and replacement covers, for games we already have.
export const pages = internalMutation({
  args: { rows: v.array(v.object({ app: v.string(), marketing: v.optional(v.string()), html: v.optional(v.string()), cover: v.optional(v.string()) })) },
  handler: async (ctx, { rows }) => {
    few(rows);
    const result = { changed: 0, same: 0, missing: [] as string[] };
    for (const { app, marketing, html, cover } of rows) {
      const page = await ctx.db.query("pages").withIndex("by_app", q => q.eq("app", app)).unique();
      if (!page) { result.missing.push(app); continue; }
      const next = { ...marketing !== undefined && { marketing }, ...html !== undefined && { html }, ...cover !== undefined && { cover } };
      if (Object.entries(next).every(([k, x]) => page[k as keyof typeof page] === x)) { result.same++; continue; }
      await ctx.db.patch("pages", page._id, next);
      result.changed++;
    }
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
      const fine = (x: number) => Number.isInteger(x) && x >= 0;
      if (!row.up.length || row.up.length !== row.down.length || ![...row.up, ...row.down].every(fine)) throw new ConvexError(`Bad history: ${row.app}`);
      const old = await ctx.db.query("histories").withIndex("by_app", q => q.eq("app", row.app)).unique();
      if (old) await ctx.db.replace("histories", old._id, row); else await ctx.db.insert("histories", row);
    }
    return { saved: rows.length };
  },
});
