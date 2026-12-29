#!/usr/bin/env node
// Saves what Steam's store pages show about each game in games.js, so the site needs no server.
//   node fetch.mjs           fetch games not saved yet
//   node fetch.mjs --again   refresh them all
//   node fetch.mjs --about   only collect full descriptions, for saved games (added/ too) that lack one.
//                            Safe to stop and restart. Add a number to stop after that many.
import { readFileSync, writeFileSync, existsSync, renameSync } from 'node:fs';
import { html, text } from './clean.mjs';
const at = f => new URL(f, import.meta.url);
const GAMES = new Function(readFileSync(at('games.js'), 'utf8') + ';return GAMES')();
const saved = existsSync(at('pages.js')) && !process.argv.includes('--again')
  ? new Function(readFileSync(at('pages.js'), 'utf8') + ';return PAGES')() : {};
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function get(id) {
  for (let i = 0; i < 6; i++) {
    const r = await fetch(`https://store.steampowered.com/api/appdetails?appids=${id}&cc=us&l=english`, { signal: AbortSignal.timeout(30000) }).catch(() => null);
    const body = r?.ok ? await r.json().catch(() => null) : null;
    if (body) return body[id]?.data ?? null;
    await sleep(r?.status === 429 || r?.ok ? 60000 : 4000);
  }
  throw new Error('Steam stopped answering at ' + id);
}
const write = () => writeFileSync(at('pages.js'), '// Written by fetch.mjs from Steam\'s store pages. Named fields only: Steam\'s answer also holds review counts.\nconst PAGES = '
  + JSON.stringify(Object.fromEntries(GAMES.filter(g => saved[g.id]).map(g => [g.id, saved[g.id]]))).replaceAll('},"', '},\n"') + ';\n');

if (process.argv.includes('--about')) {
  const file = at('added/pages.jsonl');
  const added = existsSync(file) ? readFileSync(file, 'utf8').split('\n').filter(Boolean).map(l => JSON.parse(l)) : [];
  const keep = () => {
    if (Object.keys(saved).length) write();
    if (!added.length) return;
    // Written aside first, so stopping partway can't lose the batch.
    writeFileSync(at('added/pages.jsonl.new'), added.map(r => JSON.stringify(r)).join('\n') + '\n');
    renameSync(at('added/pages.jsonl.new'), file);
  };
  const todo = [...Object.entries(saved), ...added.map(r => [r.app, r])].filter(([, p]) => p.html == null)
    .slice(0, +process.argv[process.argv.indexOf('--about') + 1] || Infinity);
  for (const [i, [id, p]] of todo.entries()) {
    const d = await get(id);
    // A game that has left the store keeps the plain text it had.
    if (d) { p.html = html(d.about_the_game); p.about = ''; } else console.log('No store page:', id);
    if (i % 50 === 49) { keep(); console.log(i + 1, 'of', todo.length); }
    await sleep(1600);
  }
  keep();
  console.log('Done:', todo.filter(([, p]) => p.html != null).length, 'of', todo.length, 'descriptions collected');
  process.exit();
}

for (const [i, g] of GAMES.entries()) {
  if (saved[g.id]) continue;
  const d = await get(g.id);
  if (!d) { console.log('No store page:', g.id, g.name); continue; }
  const m = d.movies?.[0];
  saved[g.id] = {
    pitch: text(d.short_description), about: '', html: html(d.about_the_game),
    dev: d.developers?.join(', ') ?? '', out: d.release_date?.date ?? '',
    genres: (d.genres ?? []).map(x => x.description), pub: d.publishers?.join(', ') ?? '',
    features: (d.categories ?? []).map(x => x.description), bg: d.background_raw || null, os: Object.keys(d.platforms ?? {}).filter(k => d.platforms[k]), demo: d.demos?.[0] ? String(d.demos[0].appid) : null,
    shots: (d.screenshots ?? []).slice(0, 8).map(s => [s.path_thumbnail, s.path_full]),
    video: m?.hls_h264 ?? null, poster: m?.thumbnail ?? null
  };
  if (i % 10 === 0) { write(); console.log(i + 1, 'of', GAMES.length); }
  await sleep(1600);
}
write();
console.log('Done:', Object.keys(saved).length, 'saved,', Object.values(saved).filter(p => p.demo).length, 'with demos');
