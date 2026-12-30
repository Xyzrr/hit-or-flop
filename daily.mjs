#!/usr/bin/env node
// Plans the daily: six games a day, written to added/daily.jsonl as { day, number, apps }, one line per day.
//   node daily.mjs 60 2027-01-01 <folder>...   plan 60 more days. The date is only used for the very first one.
//   node daily.mjs swap <folder>...            replace games listed in added/daily-skip.txt, from tomorrow on
// The folders hold the game data: games.js and pages.js, or added/. The plan goes in the last one's added/, which stays out of Git.
// Load it into Convex with: npx convex import --table days --replace added/daily.jsonl, then npx convex run daily:tick
// added/daily-skip.txt lists games not to use, one app id per line (anything after it is a comment): too famous, or broken.
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const lines = f => existsSync(f) ? readFileSync(f, 'utf8').split('\n').filter(x => x.trim()) : [];
// preview emits one unscheduled set with its pages, without writing to the plan.
const preview = process.argv[2] === 'preview', swapping = process.argv[2] === 'swap';
const count = preview ? 1 : swapping ? 0 : +process.argv[2];
const first = preview ? '2026-12-29' : swapping ? null : process.argv[3], args = process.argv.slice(swapping || preview ? 3 : 4);
const demoOnly = !args.includes('--all-games'), folders = args.filter(x => x !== '--all-games');
if (!folders.length || (!swapping && (!(count > 0) || !/^\d{4}-\d\d-\d\d$/.test(first)))) throw new Error('Use: node daily.mjs <days> <first day> <data folder>...  or  node daily.mjs swap <data folder>...');

const added = folders.at(-1).replace(/\/?$/, '/added/'), PLAN = added + 'daily.jsonl';
const pool = new Map();
for (const dir of folders.map(d => d.replace(/\/?$/, '/'))) {
  if (existsSync(dir + 'games.js')) {
    const read = (f, name) => new Function(readFileSync(dir + f, 'utf8') + ';return ' + name)();
    const pages = read('pages.js', 'PAGES');
    for (const g of read('games.js', 'GAMES')) if (pages[g.id]) pool.set(g.id, { ...g, page: pages[g.id] });
  }
  const table = name => lines(dir + `added/${name}.jsonl`).map(l => JSON.parse(l));
  const pages = new Map(table('pages').map(p => [p.app, p])), answers = new Map(table('answers').map(a => [a.app, a]));
  for (const g of table('games')) if (!pool.has(g.app) && pages.has(g.app) && answers.has(g.app)) pool.set(g.app, { ...g, answer: answers.get(g.app), n: answers.get(g.app).n, page: pages.get(g.app) });
}

// Flops have under 50 reviews, hits 1,000 or more.
const band = n => n < 50 ? 'flop' : n < 1000 ? 'middling' : 'hit';
// The mix changes from day to day, so nobody can work out the last game from the others. There's always at least one of each.
const MIXES = [['hit', 'hit', 'middling', 'middling', 'flop', 'flop'], ['hit', 'hit', 'middling', 'middling', 'middling', 'flop'],
  ['hit', 'middling', 'middling', 'middling', 'flop', 'flop'], ['hit', 'middling', 'middling', 'flop', 'flop', 'flop'], ['hit', 'middling', 'middling', 'middling', 'middling', 'flop']];
// Most games in the data came out within weeks of being collected, but the older ones include most of the hits.
// A third of each kind is older, so the release date on the page isn't much of a clue.
const OLDER = new Date('2026-10-01');
const FAMOUS = 10000; // most people who'd play this know a game with this many reviews
const LATIN = s => s.replace(/[^\p{L}]/gu, '').replace(/\p{Script=Latin}/gu, '').length <= s.length * .05;
const ADULT = /hentai|nsfw|erotic|\bsex(?:y|ual|ually)?\b|nudity|\bnude\b|\blewd|uncensored|adults? only|\b18\+|porn|waifu/i;
function usable([app, g]) {
  const p = g.page;
  if (demoOnly && !/^[1-9]\d*$/.test(p.demo)) return false;
  return g.n < FAMOUS && !skip.has(app) && p.video && p.poster && p.shots.length >= 5 && p.about.length >= 300 && g.art
    && !/prologue|playtest|\bVR\b/i.test(g.name) && (g.price > 0 || p.genres.includes('Free To Play')) && LATIN(g.name) && LATIN(p.about) && !ADULT.test(g.name + p.pitch + p.about);
}

const skip = new Set(lines(added + 'daily-skip.txt').map(l => l.trim().split(/\s/)[0]));
for (const l of lines(added + 'unsafe.jsonl')) skip.add(JSON.parse(l).app); // sexual content or nudity
const days = lines(PLAN).map(l => JSON.parse(l));
// Seeded by what's already planned, so the same input always gives the same plan.
let seed = 20261229 + days.length * 7919 + skip.size;
const random = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 2 ** 32; };
const shuffle = a => { for (let i = a.length; i-- > 1;) { const j = Math.floor(random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

const used = new Set(days.flatMap(d => d.apps));
const kinds = {};
for (const [app, g] of shuffle([...pool].filter(usable))) if (!used.has(app))
  (kinds[band(g.n) + (new Date(g.page.out) < OLDER)] ??= []).push(app);
// The next unused game of a kind that doesn't clash with the rest of its day.
function pick(kind, today) {
  const older = random() < 1 / 3, main = g => g.page.genres.find(x => x !== 'Indie');
  const fine = app => {
    const g = pool.get(app), others = today.map(x => pool.get(x)).filter(Boolean);
    return !others.some(o => o.page.dev === g.page.dev) && others.filter(o => main(o) === main(g)).length < 2
      // Under 10 reviews all score alike, so one a day is plenty.
      && !(g.n < 10 && others.some(o => o.n < 10));
  };
  for (const list of [kinds[kind + older], kinds[kind + !older]]) {
    const i = list?.findIndex(fine) ?? -1;
    if (i >= 0) return list.splice(i, 1)[0];
  }
  // Keep the demo requirement even when the catalog has run out of hits.
  if (demoOnly && kind === 'hit') {
    for (const list of [kinds['middling' + older], kinds['middling' + !older]]) {
      const i = list?.findIndex(app => pool.get(app).n >= 500 && fine(app)) ?? -1;
      if (i >= 0) {
        console.warn('No eligible hit with a demo. Using a demo with 500–999 reviews.');
        return list.splice(i, 1)[0];
      }
    }
  }
  throw new Error(`Out of ${kind} games. Add newer game data, or plan fewer days.`);
}

if (swapping) {
  // Tomorrow for the first place on Earth to reach it, so nobody's day changes under them.
  const open = new Date(Date.now() + 14 * 36e5).toISOString().slice(0, 10);
  for (const d of days) if (d.day > open) for (const [i, app] of d.apps.entries()) if (skip.has(app)) {
    const kind = pool.has(app) ? band(pool.get(app).n) : 'middling';
    d.apps[i] = '';
    d.apps[i] = pick(kind, d.apps);
    console.log(d.day, app, '->', d.apps[i]);
  }
} else for (let i = 0; i < count; i++) {
  const last = days.at(-1), next = new Date((last?.day ?? first) + 'T00:00Z');
  if (last) next.setUTCDate(next.getUTCDate() + 1);
  const today = [];
  const mix = MIXES[Math.floor(random() * MIXES.length)];
  for (const kind of mix) today.push(pick(kind, today));
  days.push({ day: next.toISOString().slice(0, 10), number: days.length + 1, apps: shuffle(today) });
}
if (preview) {
  console.log(JSON.stringify(days.at(-1).apps.map(app => {
    const { page, answer, n, ...game } = pool.get(app);
    return { game: { ...game, app }, page: { ...page, app, answer: answer ?? { n, pct: game.pct } } };
  })));
} else {
  writeFileSync(PLAN, days.map(d => JSON.stringify(d)).join('\n') + '\n');
  const left = Object.entries(kinds).reduce((o, [k, v]) => { const b = k.replace(/true|false/, ''); o[b] = (o[b] ?? 0) + v.length; return o; }, {});
  console.log(days.length, 'days, through', days.at(-1).day + '.', 'Games left to use:', left);
}
