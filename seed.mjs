#!/usr/bin/env node
// Loads games.js, pages.js and anything in added/ into Convex, replacing the games there. Guesses are kept.
// added/{games,pages,answers}.jsonl hold later batches, already in Convex's shape.
//   node seed.mjs           the development deployment
//   node seed.mjs --prod    the live one
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const at = f => new URL(f, import.meta.url);
const read = (f, name) => new Function(readFileSync(at(f), 'utf8') + ';return ' + name)();
const GAMES = read('games.js', 'GAMES'), PAGES = read('pages.js', 'PAGES');
const tables = { games: [], pages: [], answers: [] };
for (const [order, g] of GAMES.entries()) {
  const p = PAGES[g.id], app = g.id;
  if (!p) { console.log('Skipped, no store page:', app, g.name); continue; }
  tables.games.push({ app, order, name: g.name, art: g.art, price: g.price, solo: !!g.solo, coop: !!g.coop, mac: !!g.mac, demo: p.demo ? g.demo ?? ['windows'] : null });
  tables.pages.push({ app, ...p, marketing: g.marketing ?? '', earlier: g.earlier ?? '' });
  tables.answers.push({ app, n: g.n, pct: g.pct ?? null, after: g.after ?? '', langs: (g.langs ?? []).map(([name, share]) => ({ name, share })), play: g.play ?? null, week: g.week ?? null, now: g.now ?? null });
}
for (const [name, rows] of Object.entries(tables)) {
  const file = at(`added/${name}.jsonl`);
  if (!existsSync(file)) continue;
  const have = new Set(rows.map(r => r.app));
  rows.push(...readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)).filter(r => !have.has(r.app)));
}
// The game list repeats what Free play picks by, as listed() in convex/load.ts does.
const page = new Map(tables.pages.map(p => [p.app, p])), answer = new Map(tables.answers.map(a => [a.app, a]));
for (const g of tables.games) Object.assign(g, { genres: page.get(g.app).genres, out: page.get(g.app).out, n: answer.get(g.app).n });
mkdirSync(at('seed/'), { recursive: true });
for (const [name, rows] of Object.entries(tables)) {
  const file = at(`seed/${name}.jsonl`);
  writeFileSync(file, rows.map(r => JSON.stringify(r)).join('\n') + '\n');
  execFileSync('npx', ['convex', 'import', '--table', name, '--replace', '-y', ...process.argv.slice(2), file.pathname], { cwd: at('.'), stdio: 'inherit' });
}
console.log(tables.games.length, 'games,', tables.games.filter(g => g.demo).length, 'with demos');
