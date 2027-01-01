import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

export const languageWindow = v.object({
  from: v.string(), by: v.union(v.literal("week"), v.literal("month")),
  first: v.array(v.object({ name: v.string(), count: v.number() })),
});

const board = v.union(v.id("clubs"), v.id("profiles"));

// Everything is keyed by Steam app id, so re-importing the games never breaks saved guesses.
export default defineSchema({
  profiles: defineTable({
    name: v.string(), invite: v.string(), google: v.optional(v.string()), share: v.boolean(), demoKnown: v.optional(v.boolean()),
    burst: v.optional(v.object({ start: v.number(), count: v.number() })),
    groups: v.array(v.id("clubs")),
  }).index("invite", ["invite"]).index("google", ["google"]),
  sessions: defineTable({ digest: v.string(), profile: v.id("profiles") }).index("digest", ["digest"]),
  // Steam IDs in deal order. Keep this out of profiles read by leaderboards.
  freeHistory: defineTable({ profile: v.id("profiles"), seen: v.string() }).index("by_profile", ["profile"]),
  clubs: defineTable({
    name: v.string(), invite: v.string(), owner: v.id("profiles"),
  }).index("invite", ["invite"]),
  // groups.ts keeps these three, for groups and for each person's friends. board is the group or the person.
  members: defineTable({ board, profile: v.id("profiles") })
    .index("by_board", ["board"]).index("by_board_profile", ["board", "profile"]),
  // One row per board for each finish on a day that's still going.
  standings: defineTable({ board, day: v.string(), profile: v.id("profiles"), score: v.number() })
    .index("by_board_day_score", ["board", "day", "score"]).index("by_board_profile_day", ["board", "profile", "day"]).index("by_day", ["day"]),
  // How many finished with each score, in steps of 5. With no day, how many members. Add up the shards.
  boardCounts: defineTable({ board, day: v.string(), shard: v.number(), n: v.number(), scores: v.array(v.number()) })
    .index("by_board_day_shard", ["board", "day", "shard"]).index("by_day", ["day"]),
  // People an organizer took out of a group, until the invite link is reset.
  removed: defineTable({ club: v.id("clubs"), profile: v.id("profiles") }).index("by_club_profile", ["club", "profile"]),
  // New guest profiles in the last minute, for a limit on them.
  signups: defineTable({ shard: v.number(), start: v.number(), count: v.number() }).index("by_shard", ["shard"]),
  finishes: defineTable({
    archived: v.optional(v.boolean()),
    profile: v.id("profiles"), day: v.string(), guesses: v.array(v.number()), apps: v.array(v.string()), score: v.number(), points: v.optional(v.array(v.number())),
  }).index("profile_day", ["profile", "day"]),

  // Just enough to browse and filter.
  games: defineTable({
    app: v.string(), order: v.number(), name: v.string(), art: v.string(), price: v.number(),
    solo: v.boolean(), coop: v.boolean(), mac: v.boolean(),
    demo: v.union(v.null(), v.array(v.string())), // the systems the demo runs on
    preferred: v.optional(v.boolean()), // Cached from marketing and numeric guesses for Free play.
    // Copied from pages and answers by listed() in load.ts, so games can be filtered without opening each page.
    // Change them together, then call relist(). Scoring reads answers.n. Optional until load:catalog has run.
    os: v.optional(v.array(v.string())), genres: v.optional(v.array(v.string())), out: v.optional(v.string()), n: v.optional(v.number()),
  }).index("by_order", ["order"]).index("by_app", ["app"]),

  // What Free play filters and mixes by, packed small because every visitor to Free play loads all of it.
  // Each part covers PART places in games' order. catalog.ts has the format.
  catalog: defineTable({ part: v.number(), rows: v.string() }).index("by_part", ["part"]),

  // What a game's store page shows, minus anything that hints at its success.
  pages: defineTable({
    app: v.string(), pitch: v.string(), about: v.string(), dev: v.string(), pub: v.string(), out: v.string(),
    genres: v.array(v.string()), features: v.array(v.string()), os: v.array(v.string()),
    demo: v.union(v.null(), v.string()), // the demo's own app id
    shots: v.array(v.array(v.string())), video: v.union(v.null(), v.string()),
    poster: v.union(v.null(), v.string()), bg: v.union(v.null(), v.string()),
    marketing: v.string(), earlier: v.string(),
    cover: v.optional(v.string()), // a screenshot to show instead of Steam's header, when the header hints at what happened after launch
    html: v.optional(v.string()), // the full description, from clean.mjs. Older rows have only the plain text in about.
  }).index("by_app", ["app"]),

  // The daily: the same six games for everyone. state is set by daily.tick: none until the day starts, then open, then over.
  days: defineTable({
    day: v.string(), number: v.number(), apps: v.array(v.string()),
    state: v.optional(v.union(v.literal("open"), v.literal("over"))),
  }).index("by_day", ["day"]).index("by_state_day", ["state", "day"]),

  // Games with sexual content or nudity. Free play leaves them out, so the site is safe to stream.
  unsafe: defineTable({ app: v.string(), why: v.string() }),

  // Games the scheduled intake and planner leave alone, and why: their page didn't suit the site, or we chose not to use them.
  skipped: defineTable({ app: v.string(), why: v.string() }).index("by_app", ["app"]),

  // What people type into Suggest a game, one row each time. suggestions.ts says what becomes of them.
  // due is when an approved game can join, a week after its launch at the earliest.
  suggestions: defineTable({
    text: v.string(), dev: v.boolean(), app: v.optional(v.string()), name: v.optional(v.string()),
    state: v.union(v.literal("note"), v.literal("here"), v.literal("review"), v.literal("queued"), v.literal("added"), v.literal("no")),
    why: v.optional(v.string()), due: v.optional(v.number()),
  }).index("by_state_due", ["state", "due"]).index("by_app", ["app"]),

  // One row, for the daily Steam run in upkeep.ts: what it's doing, where it got to, and when each part last finished.
  // Only the run with this number may write, and only one is active until "until" passes.
  jobs: defineTable({
    name: v.string(), run: v.number(), until: v.number(), startedAt: v.number(),
    phase: v.union(v.literal("counts"), v.literal("pick"), v.literal("add"), v.literal("idle")),
    cursor: v.union(v.null(), v.string()), queue: v.array(v.string()),
    asked: v.number(), answered: v.number(), changed: v.number(), added: v.number(),
    failures: v.number(), retryAt: v.optional(v.number()), lastError: v.optional(v.string()),
    countedAt: v.optional(v.number()), addedAt: v.optional(v.number()),
  }).index("by_name", ["name"]),

  // Sent with the page. The site shows it once you've guessed.
  answers: defineTable({
    app: v.string(), n: v.number(), pct: v.union(v.null(), v.number()), after: v.string(),
    languageWindow: v.optional(languageWindow),
    languageTotal: v.optional(v.number()), lifetimeDue: v.optional(v.number()),
    languageSample: v.optional(v.number()), languageDue: v.optional(v.number()),
    langs: v.array(v.object({ name: v.string(), share: v.number() })),
    activityDue: v.optional(v.number()), playersAt: v.optional(v.number()),
    playAt: v.optional(v.number()), playSample: v.optional(v.number()),
    play: v.union(v.null(), v.number()), week: v.union(v.null(), v.number()), now: v.union(v.null(), v.number()),
  }).index("by_app", ["app"]).index("by_lifetimeDue", ["lifetimeDue"]).index("by_activityDue", ["activityDue"]),

  // Steam's own review history: new reviews, positive and negative, for each week or month since the first one.
  // Not every game has one yet. The totals can be a few reviews off answers.n, which is the count that's scored.
  histories: defineTable({
    app: v.string(), by: v.union(v.literal("week"), v.literal("month")), from: v.string(), end: v.string(), // YYYY-MM-DD
    up: v.array(v.number()), down: v.array(v.number()),
  }).index("by_app", ["app"]),

  // reviews is the number guessed, and count the range it falls in. Older guesses have only the range,
  // plus a rating (rate) and maybe a second guess (played), which are no longer asked for.
  // source says who guessed. Rows without it are human.
  guesses: defineTable({
    player: v.string(), app: v.string(), reviews: v.optional(v.number()), count: v.number(), rate: v.union(v.null(), v.number()),
    source: v.optional(v.union(v.literal("human"), v.literal("ai"))),
    played: v.union(v.null(), v.object({ count: v.number(), rate: v.union(v.null(), v.number()) })),
  }).index("by_player_app", ["player", "app"]).index("by_app", ["app"])
    .index("by_app_reviews", ["app", "reviews"])
    .index("by_app_source", ["app", "source"]).index("by_source", ["source"]),
  // Human guesses for games in open dailies, added up so that nobody's page has to read them all: counts[i] people said
  // values[i]. through is the creation time of the last one counted.
  tallies: defineTable({
    app: v.string(), through: v.number(), human: v.number(), values: v.array(v.number()), counts: v.array(v.number()),
  }).index("by_app", ["app"]),
});
