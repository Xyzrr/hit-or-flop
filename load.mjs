#!/usr/bin/env node
// Adds prepared data to Convex in small batches. Safe to run again.
//   node load.mjs <kind> <file> <deployment> [most rows] [--dry]
// To add new games and days, which never replaces or removes anything:
//   games         new games with everything about them. Games we already have are skipped. The README has the format.
//   days          future days. Days already planned or started are skipped.
// To fill in or change one thing about games we already have:
//   change-days   replaces the games of planned days that haven't started
//   notes, descriptions, covers, histories, free, unsafe, skip, ai
// To copy genres, release dates and review counts into the game list, which Free play picks from. It takes no file:
//   node load.mjs catalog <deployment> [--dry]
// --dry prints counts and writes nothing. It works for games, days, change-days and catalog.
// The deployment is always named, so nothing goes to the wrong one. "local" means this folder's local deployment.
// The files hold the answers or give future days away, so they stay out of Git.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2).filter(x => x !== '--dry');
const dry = process.argv.includes('--dry');
if (args[0] === 'catalog') {
  if (args.length !== 2) throw new Error('Use: node load.mjs catalog <deployment> [--dry]');
  const total = { changed: 0, same: 0, missing: [] };
  let cursor = null;
  do {
    const out = run(args[1], 'load:catalog', { cursor, ...dry && { dry } });
    total.changed += out.changed;
    total.same += out.same;
    total.missing.push(...out.missing);
    cursor = out.cursor;
    console.log(total.changed + total.same + total.missing.length, 'games checked');
  } while (cursor);
  console.log(dry ? 'Dry run, nothing written:' : 'Done: catalog', JSON.stringify(total));
  process.exit();
}
const [kind, file, deployment, most = Infinity] = args;
const day = x => ({ day: x.day, number: x.number, apps: x.apps });
const KINDS = {
  games: ['load:games', 'rows', x => x, 10],
  days: ['load:days', 'rows', day, 5],
  'change-days': ['load:days', 'rows', day, 5, { change: true }],
  skip: ['load:skip', 'rows', x => ({ app: x.app, why: x.why }), 200],
  unsafe: ['load:unsafe', 'rows', x => ({ app: x.app, why: x.why }), 200],
  notes: ['load:pages', 'rows', x => ({ app: x.app, marketing: x.marketing }), 100],
  descriptions: ['load:pages', 'rows', x => ({ app: x.app, html: x.html }), 100],
  covers: ['load:pages', 'rows', x => ({ app: x.app, cover: x.replace }), 100],
  histories: ['load:histories', 'rows', x => ({ app: x.app, by: x.by, from: x.from, end: x.end, up: x.up, down: x.down }), 100],
  free: ['load:free', 'rows', x => ({ app: x.app }), 200],
  ai: ['guesses:addAi', 'guesses', x => ({ player: x.player, app: x.app, reviews: x.reviews }), 500],
};
if (!KINDS[kind] || !file || !deployment || !(most > 0)) throw new Error('Use: node load.mjs <' + Object.keys(KINDS).join('|') + '> <file> <deployment> [most rows] [--dry]');
if (dry && !['games', 'days', 'change-days'].includes(kind)) throw new Error('No dry run for ' + kind);
const [fn, field, shape, size, options] = KINDS[kind];
const text = readFileSync(file, 'utf8');
// daily-skip.txt has an app id and a comment on each line. Descriptions come as one object, { app: html }. Everything else has one JSON object per line.
const rows = (kind === 'skip' && !file.endsWith('.jsonl') ? text.split('\n').filter(l => l.trim()).map(l => { const [app, ...why] = l.trim().split(/\s+/); return { app, why: why.join(' ') || 'left out by hand' }; })
  : kind === 'descriptions' && !file.endsWith('.jsonl') ? Object.entries(JSON.parse(text)).map(([app, html]) => ({ app, html }))
  : text.split('\n').filter(Boolean).map(l => JSON.parse(l))).slice(0, +most).map(shape);

function run(deployment, fn, args) {
  const target = deployment === 'local' ? [] : ['--deployment', deployment];
  return JSON.parse(execFileSync('npx', ['--no-install', 'convex', 'run', ...target, '--typecheck', 'disable', '--codegen', 'disable', fn, JSON.stringify(args)],
    { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
}
const total = {};
let sent = 0;
function send(batch) {
  const out = run(deployment, fn, { [field]: batch, ...options, ...dry && { dry } });
  for (const [k, x] of Object.entries(out)) total[k] = Array.isArray(x) ? [...total[k] ?? [], ...x] : (total[k] ?? 0) + x;
  sent += batch.length;
  console.log(sent, 'of', rows.length, JSON.stringify(out));
}
// The rows travel as a command-line argument, so a batch is also kept under 200 KB.
let batch = [], bytes = 0;
for (const row of rows) {
  const n = Buffer.byteLength(JSON.stringify(row));
  if (batch.length && (batch.length >= size || bytes + n > 2e5)) { send(batch); batch = []; bytes = 0; }
  batch.push(row);
  bytes += n;
}
if (batch.length) send(batch);
console.log(dry ? 'Dry run, nothing written:' : 'Done:', kind, JSON.stringify(total));
