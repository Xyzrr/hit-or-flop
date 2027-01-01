import { ConvexError, v } from "convex/values";
import { query, mutation, type QueryCtx, type MutationCtx } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import { outcome } from "../site/rules.js";
import { absorb, befriend, disband, enter, exit, friendCount, friendsAmong, isFriend, listed, posted, senior, unfriend } from "./groups";

type User = Id<"profiles">;
const auth = { session: v.string() };
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new ConvexError(message);
}
function label(value: string, max = 24) {
  const name = value.trim().replace(/\s+/g, " ");
  check(name.length >= 2 && name.length <= max && !/[\p{Cc}\p{Cf}]/u.test(name), `Use 2–${max} characters.`);
  return name;
}
function code(s: string) {
  check(/^[0-9a-f]{32}$/.test(s), "Invalid link.");
  return s;
}
async function digest(s: string) {
  check(/^[0-9a-f]{64}$/.test(s), "Invalid session.");
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
}
async function sessionRow(ctx: QueryCtx, session: string) {
  const key = await digest(session);
  return ctx.db.query("sessions").withIndex("digest", q => q.eq("digest", key)).unique();
}
async function user(ctx: QueryCtx, session: string) {
  const row = await sessionRow(ctx, session);
  const me = row && await ctx.db.get(row.profile);
  check(me, "Session expired. Please reconnect.");
  check(!me.google || Date.now() - row._creationTime < 30 * 86400000, "Session expired. Please reconnect.");
  return me;
}
// About 9,600 a minute.
const SIGNUP_SHARDS = 16, SIGNUPS = 600;
async function create(ctx: MutationCtx, name: string, invite: string, google?: string) {
  // Coarse circuit breaker for bursts of anonymous registrations. A Google account
  // gets only one profile, so a flood of guests can't lock out people signing in.
  if (!google) {
    // One popular link brings many people at once, so they're counted over several rows instead of queuing for one.
    const shard = Math.floor(Math.random() * SIGNUP_SHARDS), now = Date.now();
    const row = await ctx.db.query("signups").withIndex("by_shard", q => q.eq("shard", shard)).unique();
    const same = row && now - row.start < 60000;
    check(!same || row.count < SIGNUPS, "Too many new profiles. Please try again in a minute.");
    const next = { shard, start: same ? row.start : now, count: same ? row.count + 1 : 1 };
    if (row) await ctx.db.replace("signups", row._id, next); else await ctx.db.insert("signups", next);
  }
  check(!await ctx.db.query("profiles").withIndex("invite", q => q.eq("invite", code(invite))).first(), "Please try again.");
  return ctx.db.insert("profiles", { name: label(name), invite, google, groups: [], share: true });
}

export const register = mutation({
  args: { ...auth, name: v.string(), invite: v.string() },
  handler: async (ctx, { session, name, invite }) => {
    if (await sessionRow(ctx, session)) return;
    const profile = await create(ctx, name, invite);
    await ctx.db.insert("sessions", { profile, digest: await digest(session) });
  },
});

const inviteArgs = { kind: v.union(v.literal("friend"), v.literal("group")), token: v.string() };
async function club(ctx: QueryCtx, token: string) {
  return ctx.db.query("clubs").withIndex("invite", q => q.eq("invite", code(token))).unique();
}
const friend = (ctx: QueryCtx, token: string) => ctx.db.query("profiles").withIndex("invite", q => q.eq("invite", code(token))).unique();
export const preview = query({
  args: { ...inviteArgs, session: v.optional(v.string()) },
  handler: async (ctx, { kind, token, session }) => {
    // An optional friend invitation attached to a challenge. Match by identity, never by display name.
    if (kind === "friend" && session) {
      const me = await user(ctx, session);
      const other = await friend(ctx, token);
      return other && other._id !== me._id && !await isFriend(ctx, me._id, other._id) ? other.name : null;
    }
    const target = kind === "friend" ? await friend(ctx, token) : await club(ctx, token);
    // Nothing to offer someone who's already in the group.
    if (session && target && (await user(ctx, session)).groups.some(id => id === target._id)) return null;
    return target?.name ?? null;
  },
});
async function limit(ctx: MutationCtx, me: Awaited<ReturnType<typeof user>>) {
  const now = Date.now();
  const burst = me.burst && now - me.burst.start < 60000 ? me.burst : { start: now, count: 0 };
  check(burst.count < 20, "Please wait a minute before trying again.");
  await ctx.db.patch(me._id, { burst: { start: burst.start, count: burst.count + 1 } });
}
type Profile = Awaited<ReturnType<typeof user>>;
// A group link also carries the invite code of whoever copied it.
export const join = mutation({
  args: { ...auth, ...inviteArgs, from: v.optional(v.string()) },
  handler: async (ctx, { session, token, kind, from }) => {
    const me = await user(ctx, session);
    await limit(ctx, me);
    if (kind === "friend") {
      const other = await friend(ctx, token);
      check(other, "This invitation has expired.");
      check(other._id !== me._id, "This is your own invitation.");
      if (!await isFriend(ctx, me._id, other._id)) await befriend(ctx, me._id, other._id);
      return null;
    }
    const group = await club(ctx, token);
    check(group, "This invitation has expired.");
    if (!me.groups.includes(group._id)) {
      check(me.groups.length < 30, "Group limit reached.");
      const out = await ctx.db.query("removed").withIndex("by_club_profile", q => q.eq("club", group._id).eq("profile", me._id)).first();
      check(!out, "You were removed from this group.");
      await enter(ctx, group._id, me._id);
      await ctx.db.patch(me._id, { groups: [...me.groups, group._id] });
    }
    // An expired code never stops someone joining the group.
    const other = from && await friend(ctx, from);
    if (other && other._id !== me._id && !await isFriend(ctx, me._id, other._id)) await befriend(ctx, me._id, other._id);
    return group._id;
  },
});

export const makeGroup = mutation({
  args: { ...auth, name: v.string(), invite: v.string() },
  handler: async (ctx, { session, name, invite }) => {
    const me = await user(ctx, session);
    await limit(ctx, me);
    check(me.groups.length < 30, "Group limit reached.");
    check(!await club(ctx, invite), "Please try again.");
    const id = await ctx.db.insert("clubs", { name: label(name, 40), invite, owner: me._id });
    await enter(ctx, id, me._id);
    await ctx.db.patch(me._id, { groups: [...me.groups, id] });
    return id;
  },
});
export const manage = mutation({
  args: { ...auth, change: v.union(
    v.object({ displayName: v.string() }),
    v.object({ share: v.boolean() }), v.object({ remove: v.id("profiles") }), v.object({ add: v.id("profiles") }),
    v.object({ leave: v.id("clubs") }), v.object({ rotate: v.string(), group: v.optional(v.id("clubs")) }),
    v.object({ group: v.id("clubs"), name: v.string() }),
    v.object({ group: v.id("clubs"), expel: v.id("profiles"), rotate: v.optional(v.string()) }),
  ) },
  handler: async (ctx, { session, change }) => {
    const me = await user(ctx, session);
    await limit(ctx, me);
    if ("displayName" in change) return ctx.db.patch("profiles", me._id, { name: label(change.displayName) });
    if ("share" in change) return ctx.db.patch(me._id, { share: change.share });
    if ("remove" in change) {
      const other = await ctx.db.get(change.remove);
      check(other && await isFriend(ctx, me._id, other._id), "Already removed.");
      return unfriend(ctx, me._id, other._id);
    }
    // Only from a group you're both in. Its members already see everything a friend would.
    if ("add" in change) {
      const other = await ctx.db.get(change.add);
      check(other && other._id !== me._id && other.groups.some(id => me.groups.includes(id)), "You’re no longer in the same group.");
      if (!await isFriend(ctx, me._id, other._id)) await befriend(ctx, me._id, other._id);
      return;
    }
    if ("leave" in change) {
      const g = await ctx.db.get(change.leave);
      check(g && me.groups.includes(g._id), "Already left.");
      await exit(ctx, g._id, me._id);
      await ctx.db.patch(me._id, { groups: me.groups.filter(id => id !== g._id) });
      if (g.owner !== me._id) return;
      const next = await senior(ctx, g._id);
      return next ? ctx.db.patch(g._id, { owner: next.profile }) : disband(ctx, g._id);
    }
    if ("rotate" in change && change.rotate !== undefined && !change.group) {
      check(!await friend(ctx, change.rotate), "Please try again.");
      return ctx.db.patch(me._id, { invite: change.rotate });
    }
    const group = change.group && await ctx.db.get(change.group);
    check(group && group.owner === me._id, "Only the organizer can change this group.");
    if ("name" in change) return ctx.db.patch(group._id, { name: label(change.name, 40) });
    if (change.rotate !== undefined) check(!await club(ctx, change.rotate), "Please try again.");
    // The link may be public, so removing someone leaves it alone and turns them away by name. Resetting it is a fresh
    // start: whoever gets the new one was meant to. Sites from before that reset it with every removal.
    if ("expel" in change) {
      const other = await ctx.db.get(change.expel);
      check(other && other._id !== me._id && other.groups.includes(group._id), "Already removed.");
      await exit(ctx, group._id, other._id);
      await ctx.db.patch(other._id, { groups: other.groups.filter(id => id !== group._id) });
      if (change.rotate === undefined) return void await ctx.db.insert("removed", { club: group._id, profile: other._id });
    }
    for (const x of await ctx.db.query("removed").withIndex("by_club_profile", q => q.eq("club", group._id)).take(1000))
      await ctx.db.delete("removed", x._id);
    return ctx.db.patch(group._id, { invite: change.rotate });
  },
});

const result = v.object({ archived: v.optional(v.boolean()), day: v.string(), apps: v.array(v.string()), guesses: v.array(v.number()) });
const finish = (ctx: QueryCtx, profile: User, day: string) =>
  ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", profile).eq("day", day)).unique();
// Import missing IDs without bumping old games when another device checks in.
// Only a newly dealt six moves existing IDs to the back. Mutations serialize
// competing deals, so the order doesn't depend on either device's clock.
export const syncFree = mutation({
  args: { ...auth, seen: v.optional(v.string()), dealt: v.optional(v.array(v.string())) },
  handler: async (ctx, { session, seen, dealt }) => {
    const me = await user(ctx, session);
    check(me.google, "Sign in to sync Free play.");
    const max = 30000;
    check(!seen || seen.length <= max * 11, "History too large.");
    const local = seen ? seen.split(",") : [];
    check(local.length <= max && (!dealt || (dealt.length === 6 && new Set(dealt).size === 6)), "Invalid history.");
    check([...local, ...dealt ?? []].every(id => /^[1-9]\d{0,9}$/.test(id)), "Invalid game.");
    const row = await ctx.db.query("freeHistory").withIndex("by_profile", q => q.eq("profile", me._id)).unique();
    const history = new Set(row?.seen.split(","));
    for (const app of local) history.add(app);
    for (const app of dealt ?? []) {
      history.delete(app);
      history.add(app);
    }
    const merged = [...history].slice(-max).join(",");
    if (row && row.seen !== merged) await ctx.db.patch("freeHistory", row._id, { seen: merged });
    if (!row && merged) await ctx.db.insert("freeHistory", { profile: me._id, seen: merged });
    return dealt ? null : merged;
  },
});

export const sync = mutation({
  args: { ...auth, rounds: v.array(result), importing: v.optional(v.boolean()) },
  handler: async (ctx, { session, rounds, importing }) => {
    const me = await user(ctx, session);
    if (importing) check(me.google && (await googleAccount(ctx)).google === me.google, "Sign in again to import.");
    check(rounds.length <= 25, "Too many games.");
    const skipped: string[] = [];
    let changed = false;
    for (const { day, apps, guesses, archived } of rounds) {
      if (guesses.length !== 6 || guesses.some(n => !Number.isInteger(n) || n < 0 || n > 10_000_000)) { skipped.push(day); continue; }
      const d = await ctx.db.query("days").withIndex("by_day", q => q.eq("day", day)).unique();
      if (!d?.state || apps.length !== 6 || apps.some((a,i) => a !== d.apps[i])) { skipped.push(day); continue; }
      const old = await finish(ctx, me._id, day);
      const same = old && apps.every((a,i) => a === old.apps[i]);
      if (same && !importing) continue;
      const counts = await Promise.all(apps.map(app => ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique()));
      if (counts.some(x => !x)) { skipped.push(day); continue; }
      const points = guesses.map((g, i) => Number(outcome(g, counts[i]!.n).pts));
      const score = points.reduce((s, n) => s + n, 0);
      if (same && old.score >= score) continue;
      const row = { profile: me._id, day, apps, guesses, score, points, ...((same ? old.archived : archived) && { archived: true }) };
      if (old) await ctx.db.replace(old._id, row);
      else await ctx.db.insert("finishes", row);
      changed ||= d.state === "open";
    }
    if (changed) await posted(ctx, me);
    return skipped;
  },
});

// Older finishes only stored a total. Reconstruct them, reading each game once,
// and omit the breakdown if updated review counts would change the score.
function breakdowns(ctx: QueryCtx) {
  const counts = new Map<string, Promise<number | undefined>>();
  const count = (app: string) => {
    if (!counts.has(app)) counts.set(app, ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique().then(a => a?.n));
    return counts.get(app)!;
  };
  return async (f: Doc<"finishes"> | null) => {
    if (!f || f.points) return f?.points ?? null;
    const answers = await Promise.all(f.apps.map(count));
    if (answers.some(n => n === undefined)) return null;
    const points = f.guesses.map((g, i) => Number(outcome(g, answers[i]!).pts));
    return points.reduce((s, n) => s + n, 0) === f.score ? points : null;
  };
}
const sameGames = (a: { apps: string[] }, b: { apps: string[] }) => a.apps.every((app, i) => app === b.apps[i]);

export const board = query({
  args: { ...auth, day: v.string(), group: v.optional(v.id("clubs")) },
  handler: async (ctx, { session, day, group }) => {
    const me = await user(ctx, session);
    if (group) check(me.groups.includes(group), "Join this group to see it.");
    const groups = await Promise.all(me.groups.map(async id => {
      const g = (await ctx.db.get(id))!;
      return { id, name: g.name, owner: g.owner === me._id, invite: g.invite };
    }));
    const selected = group ? (await ctx.db.get("clubs", group))! : null;
    const board = await listed(ctx, group ?? me._id, day, me._id);
    const friends = await friendsAmong(ctx, me._id, board.rows.map(x => x.id));
    const mine = await finish(ctx, me._id, day);
    const breakdown = breakdowns(ctx);
    const rows = await Promise.all(board.rows.map(async ({ id, rank, gap }) => {
      const p = (await ctx.db.get(id))!, f = id === me._id ? mine : await finish(ctx, id, day);
      const unlocked = mine && f && sameGames(mine, f);
      const points = await breakdown(f);
      return { id, name: p.name, points, organizer: selected?.owner === id, self: id === me._id, friend: friends.has(id), done: !!f, score: f?.score ?? null,
        guesses: unlocked && (p.share || id === me._id) ? f.guesses : null,
        rank, gap: !!gap };
    }));
    return { groups, rows, members: board.members, played: board.played, name: me.name,
      share: me.share, linked: !!me.google, invite: me.invite, unlocked: !!mine };
  },
});

// Everything on a player's page, for the people who can already see their scores.
const RECENT = 14;
export const player = query({
  args: { ...auth, id: v.id("profiles"), day: v.string() },
  handler: async (ctx, { session, id, day }) => {
    const me = await user(ctx, session), them = await ctx.db.get(id), self = id === me._id;
    const friend = !self && !!them && await isFriend(ctx, me._id, id);
    const shared = them?.groups.filter(g => me.groups.includes(g)) ?? [];
    check(them && (self || friend || shared.length), "This player isn’t in your friends or groups.");
    const groups = (await Promise.all(shared.map(g => ctx.db.get("clubs", g)))).flatMap(g =>
      g ? [{ id: g._id, name: g.name, organizer: g.owner === id, mine: g.owner === me._id }] : []);
    const finishes = (profile: User) => ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", profile).lte("day", day)).order("desc").take(1000);
    const rows = await finishes(id), own = new Map((self ? [] : await finishes(me._id)).map(r => [r.day, r]));
    const mine = self ? rows.find(r => r.day === day) : own.get(day);
    const today = rows[0]?.day === day ? rows[0] : null;
    // Only days when you both had the same six games count between you.
    const played = rows.map(r => {
      const other = own.get(r.day);
      return { day: r.day, score: r.score, mine: other && sameGames(r, other) ? other.score : null };
    });
    const both = played.filter(r => r.mine !== null);
    const at = rows.filter(r => !r.archived).map(r => Date.parse(r.day) / 86400000), now = Date.parse(day) / 86400000;
    // Today's Daily doesn't break a streak until the day is over.
    let streak = 0;
    if (at[0] >= now - 1) while (at[streak] === at[0] - streak) streak++;
    const end = today ? now : now - 1;
    return { name: them.name, self, friend, groups, done: !!mine,
      today: today && { score: today.score, points: await breakdowns(ctx)(today),
        guesses: mine && sameGames(mine, today) && (self || them.share) ? today.guesses : null },
      mine: mine?.guesses ?? null,
      recent: played.filter(r => Date.parse(r.day) / 86400000 > end - RECENT).reverse(), end: new Date(end * 86400000).toISOString().slice(0, 10),
      streak, best: rows.length ? Math.max(...rows.map(r => r.score)) : null,
      wins: both.filter(r => r.mine! > r.score).length, losses: both.filter(r => r.mine! < r.score).length, both: both.length };
  },
});

// Google sign-in is off by default. GOOGLE_TEST_EMAILS opens it to those accounts,
// and GOOGLE_SIGN_IN=public to everyone. Clearing the list alone never opens it.
declare const process: { env: { GOOGLE_CLIENT_ID?: string; GOOGLE_TEST_EMAILS?: string; GOOGLE_SIGN_IN?: string } };
const isPublic = () => process.env.GOOGLE_SIGN_IN === "public";
// Basic GIS sign-in is exempt from Google's OAuth test-user restriction.
function testers() {
  return (process.env.GOOGLE_TEST_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
}
export const googleClient = query({ args: {}, handler: () => isPublic() || testers().length ? process.env.GOOGLE_CLIENT_ID || null : null });

async function googleAccount(ctx: QueryCtx) {
  const identity = await ctx.auth.getUserIdentity();
  check(identity?.issuer === "https://accounts.google.com" && identity.subject, "Sign in with Google again.");
  check(identity.emailVerified === true && identity.email, "Verify your Google account’s email first.");
  check(isPublic() || testers().includes(identity.email.toLowerCase()),
    "Google sign-in is limited to testers. You can still play as a guest.");
  const google = identity.subject;
  const existing = await ctx.db.query("profiles").withIndex("google", q => q.eq("google", google)).unique();
  return { google, existing };
}
// The guest profile on this device, unless its session is gone or already belongs to an account.
async function guestOf(ctx: QueryCtx, session?: string) {
  const row = session && await sessionRow(ctx, session);
  const guest = row && await ctx.db.get(row.profile);
  return guest && !guest.google ? guest : null;
}
export const account = query({
  args: { session: v.optional(v.string()) },
  handler: async (ctx, { session }) => {
    const { existing } = await googleAccount(ctx);
    if (!existing) return null;
    const guest = await guestOf(ctx, session);
    const rows = await ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", existing._id)).order("desc").take(2000);
    return { id: existing._id, name: existing.name, days: rows.map(r => r.day), guest: guest && {
      friends: await friendCount(ctx, guest._id) - +await isFriend(ctx, guest._id, existing._id), groups: guest.groups.length } };
  },
});
// Claim once across all devices, including simultaneous slider gestures.
export const claimDemoHint = mutation({
  args: auth,
  handler: async (ctx, { session }) => {
    const me = await user(ctx, session);
    if (me.demoKnown) return false;
    await ctx.db.patch(me._id, { demoKnown: true });
    return true;
  },
});
export const connect = mutation({
  args: { session: v.optional(v.string()), next: v.string(), invite: v.string(), name: v.string(),
    demoKnown: v.optional(v.boolean()), expected: v.union(v.id("profiles"), v.null()), choice: v.union(v.literal("link"), v.literal("separate"), v.literal("import"), v.literal("merge")) },
  handler: async (ctx, { session, next, invite, name, expected, choice, demoKnown }) => {
    const { google, existing } = await googleAccount(ctx);
    check((existing?._id ?? null) === expected, "Account changed. Review your choice again.");
    check(!await sessionRow(ctx, next), "Please sign in again.");
    let profile = existing?._id;
    if (choice === "link") {
      check(!existing && session, "That account already exists.");
      const guest = await user(ctx, session);
      check(!guest.google, "Sign out before switching accounts.");
      profile = guest._id;
      await ctx.db.patch(profile, { google, name: name.trim() ? label(name) : guest.name });
      await ctx.db.delete((await sessionRow(ctx, session))!._id);
    }
    if (choice === "merge") {
      const guest = await guestOf(ctx, session);
      check(existing && guest, "Please sign in again.");
      await absorb(ctx, guest._id, existing._id);
      await ctx.db.delete((await sessionRow(ctx, session!))!._id);
    }
    profile ??= await create(ctx, name, invite, google);
    if (demoKnown && (!existing || choice !== "separate")) await ctx.db.patch(profile, { demoKnown: true });
    await limit(ctx, (await ctx.db.get(profile))!);
    await ctx.db.insert("sessions", { digest: await digest(next), profile });
    return profile;
  },
});
export const logout = mutation({
  args: auth,
  handler: async (ctx, { session }) => {
    const row = await sessionRow(ctx, session);
    if (row) await ctx.db.delete(row._id);
  },
});
export const history = query({
  args: auth,
  handler: async (ctx, { session }) => {
    const me = await user(ctx, session);
    const rows = await ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", me._id)).order("desc").take(2000);
    return rows.map(({ day, guesses, apps, archived }) => ({ day, guesses, apps, ...(archived && { archived }) }));
  },
});
