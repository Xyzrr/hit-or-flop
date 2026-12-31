import type { MutationCtx, QueryCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import { v } from "convex/values";
import { dateIn } from "./daily";

// Leaderboards: one for each group, and one for each person and their friends. A board's id is the group's or the
// person's, and its members are the people in the group, or that person's friends.
// Every board works the same way at any size. A streamer's viewers can all join or finish in the same minute, so nothing
// here makes them write the same row: each has their own, and a board's totals are split over SHARDS rows.
const LISTED = 100, SHARDS = 16, MEMBERS = "", BATCH = 200;
export type BoardId = Id<"clubs"> | Id<"profiles">;
type User = Id<"profiles">;
const place = (score: number) => Math.round(score / 5); // every score is a multiple of 5, up to 600

async function count(ctx: MutationCtx, board: BoardId, day: string, by: number, score?: number) {
  const shard = Math.floor(Math.random() * SHARDS);
  const row = await ctx.db.query("boardCounts").withIndex("by_board_day_shard", q => q.eq("board", board).eq("day", day).eq("shard", shard)).unique();
  const scores = row ? [...row.scores] : score === undefined ? [] : Array<number>(121).fill(0);
  if (score !== undefined) scores[place(score)] += by;
  const n = (row?.n ?? 0) + by;
  if (row) await ctx.db.patch("boardCounts", row._id, { n, scores });
  else await ctx.db.insert("boardCounts", { board, day, shard, n, scores });
}
async function counts(ctx: QueryCtx, board: BoardId, day: string) {
  const rows = await ctx.db.query("boardCounts").withIndex("by_board_day_shard", q => q.eq("board", board).eq("day", day)).take(SHARDS);
  return { n: rows.reduce((sum, x) => sum + x.n, 0), above: (score: number) => rows.reduce((sum, x) =>
    sum + x.scores.slice(place(score) + 1).reduce((a, b) => a + b, 0), 0) };
}

// The finishes boards can still show: those on days that haven't ended everywhere.
async function current(ctx: QueryCtx, profile: User) {
  const recent = await ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", profile)).order("desc").take(4);
  const days = await Promise.all(recent.map(x => ctx.db.query("days").withIndex("by_day", q => q.eq("day", x.day)).unique()));
  return recent.filter((_, i) => days[i]?.state === "open");
}
async function drop(ctx: MutationCtx, row: Doc<"standings">) {
  await ctx.db.delete("standings", row._id);
  await count(ctx, row.board, row.day, -1, row.score);
}
// Brings someone's standings on these boards up to date.
async function post(ctx: MutationCtx, boards: BoardId[], profile: User) {
  for (const { day, score } of await current(ctx, profile)) for (const board of boards) {
    const old = await ctx.db.query("standings").withIndex("by_board_profile_day", q => q.eq("board", board).eq("profile", profile).eq("day", day)).unique();
    if (old?.score === score) continue;
    if (old) await drop(ctx, old);
    await ctx.db.insert("standings", { board, day, profile, score });
    await count(ctx, board, day, 1, score);
  }
}
// Everywhere someone's finish shows: their groups, their own board, and each friend's. Someone can have thousands of
// friends, so those are done in batches.
export async function posted(ctx: MutationCtx, me: Doc<"profiles">) {
  await post(ctx, [...me.groups, me._id], me._id);
  await toFriends(ctx, me._id, null);
}
async function toFriends(ctx: MutationCtx, me: User, cursor: string | null) {
  const got = await ctx.db.query("members").withIndex("by_board", q => q.eq("board", me)).paginate({ cursor, numItems: BATCH });
  await post(ctx, got.page.map(x => x.profile), me);
  if (!got.isDone) await ctx.scheduler.runAfter(0, internal.groups.keepPosting, { me, cursor: got.continueCursor });
}
export const keepPosting = internalMutation({
  args: { me: v.id("profiles"), cursor: v.string() },
  handler: (ctx, { me, cursor }) => toFriends(ctx, me, cursor),
});

const member = (ctx: QueryCtx, board: BoardId, profile: User) =>
  ctx.db.query("members").withIndex("by_board_profile", q => q.eq("board", board).eq("profile", profile)).unique();
export const isFriend = async (ctx: QueryCtx, me: User, other: User) => !!await member(ctx, me, other);
// Which of these people are your friends. Most people have few enough friends to read the whole list at once.
export async function friendsAmong(ctx: QueryCtx, me: User, people: User[]) {
  const mine = await ctx.db.query("members").withIndex("by_board", q => q.eq("board", me)).take(LISTED);
  if (mine.length < LISTED) return new Set(mine.map(x => x.profile));
  const found = await Promise.all(people.map(async id => await isFriend(ctx, me, id) ? [id] : []));
  return new Set(found.flat());
}
export const friendCount = async (ctx: QueryCtx, me: User) => (await counts(ctx, me, MEMBERS)).n;

// For a group, also change the person's own list, profiles.groups. That's what says who can see it.
export async function enter(ctx: MutationCtx, board: BoardId, profile: User) {
  await ctx.db.insert("members", { board, profile });
  await count(ctx, board, MEMBERS, 1);
  await post(ctx, [board], profile);
}
export async function exit(ctx: MutationCtx, board: BoardId, profile: User) {
  const row = await member(ctx, board, profile);
  if (!row) return;
  await ctx.db.delete("members", row._id);
  await count(ctx, board, MEMBERS, -1);
  for (const x of await ctx.db.query("standings").withIndex("by_board_profile_day", q => q.eq("board", board).eq("profile", profile)).collect()) await drop(ctx, x);
}
export async function befriend(ctx: MutationCtx, a: User, b: User) {
  await enter(ctx, a, b);
  await enter(ctx, b, a);
}
export async function unfriend(ctx: MutationCtx, a: User, b: User) {
  await exit(ctx, a, b);
  await exit(ctx, b, a);
}

// The longest-standing member, who takes over when the organizer leaves.
export const senior = (ctx: QueryCtx, club: Id<"clubs">) =>
  ctx.db.query("members").withIndex("by_board", q => q.eq("board", club)).first();
export async function disband(ctx: MutationCtx, board: BoardId) {
  for (const row of await ctx.db.query("boardCounts").withIndex("by_board_day_shard", q => q.eq("board", board)).take(1000))
    await ctx.db.delete("boardCounts", row._id);
  await ctx.db.delete(board);
}

// Gives a guest's place on a board to the account they signed in to, which may already have one.
async function handOver(ctx: MutationCtx, board: BoardId, guest: User, into: User) {
  const row = await member(ctx, board, guest);
  if (!row || board === into || await member(ctx, board, into)) return exit(ctx, board, guest);
  for (const x of await ctx.db.query("standings").withIndex("by_board_profile_day", q => q.eq("board", board).eq("profile", guest)).collect()) await drop(ctx, x);
  await ctx.db.patch("members", row._id, { profile: into });
  await post(ctx, [board], into);
}
// Moves a guest's groups, friends and scores into an account, then removes the guest. The guest goes last, because their
// friends move in batches too.
export async function absorb(ctx: MutationCtx, guest: User, into: User) {
  for (const row of await ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", guest)).collect()) {
    const old = await ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", into).eq("day", row.day)).unique();
    if (old && old.score >= row.score) { await ctx.db.delete("finishes", row._id); continue; }
    if (old) await ctx.db.delete("finishes", old._id);
    await ctx.db.patch("finishes", row._id, { profile: into });
  }
  const from = (await ctx.db.get("profiles", guest))!, me = (await ctx.db.get("profiles", into))!;
  for (const id of from.groups) {
    const group = await ctx.db.get("clubs", id);
    if (!group) continue;
    await handOver(ctx, id, guest, into);
    if (group.owner === guest) await ctx.db.patch("clubs", id, { owner: into });
  }
  await ctx.db.patch("profiles", into, { groups: [...new Set([...me.groups, ...from.groups])] });
  await ctx.db.patch("profiles", guest, { groups: [] });
  await posted(ctx, (await ctx.db.get("profiles", into))!);
  await moveFriends(ctx, guest, into);
}
async function moveFriends(ctx: MutationCtx, guest: User, into: User) {
  const rows = await ctx.db.query("members").withIndex("by_board", q => q.eq("board", guest)).take(BATCH);
  for (const { profile: friend } of rows) {
    await exit(ctx, guest, friend);
    await handOver(ctx, friend, guest, into);
    if (friend !== into && !await member(ctx, into, friend)) await enter(ctx, into, friend);
  }
  if (rows.length === BATCH) await ctx.scheduler.runAfter(0, internal.groups.keepMoving, { guest, into });
  else await disband(ctx, guest);
}
export const keepMoving = internalMutation({
  args: { guest: v.id("profiles"), into: v.id("profiles") },
  handler: (ctx, { guest, into }) => moveFriends(ctx, guest, into),
});

// A board lists 100 people: the best today, then whoever is around you, then some who haven't played yet. With fewer
// members, that's everyone. rank counts the whole board, and gap marks where the list skips ahead.
type Row = { id: User; rank: number | null; gap?: boolean };
export async function listed(ctx: QueryCtx, board: BoardId, day: string, me: User) {
  const today = await counts(ctx, board, day), at = () => ctx.db.query("standings");
  const row = (x: Doc<"standings">): Row => ({ id: x.profile, rank: today.above(x.score) + 1 });
  const best = await at().withIndex("by_board_day_score", q => q.eq("board", board).eq("day", day)).order("desc").take(LISTED);
  const rows = best.map(row), shown = new Set(best.map(x => x.profile));
  if (!shown.has(me)) {
    const mine = await at().withIndex("by_board_profile_day", q => q.eq("board", board).eq("profile", me).eq("day", day)).unique();
    if (mine) {
      const above = await at().withIndex("by_board_day_score", q => q.eq("board", board).eq("day", day).gt("score", mine.score)).take(2);
      const below = await at().withIndex("by_board_day_score", q => q.eq("board", board).eq("day", day).lte("score", mine.score)).order("desc").take(LISTED + 3);
      const near = [...above.reverse(), mine, ...below.filter(x => x.profile !== me && !shown.has(x.profile)).slice(0, 2)];
      rows.push(...near.filter(x => !shown.has(x.profile)).map((x, i) => i ? row(x) : { ...row(x), gap: true }));
    } else if (board === me) rows.push({ id: me, rank: null, gap: today.n > best.length });
  }
  // Everyone who has finished is already listed if there's room left.
  if (rows.length < LISTED) {
    const seen = new Set(rows.map(x => x.id));
    const some = await ctx.db.query("members").withIndex("by_board", q => q.eq("board", board)).take(LISTED);
    rows.push(...some.filter(x => !seen.has(x.profile)).slice(0, LISTED - rows.length).map(x => ({ id: x.profile, rank: null })));
  }
  if (!rows.some(x => x.id === me)) rows.push({ id: me, rank: null, gap: true });
  // You're on your friends' board without being your own friend.
  return { rows, members: (await counts(ctx, board, MEMBERS)).n + +(board === me), played: today.n };
}

// Days that ended everywhere aren't shown again. Players' own results stay in finishes.
export const clear = internalMutation({
  args: {},
  handler: async ctx => {
    const before = dateIn(-60);
    const old = await ctx.db.query("standings").withIndex("by_day", q => q.lt("day", before)).take(2000);
    const totals = await ctx.db.query("boardCounts").withIndex("by_day", q => q.gt("day", MEMBERS).lt("day", before)).take(1000);
    for (const x of old) await ctx.db.delete("standings", x._id);
    for (const x of totals) await ctx.db.delete("boardCounts", x._id);
    if (old.length === 2000 || totals.length === 1000) await ctx.scheduler.runAfter(0, internal.groups.clear, {});
    return old.length + totals.length;
  },
});

// Groups and people used to keep these lists in their own row. Run once after deploying this, then remove the old fields.
export const migrate = internalMutation({
  args: {},
  handler: async ctx => {
    let moved = 0;
    const move = async (board: BoardId, old: User[]) => {
      for (const profile of old) if (!await member(ctx, board, profile)) { await enter(ctx, board, profile); moved++; }
    };
    for (const x of await ctx.db.query("clubs").collect()) if (x.members) {
      await move(x._id, x.members);
      await ctx.db.patch("clubs", x._id, { members: undefined });
    }
    for (const x of await ctx.db.query("profiles").collect()) if (x.friends) {
      await move(x._id, x.friends);
      await post(ctx, [x._id], x._id);
      await ctx.db.patch("profiles", x._id, { friends: undefined });
    }
    return moved;
  },
});
