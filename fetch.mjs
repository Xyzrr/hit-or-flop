#!/usr/bin/env node
// Saves what Steam's store pages show about each game in games.js, so the site needs no server.
//   node fetch.mjs           fetch games not saved yet
//   node fetch.mjs --again   refresh them all
import { readFileSync, writeFileSync, existsSync } from 'node:fs';
const at = f => new URL(f, import.meta.url);
const GAMES = new Function(readFileSync(at('games.js'), 'utf8') + ';return GAMES')();
const saved = existsSync(at('pages.js')) && !process.argv.includes('--again')
  ? new Function(readFileSync(at('pages.js'), 'utf8') + ';return PAGES')() : {};
const sleep = ms => new Promise(r => setTimeout(r, ms));

// Success claims in a description would give the answer away. Same test as the extension's hide.js.
const CLAIM = new RegExp([
  String.raw`\baward(?:s|ed)?\b`, String.raw`\bnomin(?:ee|ated|ation)`, 'game of the year', String.raw`\bgoty\b`,
  'best[- ]?sell', 'critically[- ]acclaimed', String.raw`\bacclaimed\b`, 'overwhelmingly positive', 'very positive',
  String.raw`\b(?:millions?|thousands?|\d+[,.]\d{3}[\d,.]*\+?|\d{4,}\+?|\d[\d.]*\s*[km]\+?)\s+(?:of )?(?:copies|players|downloads|wishlists|units|sales|fans|reviews)\b`,
  String.raw`\b(?:copies|units) sold\b`, String.raw`\b(?:\d(?:\.\d)?\/10|\d{2,3}\/100|[45](?:\.\d)?\/5)\b`, 'metacritic', 'opencritic'
].join('|'), 'i');
const text = html => (html ?? '').replace(/<br\s*\/?>|<\/(?:p|li|h\d|div)>/gi, '\n').replace(/<[^>]+>/g, '')
  .replace(/&nbsp;/g, ' ').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&')
  .split('\n').map(s => s.trim()).filter(s => s && !CLAIM.test(s)).join('\n');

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

for (const [i, g] of GAMES.entries()) {
  if (saved[g.id]) continue;
  const d = await get(g.id);
  if (!d) { console.log('No store page:', g.id, g.name); continue; }
  const m = d.movies?.[0];
  saved[g.id] = {
    pitch: text(d.short_description), about: text(d.about_the_game).slice(0, 2500),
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
