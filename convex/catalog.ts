import type { MutationCtx } from "./_generated/server";
import type { Doc } from "./_generated/dataModel";

// Free play's catalog, packed: "app,reviews,flags,genres,day" for each game, with ";" between games.
// flags adds 1 single-player, 2 co-op, 4 Mac, 8 demo, 16 demo runs on Mac. genres has one bit for each name in GENRES.
// day is the release date in days since 1970, or empty if Steam gives no exact date. site/data.js unpacks it.
export const PART = 250;
// Only add to the end, because saved rows count on the order.
export const GENRES = ["Action", "Adventure", "Casual", "Early Access", "Free To Play", "Indie", "Massively Multiplayer", "Racing", "RPG", "Simulation", "Sports", "Strategy"];
export type Listed = Omit<Doc<"games">, "_id" | "_creationTime">;

export function pack(g: Listed) {
  const flags = +g.solo + 2 * +g.coop + 4 * +g.mac + 8 * +!!g.demo?.length + 16 * +!!g.demo?.includes("mac");
  const genres = GENRES.reduce((sum, name, i) => sum + (g.genres?.includes(name) ? 2 ** i : 0), 0);
  const day = Math.floor(Date.parse(g.out + " UTC") / 864e5);
  return [g.app, g.n, flags, genres, Number.isNaN(day) ? "" : day].join();
}
export const appOf = (row: string) => row.slice(0, row.indexOf(","));

async function save(ctx: MutationCtx, part: number, change: (rows: string[]) => string[]) {
  const old = await ctx.db.query("catalog").withIndex("by_part", q => q.eq("part", part)).unique();
  const rows = change(old?.rows ? old.rows.split(";") : []).join(";");
  // Writing the same thing would only clear every visitor's cached copy.
  if (rows === (old?.rows ?? "")) return false;
  if (old) await ctx.db.patch("catalog", old._id, { rows }); else await ctx.db.insert("catalog", { part, rows });
  return true;
}
export const replacePart = (ctx: MutationCtx, part: number, games: Listed[]) => save(ctx, part, () => games.map(pack));
// Call this with the new games rows after adding any, or after changing one's n, genres, out, solo, coop, mac or demo.
// Pass a whole batch at once. Until load:catalog has filled the catalog, this does nothing: Free play would take a few
// games for all of them.
export async function relist(ctx: MutationCtx, games: Listed[]) {
  if (!await ctx.db.query("catalog").first()) return;
  for (const part of new Set(games.map(g => Math.floor(g.order / PART)))) {
    const next = new Map(games.filter(g => Math.floor(g.order / PART) === part).map(g => [g.app, pack(g)]));
    await save(ctx, part, rows => {
      const kept = rows.map(row => { const app = appOf(row), changed = next.get(app); next.delete(app); return changed ?? row; });
      return [...kept, ...next.values()];
    });
  }
}
