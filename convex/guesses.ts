import { mutation } from "./_generated/server";
import { ConvexError, v } from "convex/values";

const rating = v.union(v.null(), v.number());
const whole = (x: number, max: number) => Number.isInteger(x) && x >= 0 && x <= max;
// Bars are numbered from the left. Steam gives no rating under 10 reviews, so the first count bar has none.
const valid = (g: { count: number; rate: number | null }) =>
  whole(g.count, 6) && (g.count === 0 ? g.rate === null : g.rate !== null && whole(g.rate, 4));

// The only way to get an answer: hand in a guess. The first one counts; asking again returns the answer.
export const reveal = mutation({
  args: {
    player: v.string(), app: v.string(), count: v.number(), rate: rating,
    played: v.union(v.null(), v.object({ count: v.number(), rate: rating })),
  },
  handler: async (ctx, { player, app, count, rate, played }) => {
    if (!/^[0-9a-f-]{36}$/.test(player)) throw new ConvexError("Bad player id");
    if (!valid({ count, rate }) || (played && !valid(played))) throw new ConvexError("Incomplete guess");
    const answer = await ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique();
    if (!answer) throw new ConvexError("Unknown game");
    const before = await ctx.db.query("guesses")
      .withIndex("by_player_app", q => q.eq("player", player).eq("app", app)).first();
    if (!before) await ctx.db.insert("guesses", { player, app, count, rate, played });
    const { _id, _creationTime, app: _app, ...result } = answer;
    return result;
  },
});
