// The local preview. It serves site/ and answers the site's Convex calls itself, from a saved copy of days that have started.
// The browser never learns the live database's address, so nothing done here can reach it. Guesses "saved" here go nowhere.
import { execFileSync } from 'node:child_process';
import { createServer } from 'node:http';
import { readFileSync, writeFileSync, mkdirSync, existsSync, watch } from 'node:fs';
import { extname, normalize } from 'node:path';
import { GENRES, pack, appOf } from '../convex/catalog.ts'; // needs Node 22.18 or newer

const root = new URL('../', import.meta.url), at = f => new URL(f, root);
const LIVE = 'https://astute-puffin-984.convex.cloud', FIRST = '2026-12-29'; // the first daily
const COPY = at('.preview/games.json'); // has answers, so it stays out of Git
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain' };
const nextDay = (day, n = 1) => new Date(Date.parse(day) + n * 864e5).toISOString().slice(0, 10);

// ---- the saved games: { days: { day: daily.get's answer }, pages: { app: ... }, guesses: { app: ... } } ----
const copy = existsSync(COPY) ? JSON.parse(readFileSync(COPY, 'utf8')) : { days: {}, pages: {}, guesses: {} };
async function live(path, args, timeout = 20000) {
  const r = await fetch(LIVE + '/api/query', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ path, args, format: 'json' }), signal: AbortSignal.timeout(timeout) });
  const body = await r.json();
  if (body.status !== 'success') throw new Error(`${path}: ${body.errorMessage}`);
  return body.value;
}
// Reads any started days we don't have yet from the live database. It only ever reads.
let asked = 0, asking = null;
function refresh() {
  if (Date.now() - asked < 36e5) return asking;
  asked = Date.now();
  return asking = (async () => {
    for (let day = FIRST; ; day = nextDay(day)) {
      if (copy.days[day]?.games.every(g => copy.pages[g.app]?.demo)) continue;
      const found = await live('daily:get', { day });
      if (!found) break;
      await Promise.all(found.games.map(async ({ app }) => {
        copy.pages[app] = await live('games:page', { app });
        copy.guesses[app] = await live('guesses:histogram', { app, player: 'preview' });
      }));
      copy.days[day] = found;
      mkdirSync(at('.preview/'), { recursive: true });
      writeFileSync(COPY, JSON.stringify(copy));
    }
  })().catch(e => console.log('Couldn’t read new days from the live site:', e.message));
}

// exact: the asked day's own games. Otherwise the newest day before it, so playing here doesn't spoil today's games on the live site.
async function dayFor(day, exact) {
  const have = () => Object.keys(copy.days).sort();
  const wanted = () => exact ? copy.days[day] && day : have().findLast(d => d < day);
  if (!wanted() || (!exact && wanted() !== nextDay(day, -1)) || copy.days[wanted()].games.some(g => !copy.pages[g.app]?.demo)) await refresh();
  const from = wanted() ?? (exact ? null : have()[0]);
  return from ? { ...copy.days[from], day } : null;
}

// For check.mjs: the real review counts of a day's six games, and every full description.
export const dayCounts = async day => (await dayFor(day, true)).games.map(g => copy.pages[g.app].answer.n);
export const descriptions = () => Object.values(copy.pages).flatMap(p => p.html ?? []);

// Mirror the live catalog and its exclusions locally.
let library;
function freeLibrary() {
  if (library) return library;
  const rows = name => {
    const file = at('added/' + name + '.jsonl');
    return existsSync(file) ? readFileSync(file, 'utf8').trim().split('\n').filter(Boolean).map(JSON.parse) : [];
  };
  const hidden = new Set([...rows('daily').flatMap(d => d.apps), ...rows('unsafe').map(g => g.app)]);
  const answers = new Map(rows('answers').map(a => [a.app, a]));
  const pages = new Map(rows('pages').filter(p => !hidden.has(p.app) && answers.has(p.app))
    .map(p => [p.app, { ...p, answer: answers.get(p.app) }]));
  const rowsByApp = new Map(rows('games').map(g => [g.app, g]));
  const games = rows('games').filter(g => pages.has(g.app)).map(g => {
    const { genres, out, os } = pages.get(g.app);
    return { ...g, genres, out, os, n: answers.get(g.app).n };
  });
  library = { games, pages, rowsByApp, packed: { genres: GENRES, rows: games.map(pack).join(';') } };
  return library;
}

export async function start({ port = 5190, exact = false, reload = false } = {}) {
  const saved = [];
  const revision = { version: String(Date.now()), style: '0' };
  // Keep playable games from the saved day. Fill the other slots with unscheduled
  // demos without changing the saved fixtures or the live schedule.
  const extras = !exact && existsSync(at('added/games.jsonl'))
    ? JSON.parse(execFileSync(process.execPath, ['daily.mjs', 'preview', '.'], { cwd: root, encoding: 'utf8' }))
    : [];
  const pages = new Map(extras.map(({ page }) => [page.app, page]));
  const answers = {
    'daily:archive': ({ before }) => ({
      days: Object.values(copy.days).filter(d => d.day < before).sort((a,b) => b.day.localeCompare(a.day))
        .map(d => ({ day: d.day, number: d.number, apps: d.games.map(g => g.app) })), next: null,
    }),
    'daily:get': async ({ day }) => {
      if (!exact && copy.days[day] && day < new Date().toLocaleDateString("sv-SE")) return copy.days[day];
      const savedDay = await dayFor(day, exact);
      if (!extras.length) return savedDay;
      const games = (savedDay?.games ?? []).filter(g => /^[1-9]\d*$/.test(copy.pages[g.app]?.demo));
      for (const { game } of extras) {
        if (games.length === 6) break;
        if (!games.some(g => g.app === game.app)) games.push(game);
      }
      return { day, number: savedDay?.number ?? 1, games };
    },
    'games:list': ({ paginationOpts: { cursor, numItems } }) => {
      const { games } = freeLibrary(), offset = Number(cursor), end = offset + numItems;
      return { page: games.slice(offset, end), continueCursor: String(end), isDone: end >= games.length };
    },
    'games:catalog': () => freeLibrary().packed,
    'games:page': ({ app }) => {
      const page = copy.pages[app] ?? pages.get(app) ?? library?.pages.get(app), game = library?.rowsByApp.get(app);
      return page ? { ...page, ...game && { game: { name: game.name, art: game.art, price: game.price, demo: game.demo } } } : null;
    },
    'guesses:histogram': ({ app }) => copy.guesses[app] ?? null,
    'guesses:save': guess => { saved.push(guess); return null; },
  };
  // Interactive previews read current details for local games. Never forward
  // guesses or player IDs. Automated tests use the saved fixtures exclusively.
  if (!exact) {
    const localPage = answers['games:page'];
    const listed = new Set();
    const current = async (path, args, fallback) => {
      try {
        return await live(path, args, 3000);
      } catch (e) {
        console.log('Using saved data for', path, args.app, e.message);
        return fallback;
      }
    };
    answers['games:catalog'] = async () => {
      const catalog = await current('games:catalog', {}, null);
      if (!catalog?.rows) return freeLibrary().packed;
      for (const row of catalog.rows.split(';')) listed.add(appOf(row));
      return catalog;
    };
    answers['games:page'] = async ({ app }) => {
      const page = localPage({ app });
      if (!page && !listed.has(app)) return null;
      const fresh = await current('games:page', { app }, null);
      if (fresh?.answer) return fresh;
      if (page) return page;
      freeLibrary();
      return localPage({ app });
    };
    answers['guesses:histogram'] = ({ app }) => listed.has(app) || localPage({ app })
      ? current('guesses:histogram', { app, player: 'preview' }, copy.guesses[app] ?? null)
      : null;
  }
  const files = { '/privacy': 'site/privacy/index.html', '/convex.js': 'node_modules/convex/dist/browser.bundle.js', '/dev/states.js': 'dev/states.js', '/dev': 'dev/states.html' };
  const server = createServer(async (req, res) => {
    const send = (code, type, body) => res.writeHead(code, { 'content-type': type + '; charset=utf-8', 'cache-control': 'no-store' }).end(body);
    try {
      const path = normalize(decodeURIComponent(new URL(req.url, 'http://x').pathname));
      if (req.method === 'POST') {
        let body = '';
        for await (const part of req) body += part;
        const call = JSON.parse(body), args = Array.isArray(call.args) ? call.args[0] : call.args;
        if (!answers[call.path]) return send(200, 'application/json', JSON.stringify({ status: 'error', errorMessage: 'Not in the preview: ' + call.path, logLines: [] }));
        return send(200, 'application/json', JSON.stringify({ status: 'success', value: await answers[call.path](args), logLines: [] }));
      }
      if (path === '/dev/version') return send(200, 'application/json', JSON.stringify(revision));
      // Migrate already-open tabs from the old live reload stream.
      if (path === '/dev/reload') return send(200, 'text/event-stream', 'data: restart\n\n');
      // Forgets the saved day and goes back to the start screen. The sound setting stays.
      if (path === '/reset') return send(200, 'text/html', '<!DOCTYPE html><script>delete localStorage.flopcast; location.replace("/")</script>');
      if (path === '/config.js') return send(200, 'text/javascript', 'const CONVEX_URL = location.origin;\n');
      const file = files[path] ?? 'site' + (path === '/' ? '/index.html' : path);
      if (file.includes('..') || !existsSync(at(file))) return send(404, 'text/plain', 'Not found');
      let body = readFileSync(at(file));
      if (path === '/' || path === '/index.html') body = String(body).replace('<script src="hls.min.js">', `<script src="/dev/states.js"${reload ? ` data-reload="${revision.version}" data-style="${revision.style}"` : ''}></script>$&`);
      send(200, TYPES[extname(file)] ?? 'application/octet-stream', body);
    } catch (e) { console.log(req.url, e.message); if (!res.headersSent) send(500, 'text/plain', e.message); else res.end(); }
  });
  if (reload) {
    const changed = (_, file) => {
      revision[file === 'style.css' ? 'style' : 'version'] = String(Date.now());
    };
    for (const dir of ['site/', 'dev/']) watch(at(dir), changed);
  }
  await new Promise((ok, no) => server.once('error', no).listen(port, '127.0.0.1', ok));
  return { url: `http://127.0.0.1:${server.address().port}/`, saved, close: () => { server.closeAllConnections(); server.close(); } };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { url } = await start({ port: +(process.env.PORT ?? 5190), reload: true });
  console.log(`Preview: ${url}\nShortcuts to any screen: ${url}dev`);
}
