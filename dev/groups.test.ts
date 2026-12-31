import { test, expect, vi, beforeEach, afterEach } from 'vitest';
import { convexTest } from 'convex-test';
import { api, internal } from '../convex/_generated/api';
import schema from '../convex/schema';
import { dateIn } from '../convex/daily';

const modules = import.meta.glob('../convex/**/*.*s');
const social = api.social, day = dateIn(0), apps = ['1','2','3','4','5','6'];
const hex = (n: number, length: number) => n.toString(16).padStart(length, '0');
const person = (n: number) => ({ session: hex(n, 64), name: 'Player ' + n, invite: hex(n, 32) });
const round = (reviews: number) => ({ day, apps, guesses: apps.map(() => reviews) });
const link = 'f'.repeat(32);
beforeEach(() => { vi.stubEnv('GOOGLE_SIGN_IN','public'); vi.stubEnv('GOOGLE_CLIENT_ID','mock'); });
afterEach(() => { vi.unstubAllEnvs(); vi.useRealTimers(); });

async function world() {
  const t = convexTest(schema, modules);
  await t.run(async ctx => {
    await ctx.db.insert('days', { day, apps, number: 1, state: 'open' });
    for (const app of apps) await ctx.db.insert('answers', { app, n: 100, pct: null, after: '', langs: [], play: null, week: null, now: null });
  });
  await t.mutation(social.register, person(1));
  const group = await t.mutation(social.makeGroup, { session: person(1).session, name: 'Stream', invite: link });
  const join = async (n: number) => {
    await t.mutation(social.register, person(n));
    return t.mutation(social.join, { session: person(n).session, kind: 'group', token: link, from: person(1).invite });
  };
  const board = (n: number) => t.query(social.board, { session: person(n).session, day, group });
  const finish = (n: number, reviews: number) => t.mutation(social.sync, { session: person(n).session, rounds: [round(reviews)] });
  // The stored totals must always match the rows they add up, and every finish must be on every board it belongs on.
  const audit = () => t.run(async ctx => {
    const totals = await ctx.db.query('boardCounts').collect(), rows = await ctx.db.query('standings').collect();
    const members = await ctx.db.query('members').collect(), people = await ctx.db.query('profiles').collect();
    const finishes = new Map((await ctx.db.query('finishes').collect()).map(f => [f.profile, f.score]));
    const boards = [...await ctx.db.query('clubs').collect(), ...people].map(x => x._id as string);
    const by = <T extends { board: string }>(all: T[]) => { const m = new Map<string, T[]>(boards.map(b => [b, []])); for (const x of all) m.get(x.board)?.push(x); return m; };
    const totalsOf = by(totals), rowsOf = by(rows), membersOf = by(members);
    expect(members.every(m => boards.includes(m.board) && boards.includes(m.profile))).toBe(true);
    const sum = (b: string, d: string) => totalsOf.get(b)!.filter(x => x.day === d);
    for (const b of boards) {
      const inside = membersOf.get(b)!.map(m => m.profile as string), person = people.find(p => p._id === b);
      expect(new Set(inside).size).toBe(inside.length);
      expect(sum(b, '').reduce((s, x) => s + x.n, 0)).toBe(inside.length);
      if (person) for (const f of inside) expect(membersOf.get(f)!.some(m => m.profile === b)).toBe(true);
      else expect(people.filter(p => (p.groups as string[]).includes(b)).map(p => p._id as string).sort()).toEqual([...inside].sort());
      const due = [...inside, ...person ? [b] : []].filter(p => finishes.has(p as any)).map(p => p + finishes.get(p as any)).sort();
      const mine = rowsOf.get(b)!.filter(x => x.day === day);
      expect(mine.map(x => x.profile + x.score).sort()).toEqual(due);
      expect(sum(b, day).reduce((s, x) => s + x.n, 0)).toBe(mine.length);
      const scores = Array(121).fill(0);
      for (const x of mine) scores[x.score / 5]++;
      expect(sum(b, day).reduce((s, x) => s.map((n: number, i: number) => n + x.scores[i]), Array(121).fill(0))).toEqual(scores);
    }
  });
  return { t, group, join, board, finish, audit };
}

test('a group of hundreds shows its leaders and the people around you, with exact ranks', async () => {
  const { t, group, join, board, finish, audit } = await world();
  const scores = new Map<number, number>();
  const spread = [100, 110, 150, 200, 400, 1000, 10000];
  for (let n = 2; n <= 100; n++) await join(n);
  expect(await board(1)).toMatchObject({ members: 100 });
  expect((await board(1)).rows).toHaveLength(100);
  // Half finish before joining, and half after.
  for (let n = 101; n <= 260; n++) {
    await t.mutation(social.register, person(n));
    if (n % 2) await finish(n, spread[n % 7]);
    await join(n);
  }
  for (let n = 2; n <= 250; n++) await finish(n, spread[n % 7]);
  await audit();
  const mine = await t.run(async ctx => {
    const all = await ctx.db.query('finishes').collect(), names = new Map((await ctx.db.query('profiles').collect()).map(p => [p._id, p.name]));
    for (const f of all) scores.set(+names.get(f.profile)!.split(' ')[1], f.score);
    return all.length;
  });
  const rankOf = (n: number) => [...scores.values()].filter(s => s > scores.get(n)!).length + 1;
  for (const n of [7, 100, 103, 249]) {
    const b: any = await board(n);
    expect(b.members).toBe(260);
    expect(mine).toBeGreaterThan(105);
    expect(b.rows.length).toBeLessThanOrEqual(105);
    expect(new Set(b.rows.map((r: any) => r.id)).size).toBe(b.rows.length);
    for (const r of b.rows) expect(r.rank).toBe(rankOf(+r.name.split(' ')[1]));
    expect(b.rows.map((r: any) => r.score)).toEqual(b.rows.map((r: any) => r.score).sort((x: number, y: number) => y - x));
    expect(b.rows.filter((r: any) => r.self)).toHaveLength(1);
  }
  // Someone who hasn't played comes last, without a rank, and can't see guesses.
  const waiting: any = await board(260);
  expect(waiting.rows.at(-1)).toMatchObject({ self: true, rank: null, done: false, gap: true });
  expect(waiting.rows.every((r: any) => r.guesses === null)).toBe(true);
  // There's no limit on friends. Everyone who joined with the organizer's link is one, and sees the organizer's score too.
  vi.useFakeTimers();
  await finish(1, 100);
  await t.finishAllScheduledFunctions(vi.runAllTimers);
  vi.useRealTimers();
  scores.set(1, 600);
  await audit();
  const friends: any = await t.query(social.board, { session: person(1).session, day });
  expect(friends).toMatchObject({ members: 260, played: scores.size });
  expect(friends.rows).toHaveLength(100);
  expect((await t.query(social.board, { session: person(260).session, day })).rows.map(r => [r.name, r.score, r.rank])).toEqual([['Player 1', 600, 1], ['Player 260', null, null]]);
  // Removing someone keeps a public link working for everyone else.
  const target = (await board(249)).rows.find(r => r.name !== 'Player 1')!;
  const n = +target.name.split(' ')[1];
  await t.mutation(social.manage, { session: person(1).session, change: { group, expel: target.id } });
  await expect(join(n)).rejects.toThrow(/removed/);
  await expect(board(n)).rejects.toThrow(/Join this group/);
  expect(await t.query(social.preview, { kind: 'group', token: link })).toBe('Stream');
  expect((await board(249) as any).members).toBe(259);
  await audit();
  // The next most senior member takes over.
  await t.mutation(social.manage, { session: person(1).session, change: { leave: group } });
  const next = await t.run(async ctx => (await ctx.db.get((await ctx.db.get(group))!.owner))!.name);
  expect(next).toBe(n === 2 ? 'Player 3' : 'Player 2');
  await audit();
}, 30000);

test('merging an account moves its place and standing, and an empty group goes away', async () => {
  const { t, group, join, board, finish, audit } = await world();
  for (let n = 2; n <= 24; n++) await join(n);
  const google = t.withIdentity({ issuer: 'https://accounts.google.com', subject: 'x', email: 'x@example.com', emailVerified: true });
  const account = await google.mutation(social.connect, { next: hex(900, 64), invite: hex(900, 32), name: 'Account', expected: null, choice: 'separate' });
  // The guest is in the group with a worse score than the account already has.
  await t.mutation(social.sync, { session: hex(900, 64), rounds: [round(100)] });
  await finish(3, 100000);
  await google.mutation(social.connect, { session: person(3).session, next: hex(901, 64), invite: hex(901, 32), name: '', expected: account, choice: 'merge' });
  await audit();
  const b: any = await t.query(social.board, { session: hex(901, 64), day, group });
  expect(b.members).toBe(24);
  expect(b.rows[0]).toMatchObject({ self: true, score: 600, rank: 1 });
  // Another guest already sharing the group with the account leaves only one place.
  await finish(4, 100);
  await google.mutation(social.connect, { session: person(4).session, next: hex(902, 64), invite: hex(902, 32), name: '', expected: account, choice: 'merge' });
  await audit();
  expect((await board(5)).members).toBe(23);
  const solo = await t.mutation(social.makeGroup, { session: person(5).session, name: 'Solo', invite: 'e'.repeat(32) });
  await t.mutation(social.manage, { session: person(5).session, change: { leave: solo } });
  await t.run(async ctx => {
    expect(await ctx.db.get(solo)).toBeNull();
    expect((await ctx.db.query('boardCounts').collect()).some(x => x.board === solo)).toBe(false);
  });
});

test('groups and friends from before move over once and keep their order', async () => {
  const { t, audit } = await world();
  for (const n of [2, 3, 4]) await t.mutation(social.register, person(n));
  await t.mutation(social.sync, { session: person(3).session, rounds: [round(100)] });
  const old = await t.run(async ctx => {
    const ids = [];
    for (const n of [3, 2]) ids.push((await ctx.db.query('profiles').withIndex('invite', q => q.eq('invite', person(n).invite)).unique())!._id);
    const id = await ctx.db.insert('clubs', { name: 'Old', invite: 'd'.repeat(32), owner: ids[0], members: ids });
    for (const [i, p] of ids.entries()) await ctx.db.patch(p, { groups: [id], friends: [ids[1 - i]] });
    return id;
  });
  // Someone who joins between deploying and moving isn't added twice.
  await t.mutation(social.join, { session: person(4).session, kind: 'group', token: 'd'.repeat(32) });
  expect(await t.mutation(internal.groups.migrate, {})).toBe(4);
  expect(await t.mutation(internal.groups.migrate, {})).toBe(0);
  await audit();
  const names = async (group?: typeof old) => (await t.query(social.board, { session: person(2).session, day, group })).rows.map(r => [r.name, r.rank]);
  expect(await names(old)).toEqual([['Player 3', 1], ['Player 4', null], ['Player 2', null]]);
  expect(await names()).toEqual([['Player 3', 1], ['Player 2', null]]);
  await t.mutation(social.manage, { session: person(3).session, change: { leave: old } });
  await t.run(async ctx => {
    expect(await ctx.db.query('clubs').filter(q => q.neq(q.field('members'), undefined)).collect()).toEqual([]);
    expect(await ctx.db.query('profiles').filter(q => q.neq(q.field('friends'), undefined)).collect()).toEqual([]);
  });
  await audit();
});

test('old standings are cleared and today’s are kept', async () => {
  const { t, group, finish, audit } = await world();
  await finish(1, 100);
  await t.run(async ctx => {
    const p = (await ctx.db.query('profiles').first())!._id;
    await ctx.db.insert('standings', { board: group, day: '2026-01-01', profile: p, score: 5 });
    await ctx.db.insert('boardCounts', { board: group, day: '2026-01-01', shard: 0, n: 1, scores: Array(121).fill(0) });
  });
  expect(await t.mutation(internal.groups.clear, {})).toBe(2);
  expect(await t.mutation(internal.groups.clear, {})).toBe(0);
  await audit();
});

test('the guess tally matches counting every guess, and adds only new ones', async () => {
  vi.useFakeTimers({ now: Date.now(), toFake: ['Date', 'setTimeout'] });
  const { t } = await world();
  const player = (n: number) => hex(n, 36);
  const add = (from: number, to: number) => t.run(async ctx => {
    for (let n = from; n < to; n++) await ctx.db.insert('guesses', { player: player(n), app: '1', reviews: n * 7 % 3000, count: 0, rate: null, played: null, ...n % 2 && { source: 'human' as const } });
  });
  const chart = () => t.query(api.guesses.histogram, { app: '1', player: player(99999) });
  await add(0, 250);
  await t.mutation(internal.guesses.addAi, { guesses: [{ player: 'ai-x', app: '1', reviews: 100 }] });
  const live = await chart();
  expect(live).toMatchObject({ human: 250, ai: 0 });
  const roll = async () => { vi.advanceTimersByTime(60000); const due = await t.mutation(internal.guesses.tallyOpen, {}); await t.finishAllScheduledFunctions(vi.runAllTimers); return due; };
  expect(await roll()).toBe(1);
  expect(await chart()).toEqual(live);
  expect(await roll()).toBe(0);
  await add(250, 400);
  expect((await chart()).human).toBe(250);
  await roll();
  const after = await chart();
  expect(after.human).toBe(400);
  expect(after.bars.reduce((a, b) => a + b)).toBe(400);
  expect(after.tiers.reduce((a, b) => a + b)).toBe(400);
});
