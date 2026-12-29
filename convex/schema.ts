import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

// Everything is keyed by Steam app id, so re-importing the games never breaks saved guesses.
export default defineSchema({
  // Just enough to browse and filter.
  games: defineTable({
    app: v.string(), order: v.number(), name: v.string(), art: v.string(), price: v.number(),
    solo: v.boolean(), coop: v.boolean(), mac: v.boolean(),
    demo: v.union(v.null(), v.array(v.string())), // the systems the demo runs on
  }).index("by_order", ["order"]).index("by_app", ["app"]),

  // What a game's store page shows, minus anything that hints at its success.
  pages: defineTable({
    app: v.string(), pitch: v.string(), about: v.string(), dev: v.string(), pub: v.string(), out: v.string(),
    genres: v.array(v.string()), features: v.array(v.string()), os: v.array(v.string()),
    demo: v.union(v.null(), v.string()), // the demo's own app id
    shots: v.array(v.array(v.string())), video: v.union(v.null(), v.string()),
    poster: v.union(v.null(), v.string()), bg: v.union(v.null(), v.string()),
    marketing: v.string(), earlier: v.string(),
  }).index("by_app", ["app"]),

  // Never returned except by guesses.reveal.
  answers: defineTable({
    app: v.string(), n: v.number(), pct: v.union(v.null(), v.number()), after: v.string(),
    langs: v.array(v.object({ name: v.string(), share: v.number() })),
    play: v.union(v.null(), v.number()), week: v.union(v.null(), v.number()), now: v.union(v.null(), v.number()),
  }).index("by_app", ["app"]),

  guesses: defineTable({
    player: v.string(), app: v.string(), count: v.number(), rate: v.union(v.null(), v.number()),
    played: v.union(v.null(), v.object({ count: v.number(), rate: v.union(v.null(), v.number()) })),
  }).index("by_player_app", ["player", "app"]).index("by_app", ["app"]),
});
