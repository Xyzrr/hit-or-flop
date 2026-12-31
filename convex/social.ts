import { ConvexError, v } from "convex/values";
import { query, mutation, type QueryCtx, type MutationCtx } from "./_generated/server";
import type { Id } from "./_generated/dataModel";
import { outcome } from "../site/rules.js";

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
async function create(ctx: MutationCtx, name: string, invite: string, google?: string) {
  // Coarse circuit breaker for bursts of anonymous registrations. A Google account
  // gets only one profile, so a flood of guests can't lock out people signing in.
  if (!google) {
    const recent = await ctx.db.query("profiles").withIndex("by_creation_time", q => q.gt("_creationTime", Date.now() - 60000)).take(120);
    check(recent.length < 120, "Too many new profiles. Please try again in a minute.");
  }
  check(!await ctx.db.query("profiles").withIndex("invite", q => q.eq("invite", code(invite))).first(), "Please try again.");
  return ctx.db.insert("profiles", { name: label(name), invite, google, friends: [], groups: [], share: true });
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
      return other && other._id !== me._id && !me.friends.includes(other._id) ? other.name : null;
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
const full = (me: Profile, other: Profile) => me.friends.length >= 150 || other.friends.length >= 150;
async function befriend(ctx: MutationCtx, me: Profile, other: Profile) {
  await ctx.db.patch(me._id, { friends: [...me.friends, other._id] });
  await ctx.db.patch(other._id, { friends: [...other.friends, me._id] });
}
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
      if (!me.friends.includes(other._id)) {
        check(!full(me, other), "Friend list full.");
        await befriend(ctx, me, other);
      }
      return null;
    }
    const group = await club(ctx, token);
    check(group, "This invitation has expired.");
    if (!group.members.includes(me._id)) {
      check(me.groups.length < 30 && group.members.length < 100, "Group limit reached.");
      await ctx.db.patch(group._id, { members: [...group.members, me._id] });
      await ctx.db.patch(me._id, { groups: [...me.groups, group._id] });
    }
    // An expired code or a full list never stops someone joining the group.
    const other = from && await friend(ctx, from);
    if (other && other._id !== me._id && !me.friends.includes(other._id) && !full(me, other)) await befriend(ctx, me, other);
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
    const id = await ctx.db.insert("clubs", { name: label(name, 40), invite, owner: me._id, members: [me._id] });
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
    v.object({ group: v.id("clubs"), expel: v.id("profiles"), rotate: v.string() }),
  ) },
  handler: async (ctx, { session, change }) => {
    const me = await user(ctx, session);
    await limit(ctx, me);
    if ("displayName" in change) return ctx.db.patch("profiles", me._id, { name: label(change.displayName) });
    if ("share" in change) return ctx.db.patch(me._id, { share: change.share });
    if ("remove" in change) {
      const other = await ctx.db.get(change.remove);
      check(other && me.friends.includes(other._id), "Already removed.");
      await ctx.db.patch(me._id, { friends: me.friends.filter(id => id !== other._id) });
      return ctx.db.patch(other._id, { friends: other.friends.filter(id => id !== me._id) });
    }
    // Only from a group you're both in. Its members already see everything a friend would.
    if ("add" in change) {
      const other = await ctx.db.get(change.add);
      check(other && other._id !== me._id && other.groups.some(id => me.groups.includes(id)), "You’re no longer in the same group.");
      if (me.friends.includes(other._id)) return;
      check(!full(me, other), "Friend list full.");
      return befriend(ctx, me, other);
    }
    if ("leave" in change) {
      const g = await ctx.db.get(change.leave);
      check(g && me.groups.includes(g._id), "Already left.");
      const members = g.members.filter(id => id !== me._id);
      await ctx.db.patch(me._id, { groups: me.groups.filter(id => id !== g._id) });
      if (!members.length) return ctx.db.delete(g._id);
      return ctx.db.patch(g._id, { members, owner: g.owner === me._id ? members[0] : g.owner });
    }
    if ("rotate" in change && !change.group) {
      check(!await friend(ctx, change.rotate), "Please try again.");
      return ctx.db.patch(me._id, { invite: change.rotate });
    }
    const group = change.group && await ctx.db.get(change.group);
    check(group && group.owner === me._id, "Only the organizer can change this group.");
    if ("name" in change) return ctx.db.patch(group._id, { name: label(change.name, 40) });
    check(!await club(ctx, change.rotate), "Please try again.");
    // Removing someone also replaces the link, or they could walk straight back in.
    if ("expel" in change) {
      const other = await ctx.db.get(change.expel);
      check(other && other._id !== me._id && group.members.includes(other._id), "Already removed.");
      await ctx.db.patch(other._id, { groups: other.groups.filter(id => id !== group._id) });
      return ctx.db.patch(group._id, { invite: change.rotate, members: group.members.filter(id => id !== other._id) });
    }
    return ctx.db.patch(group._id, { invite: change.rotate });
  },
});

const result = v.object({ day: v.string(), apps: v.array(v.string()), guesses: v.array(v.number()) });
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
    for (const { day, apps, guesses } of rounds) {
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
      const row = { profile: me._id, day, apps, guesses, score, points };
      if (old) await ctx.db.replace(old._id, row);
      else await ctx.db.insert("finishes", row);
    }
    return skipped;
  },
});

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
    const ids = selected ? selected.members : [me._id, ...me.friends];
    const mine = await finish(ctx, me._id, day);
    // Older finishes only stored a total. Reconstruct them once per lineup
    // and omit the breakdown if updated review counts would change the score.
    const counts = new Map<string, Promise<number | undefined>>();
    function count(app: string) {
      if (!counts.has(app)) counts.set(app, ctx.db.query("answers").withIndex("by_app", q => q.eq("app", app)).unique().then(a => a?.n));
      return counts.get(app)!;
    }
    const rows = await Promise.all(ids.map(async id => {
      const p = (await ctx.db.get(id))!, f = id === me._id ? mine : await finish(ctx, id, day);
      const unlocked = mine && f && mine.apps.every((a,i) => f.apps[i] === a);
      let points = f?.points ?? null;
      if (f && !points) {
        const answers = await Promise.all(f.apps.map(count));
        if (answers.every(n => n !== undefined)) {
          const breakdown = f.guesses.map((g,i) => Number(outcome(g, answers[i]!).pts));
          if (breakdown.reduce((s,n) => s + n, 0) === f.score) points = breakdown;
        }
      }
      return { id, name: p.name, points, organizer: selected?.owner === id, self: id === me._id, friend: me.friends.includes(id), done: !!f, score: f?.score ?? null,
        guesses: unlocked && (p.share || id === me._id) ? f.guesses : null };
    }));
    return { groups, rows: rows.sort((a,b) => (b.score ?? -1) - (a.score ?? -1)), name: me.name,
      share: me.share, linked: !!me.google, invite: me.invite, unlocked: !!mine };
  },
});

// A player's record, for the people who can already see their scores.
export const career = query({
  args: { ...auth, id: v.id("profiles"), day: v.string() },
  handler: async (ctx, { session, id, day }) => {
    const me = await user(ctx, session);
    const them = await ctx.db.get(id);
    check(them && (id === me._id || me.friends.includes(id) || them.groups.some(g => me.groups.includes(g))), "This player isn’t in your friends or groups.");
    const rows = await ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", id)).order("desc").take(1000);
    if (!rows.length) return null;
    const days = rows.map(r => Date.parse(r.day) / 86400000);
    // Today's Daily doesn't break a streak until the day is over.
    let streak = 0;
    if (days[0] >= Date.parse(day) / 86400000 - 1) while (days[streak] === days[0] - streak) streak++;
    return { streak, average: Math.round(rows.reduce((s, r) => s + r.score, 0) / rows.length), best: Math.max(...rows.map(r => r.score)) };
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
      friends: guest.friends.filter(id => id !== existing._id).length, groups: guest.groups.length } };
  },
});
// Moves a guest's friends, groups and scores into an account, then removes the guest.
// Lists can pass their usual limits here, so nobody is dropped along the way.
async function absorb(ctx: MutationCtx, guest: Profile, into: User) {
  const swap = (ids: User[]) => [...new Set(ids.map(id => id === guest._id ? into : id))];
  for (const id of guest.friends) {
    const other = await ctx.db.get(id);
    if (other) await ctx.db.patch(id, { friends: swap(other.friends).filter(f => f !== id) });
  }
  for (const id of guest.groups) {
    const group = await ctx.db.get(id);
    if (group) await ctx.db.patch(id, { members: swap(group.members), owner: group.owner === guest._id ? into : group.owner });
  }
  const me = (await ctx.db.get(into))!;
  await ctx.db.patch(into, {
    friends: [...new Set([...me.friends, ...guest.friends])].filter(id => id !== into && id !== guest._id),
    groups: [...new Set([...me.groups, ...guest.groups])],
  });
  const rows = await ctx.db.query("finishes").withIndex("profile_day", q => q.eq("profile", guest._id)).collect();
  for (const row of rows) {
    const old = await finish(ctx, into, row.day);
    if (old && old.score >= row.score) { await ctx.db.delete(row._id); continue; }
    if (old) await ctx.db.delete(old._id);
    await ctx.db.patch(row._id, { profile: into });
  }
  await ctx.db.delete(guest._id);
}

export const connect = mutation({
  args: { session: v.optional(v.string()), next: v.string(), invite: v.string(), name: v.string(),
    expected: v.union(v.id("profiles"), v.null()), choice: v.union(v.literal("link"), v.literal("separate"), v.literal("import"), v.literal("merge")) },
  handler: async (ctx, { session, next, invite, name, expected, choice }) => {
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
      await absorb(ctx, guest, existing._id);
      await ctx.db.delete((await sessionRow(ctx, session!))!._id);
    }
    profile ??= await create(ctx, name, invite, google);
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
    return rows.map(({ day, guesses, apps }) => ({ day, guesses, apps }));
  },
});
