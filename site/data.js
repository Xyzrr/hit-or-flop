import { usd } from './format.js';
import { strongestFirst } from './notes.js';
import { Skip } from './skip.js';

// Today's six games, and the guesses sent back. Everything comes from Convex.
// A game's answer comes with its page, and the site shows it once you've guessed.
export const Data = (() => {
  const server = new convex.ConvexHttpClient(CONVEX_URL),
    api = convex.anyApi;
  const uuid = () =>
    crypto.randomUUID?.() ??
    '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c =>
      (c ^ (crypto.getRandomValues(new Uint8Array(1))[0] & (15 >> (c / 4)))).toString(16),
    );
  // Everyone's day starts at their own midnight.
  const today = () => {
    const d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
  };
  // People who played before Flopcast keep their player id. Their old guesses stay under this key, untouched.
  function player() {
    try {
      return JSON.parse(localStorage['hit-or-flop-site']).player || uuid();
    } catch {
      return uuid();
    }
  }

  // One packed row per game. convex/catalog.ts has the format.
  const platforms = (flags, win, mac, linux) =>
    [flags & win && 'windows', flags & mac && 'mac', flags & linux && 'linux'].filter(Boolean);
  function unpack({ genres, rows }) {
    return rows.split(';').filter(Boolean).map(row => {
      const [app, n, flags, kinds, day] = row.split(',');
      return {
        app, packed: true, preferred: !!(flags & 1024), n: +n, day: day === '' ? NaN : +day,
        solo: !!(flags & 1), coop: !!(flags & 2),
        os: flags & 512 ? platforms(flags, 32, 4, 64) : null,
        demo: flags & 8 ? platforms(flags, 128, 16, 256) : null,
        genres: genres.filter((_, i) => kinds & (2 ** i)),
      };
    });
  }
  async function catalog() {
    // Until the database has a catalog, load every game's whole row instead.
    const packed = await server.query(api.games.catalog, {}).catch(e => {
      if (e instanceof TypeError) throw e; // offline
      return null;
    });
    const games = packed?.rows && unpack(packed);
    // Old packed rows can't distinguish Windows from Linux demos.
    return games && games.every(g => g.os) ? games : wholeRows();
  }
  async function wholeRows() {
    const games = [];
    let cursor = null;
    do {
      const batch = await server.query(api.games.list, { paginationOpts: { cursor, numItems: 1000 } });
      games.push(...batch.page);
      cursor = batch.isDone ? null : batch.continueCursor;
    } while (cursor);
    return games;
  }
  const strings = values => Array.isArray(values) ? values.filter(v => typeof v === 'string') : [];
  const count = value => Number.isSafeInteger(value) && value >= 0;
  const percentage = value => Number.isFinite(value) && value >= 0 && value <= 100;
  // Optional stats and media can be absent on older pages. A missing answer
  // must never become a zero or leave an unplayable game in a round.
  async function page(app) {
    const data = await server.query(api.games.page, { app });
    if (!count(data?.answer?.n) || data.answer.n > 10_000_000) return null;
    const genres = strings(data.genres);
    const shots = Array.isArray(data.shots) ? data.shots.filter(pair =>
      Array.isArray(pair) && pair.length === 2 && pair.every(url => typeof url === 'string' && url && !Skip.has(url))) : [];
    return { ...data, genres, shots, features: strings(data.features), os: strings(data.os) };
  }
  async function game(g, me, details) {
    const [p, guesses] = await Promise.all([
      details ?? page(g.app),
      server.query(api.guesses.histogram, { app: g.app, player: me }).catch(() => null), // the game works without the chart
    ]);
    if (!p?.answer) throw new Error('No page or answer for ' + g.app);
    const { n, pct, play, now, languageSample, languageTotal } = p.answer;
    const langs = Array.isArray(p.answer.langs) ? p.answer.langs.filter(row =>
      typeof row?.name === 'string' && percentage(row.share) && row.share > 0) : [];
    const histogram = Array.isArray(guesses?.bars) && guesses.bars.every(count) &&
      Array.isArray(guesses.tiers) && guesses.tiers.length === 6 && guesses.tiers.every(count) ? guesses : null;
    const { name, art, price } = p.game ?? g; // the packed catalog has none of these
    return {
      id: g.app,
      name,
      demo: /^[1-9]\d*$/.test(p.demo) ? p.demo : null,
      art,
      os: p.os,
      demoOs: p.game ? p.game.demo : g.demo,
      background: Skip.has(p.bg) ? null : p.bg,
      cover: p.cover,
      count: n,
      // A price of 0 means free only if Steam also lists the game as Free To Play. Otherwise the price is unknown.
      priceUSD: price,
      price: price ? usd(price) : p.genres.includes('Free To Play') ? 'Free To Play' : null,
      memo: strongestFirst(p.marketing) || (p.earlier && 'Earlier games: ' + p.earlier),
      pitch: p.pitch,
      about: p.about ?? '',
      html: p.html,
      dev: p.dev,
      pub: p.pub,
      out: p.out,
      genres: p.genres,
      features: p.features,
      shots: p.shots,
      video: [p.video, p.poster].some(Skip.has) ? null : p.video,
      poster: p.poster,
      facts: {
        pct: percentage(pct) ? pct : null,
        play: p.answer.playSample >= 3 && Number.isFinite(play) && play >= 0 ? play : null,
        playSample: p.answer.playSample, playersAt: p.answer.playersAt,
        now: count(now) ? now : null,
        langs, languageSample, languageTotal, languageWindow: p.answer.languageWindow, guesses: histogram, history: p.history,
      },
    };
  }
  // { day, number, games }, or an error if today can't be played.
  async function load(me, day = today()) {
    const found = await lineup(day);
    if (found?.games.length !== 6) throw new Error('No games for ' + day);
    return { day: found.day, number: found.number, games: await Promise.all(found.games.map(g => game(g, me))) };
  }
  // Sends guesses, oldest first, and returns the ones to try again later. The first guess for a game counts, so repeats are harmless.
  async function send(me, guesses) {
    for (const [i, x] of guesses.entries()) {
      try {
        await server.mutation(api.guesses.save, { player: me, app: x.app, reviews: x.reviews });
      } catch (e) {
        if (e?.data === undefined) return guesses.slice(i);
      } // with data, Convex refused it for good, so skip it
    }
    return [];
  }
  // Keep slow account requests out of the page and guess upload queues.
  const history = new convex.ConvexHttpClient(CONVEX_URL);
  async function syncFree(session, { seen, dealt }) {
    const changes = dealt ? { dealt } : { seen: seen.slice(-30000).join(',') };
    try {
      return await Promise.race([
        history.mutation(api.social.syncFree, { session, ...changes }),
        new Promise(resolve => setTimeout(() => resolve(null), 1500)),
      ]);
    } catch {
      return null; // The next draw sends local history again.
    }
  }
  const archive = before => server.query(api.daily.archive, { before });
  const lineup = day => server.query(api.daily.get, { day });
  return { archive, lineup, today, player, load, send, catalog, page, game, syncFree };
})();
