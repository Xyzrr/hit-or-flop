#!/usr/bin/env node
// Adds prepared data to Convex in small batches, touching only the fields in the file. Safe to run again.
//   node load.mjs <kind> <file> <deployment> [most rows]
// kind: days, unsafe, notes, descriptions, covers, histories or ai. The deployment is always named, so nothing goes to the wrong one.
// "local" means this folder's local deployment. The files hold the answers or give future days away, so they stay out of Git.
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [kind, file, deployment, most = Infinity] = process.argv.slice(2);
const KINDS = {
  days: ['load:days', 'rows', x => ({ day: x.day, number: x.number, apps: x.apps }), 5],
  unsafe: ['load:unsafe', 'rows', x => ({ app: x.app, why: x.why }), 200],
  notes: ['load:pages', 'rows', x => ({ app: x.app, marketing: x.marketing }), 100],
  descriptions: ['load:pages', 'rows', x => ({ app: x.app, html: x.html }), 100],
  covers: ['load:pages', 'rows', x => ({ app: x.app, cover: x.replace }), 100],
  histories: ['load:histories', 'rows', x => ({ app: x.app, by: x.by, from: x.from, end: x.end, up: x.up, down: x.down }), 100],
  ai: ['guesses:addAi', 'guesses', x => ({ player: x.player, app: x.app, reviews: x.reviews }), 500],
};
if (!KINDS[kind] || !file || !deployment || !(most > 0)) throw new Error('Use: node load.mjs <days|unsafe|notes|descriptions|covers|histories|ai> <file> <deployment> [most rows]');
const [fn, field, shape, size] = KINDS[kind];
const text = readFileSync(file, 'utf8');
// Descriptions come as one object, { app: html }. Everything else has one JSON object per line.
const rows = (kind === 'descriptions' && !file.endsWith('.jsonl') ? Object.entries(JSON.parse(text)).map(([app, html]) => ({ app, html }))
  : text.split('\n').filter(Boolean).map(l => JSON.parse(l))).slice(0, +most).map(shape);

const total = {};
let sent = 0;
function send(batch) {
  const target = deployment === 'local' ? [] : ['--deployment', deployment];
  const out = JSON.parse(execFileSync('npx', ['--no-install', 'convex', 'run', ...target, '--typecheck', 'disable', '--codegen', 'disable', fn, JSON.stringify({ [field]: batch })],
    { cwd: new URL('.', import.meta.url), encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit'] }));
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
console.log('Done:', kind, JSON.stringify(total));
