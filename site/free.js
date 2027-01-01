import { browse } from './archive.js';
import { finished, nextGame } from './save.js';
import { linkCode, clearLink } from './links.js';
import { modal, enterRound } from './navigation.js';
import { decodeFree, num } from './rules.js';
import { $, el } from './dom.js';
import { MIXES, band, pickSix, recency, remember, sample } from './mix.js';
import { active } from './account.js';
import { Data } from './data.js';
import { beginRound, play, refreshProgress, saved, store } from './state.js';
import { meet } from './home.js';
import { readPage } from './forecast.js';
import { Sound } from './sound.js';

const dialog = $('filters');
const account = active();
const defaults = { demos: true, platform: '', genre: '', players: '', released: '0' };
const genres = ['Action', 'Adventure', 'Casual', 'Early Access', 'Free To Play', 'Indie', 'Massively Multiplayer', 'Racing', 'RPG', 'Simulation', 'Sports', 'Strategy'];
for (const name of genres) $('genre').append(el('option', '', name));
let catalog, loading, request = 0;
const listed = g => g.os && g.genres && 'day' in g && g.n != null;
const filters = () => ({
  demos: $('demos').checked, platform: $('platform').value, genre: $('genre').value,
  players: $('players').value, released: $('released').value,
});
function setFilters(values) {
  for (const [key, value] of Object.entries(values)) $(key)[typeof value === 'boolean' ? 'checked' : 'value'] = value;
}
function matches(g, f) {
  if (f.demos && !g.demo?.length) return false;
  if (f.platform && g.os && !g.os.includes(f.platform)) return false;
  if (f.platform === 'mac' && !g.os && g.mac === false) return false;
  if (f.platform && f.demos && !g.demo.includes(f.platform)) return false;
  if (f.players && !g[f.players]) return false;
  if (f.genre && g.genres && !g.genres.includes(f.genre)) return false;
  if (+f.released && 'day' in g) {
    const age = Date.parse(Data.today()) - g.day * 864e5;
    if (!(age >= 0 && age < +f.released * 864e5)) return false;
  }
  return true;
}
const incomplete = (g, f) => (f.platform && !g.os && !(f.platform === 'mac' && g.mac)) || (f.genre && !g.genres) || (+f.released && !('day' in g));
function pool(f) {
  const daily = new Set(play.day?.games.map(g => g.id));
  return catalog.filter(g => !g.unavailable && !daily.has(g.app) && matches(g, f));
}
// Leaves out choices that can't fill a round by themselves, such as the last 30 days when no new games have come in.
// They return once six games match. Safari can't hide an option, so they're taken out of the list.
const selects = ['genre', 'players', 'released'].map(id => [id, [...$(id).options]]);
function offer() {
  if (!catalog.every(listed)) return;
  for (const [id, options] of selects) {
    const select = $(id), now = select.value;
    select.replaceChildren(...options.filter((o, i) => !i || o.value === now
      || pool({ ...defaults, demos: false, [id]: o.value }).length >= 6));
    select.value = now;
  }
}
function update() {
  const f = filters(), games = pool(f), n = games.length;
  $('deal').disabled = n < 6;
  const current = saved.free && !finished(saved.free.g) && Object.keys(f).every(k => saved.free.filters[k] === f[k]);
  const available = current && saved.free.apps.every(app => catalog.some(g => g.app === app));
  $('matches').textContent = n < 6
    ? `${n} ${n === 1 ? 'game matches' : 'games match'}. Try broader filters for six.`
    : games.some(g => incomplete(g, f))
      ? 'Filters checked when you play.'
      : `${num(n)} matching games`;
  $('deal').textContent = available ? `Resume game ${nextGame(saved.free.g) + 1} of 6` : saved.free && !finished(saved.free.g) ? 'Start new round' : 'Play six';
  $('deal').dataset.resume = available ? 'yes' : 'no';
  $('restart').hidden = !available || n < 6;
  if (available) $('deal').disabled = false;
}
function busy(on) {
  $('choices').disabled = $('deal').disabled = $('restart').disabled = on;
  if ($('again')) $('again').disabled = on;
  $('freeplay').disabled = on;
  if ($('changeFilters')) $('changeFilters').disabled = on;
}
async function load() {
  if (!catalog) {
    loading ??= Data.catalog().finally(() => { loading = null; });
    catalog = await loading;
  }
}
export function openFilters(preferPast = false) {
  refreshProgress();
  setFilters(saved.free?.filters ?? defaults);
  modal(dialog, () => openFilters(preferPast));
  selectTab(preferPast || play.archived && !play.free, preferPast && !play.archived);
}

function selectTab(past, auto = false) {
  $('customTab').ariaPressed = String(!past);
  $('pastTab').ariaPressed = String(past);
  $('pickGames').hidden = past;
  $('pastDays').hidden = !past;
  dialog.scrollTop = 0;
  if (past) {
    const id = ++request;
    busy(false);
    return browse(null, () => dialog.open && id === request, auto ? () => selectTab(false) : null);
  }
  $('restart').hidden = true;
  $('deal').dataset.resume = 'no';
  const id = ++request;
  busy(true);
  $('matches').textContent = 'Loading games…';
  load().then(() => {
    if (id !== request) return;
    busy(false);
    offer();
    update();
  }).catch(() => {
    if (id !== request) return;
    busy(false);
    $('matches').textContent = 'Couldn’t load games. Try again.';
    $('deal').textContent = 'Retry';
  });
}

function shuffled(games) {
  for (let i = games.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [games[i], games[j]] = [games[j], games[i]];
  }
  return games;
}

const RECENT = 90 * 864e5;
// The catalog says how many reviews each game has, so the whole of it can be searched for the mix.
async function drawListed(f, id, rank) {
  const mix = MIXES[Math.floor(Math.random() * MIXES.length)], now = Date.parse(Data.today());
  const isOlder = g => now - g.day * 864e5 > RECENT;
  for (let tries = 0; tries < 5; tries++) {
    const games = shuffled(pool(f)).sort((a, b) => rank(a) - rank(b));
    if (games.length < 6) return null;
    // Include repeats only when there aren't six fresher matches.
    const fresh = games.filter(g => rank(g) <= rank(games[5]));
    const picks = shuffled(pickSix(sample(fresh, mix, isOlder), mix));
    const pages = await Promise.all(picks.map(g => Data.page(g.app)));
    if (id !== request) return;
    for (const [i, p] of pages.entries()) checkPage(picks[i], p);
    if (picks.every(g => !g.unavailable && matches(g, f))) return Promise.all(picks.map((g, i) => Data.game(g, saved.player, pages[i])));
  }
  throw new Error('Too many games without a page');
}

// Check the selected pages again in case the catalog changed while the dialog was open.
function checkPage(g, p) {
  if (!p?.answer) { g.unavailable = true; return; }
  g.os = p.os ?? [];
  g.demo = /^[1-9]\d*$/.test(p.demo) ? (p.game ? p.game.demo : g.demo) : null;
  g.genres = p.genres;
  g.day = Date.parse(p.out + ' UTC') / 864e5;
}

// Older catalogs only carry platform and player flags. Check the other
// filters against the actual page before committing a round.
async function draw(f, id, history) {
  const rank = recency({ seen: history });
  if (catalog.every(listed)) return drawListed(f, id, rank);
  // Most of the catalog is recent. Give older Steam listings a share of
  // each sample too, since they've had more time to accumulate reviews.
  const eligible = pool(f).sort((a, b) => Number(a.app) - Number(b.app));
  const older = shuffled(eligible.splice(0, Math.ceil(eligible.length / 10)));
  const candidates = shuffled(eligible);
  for (let i = 0; i < older.length; i++) candidates.splice(3 * i, 0, older[i]);
  candidates.sort((a, b) => rank(a) - rank(b) || Number(!!incomplete(a, f)) - Number(!!incomplete(b, f)));
  const mix = MIXES[Math.floor(Math.random() * MIXES.length)];
  const sample = [];
  let checked = 0;
  // Legacy catalogs don't include review counts. Bound the page reads
  // even when a filter has no hits, and never relax the player's filters.
  while (candidates.length) {
    if (id !== request) return;
    const batch = candidates.splice(0, 6);
    const details = await Promise.all(batch.map(g => Data.page(g.app)));
    if (id !== request) return;
    checked += batch.length;
    for (const [i, p] of details.entries()) {
      const g = batch[i];
      checkPage(g, p);
      if (!g.unavailable && matches(g, f)) {
        sample.push({ g, p, n: p.answer.n });
      }
    }
    if (sample.length >= 6) {
      const complete = [...new Set(mix)].every(kind =>
        sample.filter(x => band(x.n) === kind).length >= mix.filter(k => k === kind).length);
      if (complete || checked >= 48 || !candidates.length || rank(candidates[0]) > rank(sample[5].g)) break;
    }
    $('matches').textContent = sample.length >= 6
      ? 'Balancing the lineup…'
      : `Found ${sample.length} of 6 · Checked ${checked} games`;
    if (!dialog.open && checked >= 18) modal(dialog, openFilters);
    if (checked >= 120 && candidates.length) return 'more';
  }
  if (sample.length < 6) return null;
  // Include repeats only when there aren't six fresher matches.
  const fresh = sample.filter(x => rank(x.g) <= rank(sample[5].g));
  const picks = shuffled(pickSix(fresh, mix));
  return Promise.all(picks.map(({ g, p }) => Data.game(g, saved.player, p)));
}
// Resumes and challenges must use exactly the requested games, in order.
async function loadLineup(apps) {
  await load();
  const rows = apps.map(app => catalog.find(g => g.app === app));
  if (rows.some(g => !g)) return null;
  const games = await Promise.all(rows.map(g => Data.game(g, saved.player)));
  return games.every(Boolean) ? games : null;
}

function clearChallenge() {
  if (play.challenge) clearLink('challenge');
  play.challenge = null;
}

export function enterFree(games, challenge = null) {
  if (!challenge) clearChallenge();
  play.challenge = challenge;
  play.page?.stop();
  play.free = true;
  $('daily').ariaPressed = 'false';
  $('freeplay').ariaPressed = 'true';
  $('freeplay').ariaLabel = 'Free play';
  play.games = games;
}

// Explicit challenges take precedence over this tab's ordinary Free play save.
// Return a notice on failure so boot can still show the Daily.
export async function restoreFree(screen) {
  const code = linkCode('challenge');
  const linked = code.startsWith('free1-');
  if (!linked && (!screen?.free || screen.apps !== saved.free?.apps.join(','))) return;
  const challenge = linked ? decodeFree(code) : null;
  const apps = linked ? challenge?.apps : saved.free.apps;
  if (apps) {
    const [games] = await Promise.all([loadLineup(apps).catch(() => null), meet(challenge)]);
    if (games) return enterFree(games, challenge);
  }
  return linked
    ? 'This Free play challenge couldn’t load. The link may be incomplete or a game unavailable.'
    : 'Couldn’t restore your Free play games. Try Free play again.';
}

async function start(resume = false) {
  const id = ++request;
  const f = resume ? saved.free.filters : filters();
  Sound.wake();
  busy(true);
  if (!resume) $('restart').hidden = true;
  $('matches').textContent = resume ? 'Restoring your games…' : 'Picking six games…';
  if ($('again')) $('again').textContent = 'Picking games…';
  try {
    let history;
    if (!resume) {
      refreshProgress();
      history = remember(saved.free);
      const remote = account && Data.syncFree(account.session, { seen: history });
      await load();
      const merged = await remote;
      if (id !== request) return;
      if (merged) history = merged.split(',');
    }
    const games = resume ? await loadLineup(saved.free.apps) : await draw(f, id, history);
    if (id !== request) return;
    if (games === 'more') {
      $('matches').textContent = 'Few matches so far. Broaden your filters or keep looking.';
      $('deal').textContent = 'Keep looking';
      $('deal').dataset.resume = 'no';
      return;
    }
    if (!games || games.some(g => !g)) {
      if (!dialog.open) modal(dialog, openFilters);
      busy(false);
      update();
      $('matches').textContent = resume
        ? 'That lineup is no longer available. Start a new round.'
        : 'Fewer than six games match. Try broader filters.';
      return;
    }
    if (!resume) {
      refreshProgress();
      const apps = games.map(g => g.id);
      if (active()?.id !== account?.id) return location.reload();
      const seen = remember({ seen: history }, apps);
      saved.free = { apps, g: [], filters: f, seen };
      if (!store()) return location.reload();
      if (account) void Data.syncFree(account.session, { dealt: apps });
    }
    dialog.close();
    enterRound('free');
    enterFree(games);
    beginRound();
    Sound.start();
    readPage();
  } catch (e) {
    if (id !== request) return;
    if (!dialog.open) modal(dialog, openFilters);
    $('matches').textContent = 'Couldn’t load games. Try again.';
  } finally {
    if (id === request && $('choices').disabled) busy(false);
    if ($('again')) $('again').textContent = 'Keep playing';
  }
}
export function playAgain() {
  setFilters(saved.free.filters);
  update();
  start();
}
export function leaveFree() {
  clearChallenge();
  request++;
  busy(false);
  dialog.close();
  play.page?.stop();
  play.free = false;
  $('daily').ariaPressed = String(!play.archived);
  $('freeplay').ariaPressed = String(play.archived);
  $('freeplay').removeAttribute('aria-label');
  play.games = play.day.games;
}
$('freeplay').onclick = () => openFilters();
$('customTab').onclick = () => { if ($('pickGames').hidden) selectTab(false); };
$('pastTab').onclick = () => { if ($('pastDays').hidden) selectTab(true); };
$('closeFilters').onclick = () => dialog.close();
dialog.onclose = () => {
  if (dialog.open) return; // A queued close event can follow a fast reopen.
  request++;
  busy(false);
};
$('pickGames').onchange = () => { if (catalog) update(); };
$('clearFilters').onclick = () => { setFilters({ ...defaults, demos: false }); if (catalog) update(); };
$('pickGames').onsubmit = e => { e.preventDefault(); start($('deal').dataset.resume === 'yes'); };
$('restart').onclick = () => start();
