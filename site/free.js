import { $, el } from './dom.js';
import { Data } from './data.js';
import { play, saved, store } from './state.js';
import { home } from './home.js';
import { readPage } from './forecast.js';
import { Sound } from './sound.js';

const dialog = $('filters');
const defaults = { demos: true, mac: false, genre: '', players: '', released: '0' };
const genres = ['Action', 'Adventure', 'Casual', 'Early Access', 'Free To Play', 'Indie', 'Massively Multiplayer', 'Racing', 'RPG', 'Simulation', 'Sports', 'Strategy'];
for (const name of genres) $('genre').append(el('option', '', name));
let catalog, loading, request = 0;
const filters = () => ({
  demos: $('demos').checked, mac: $('mac').checked, genre: $('genre').value,
  players: $('players').value, released: $('released').value,
});
function setFilters(values) {
  for (const [key, value] of Object.entries(values)) $(key)[typeof value === 'boolean' ? 'checked' : 'value'] = value;
}
function matches(g, f) {
  if (f.demos && !g.demo?.length) return false;
  if (f.mac && (!g.mac || (f.demos && !g.demo.includes('mac')))) return false;
  if (f.players && !g[f.players]) return false;
  if (f.genre && g.genres && !g.genres.includes(f.genre)) return false;
  if (+f.released && 'out' in g) {
    const age = Date.parse(Data.today()) - Date.parse(g.out + ' UTC');
    if (!(age >= 0 && age < +f.released * 864e5)) return false;
  }
  return true;
}
const incomplete = (g, f) => (f.genre && !g.genres) || (+f.released && !('out' in g));
function pool(f) {
  const daily = new Set(play.day?.games.map(g => g.id));
  return catalog.filter(g => !g.unavailable && !daily.has(g.app) && matches(g, f));
}
function update() {
  const f = filters(), games = pool(f), n = games.length;
  $('deal').disabled = n < 6;
  const current = saved.free?.g.length < 6 && Object.keys(f).every(k => saved.free.filters[k] === f[k]);
  const available = current && saved.free.apps.every(app => catalog.some(g => g.app === app));
  $('matches').textContent = n < 6
    ? `${n} ${n === 1 ? 'game matches' : 'games match'}. Try broader filters for six.`
    : games.some(g => incomplete(g, f))
      ? 'Genre and release date checked when you play.'
      : `${n.toLocaleString('en-US')} matching games`;
  $('deal').textContent = available ? `Resume game ${saved.free.g.length + 1} of 6` : saved.free?.g.length < 6 ? 'Start new round' : 'Play six';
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
function openFilters() {
  setFilters(saved.free?.filters ?? defaults);
  dialog.showModal();
  $('restart').hidden = true;
  $('deal').dataset.resume = 'no';
  busy(true);
  $('matches').textContent = 'Loading games…';
  load().then(() => { busy(false); update(); }).catch(() => {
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

// Older catalogs only carry platform and player flags. Check the other
// filters against the actual page before committing a round.
async function draw(f, id) {
  // Prefer unseen games, then older games, then the previous six.
  const seen = new Set(saved.free?.seen), previous = new Set(saved.free?.apps);
  const rank = g => previous.has(g.app) ? 2 : seen.has(g.app) ? 1 : 0;
  const candidates = shuffled(pool(f)).sort((a, b) =>
    rank(a) - rank(b) || Number(!!incomplete(a, f)) - Number(!!incomplete(b, f)));
  const size = candidates.length;
  const picks = [];
  while (candidates.length && picks.length < 6) {
    if (id !== request) return;
    const batch = candidates.splice(0, incomplete(candidates[0], f) ? 6 : 6 - picks.length);
    const details = await Promise.all(batch.map(g => Data.page(g.app)));
    for (const [i, p] of details.entries()) {
      const g = batch[i];
      if (!p?.answer) { g.unavailable = true; continue; }
      Object.assign(g, { genres: p.genres, out: p.out });
      if (picks.length < 6 && matches(g, f) && (!f.demos || /^[1-9]\d*$/.test(p.demo))) picks.push([g, p]);
    }
    if (id !== request) return;
    const checked = size - candidates.length;
    $('matches').textContent = `Found ${picks.length} of 6 · Checked ${checked} games`;
    if (!dialog.open && checked >= 18 && picks.length < 6) dialog.showModal();
    // Avoid scanning thousands of store pages for one very narrow search.
    // Previously checked genres and dates stay in the catalog on retry.
    if (checked >= 120 && picks.length < 6 && candidates.length) return 'more';
  }
  if (picks.length !== 6) return null;
  return Promise.all(picks.map(([g, p]) => Data.game(g, saved.player, p)));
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
    await load();
    const games = resume
      ? await Promise.all(saved.free.apps.map(app => {
          const g = catalog.find(x => x.app === app);
          return g && Data.game(g, saved.player);
        }))
      : await draw(f, id);
    if (id !== request) return;
    if (games === 'more') {
      $('matches').textContent = 'Few matches so far. Broaden your filters or keep looking.';
      $('deal').textContent = 'Keep looking';
      $('deal').dataset.resume = 'no';
      return;
    }
    if (!games || games.some(g => !g)) {
      if (!dialog.open) dialog.showModal();
      busy(false);
      update();
      $('matches').textContent = resume
        ? 'That lineup is no longer available. Start a new round.'
        : 'Fewer than six games match. Try broader filters.';
      return;
    }
    if (!resume) {
      const apps = games.map(g => g.id);
      const seen = [...new Set([...(saved.free?.seen ?? []), ...apps])];
      saved.free = { apps, g: [], filters: f, seen };
      store();
    }
    dialog.close();
    play.page?.stop();
    play.free = true;
    $('daily').ariaPressed = 'false';
    $('freeplay').ariaPressed = 'true';
    $('freeplay').ariaLabel = 'Free play filters';
    play.games = games;
    play.facts = Object.fromEntries(games.map(g => [g.id, g.facts]));
    play.run = { g: [...saved.free.g], i: saved.free.g.length };
    Sound.start();
    readPage();
  } catch (e) {
    if (id !== request) return;
    if (!dialog.open) dialog.showModal();
    $('matches').textContent = 'Couldn’t load games. Try again.';
  } finally {
    if (id === request && $('choices').disabled) busy(false);
    if ($('again')) $('again').textContent = 'Play another six';
  }
}
export function playAgain() {
  setFilters(saved.free.filters);
  update();
  start();
}
export function leaveFree() {
  request++;
  busy(false);
  dialog.close();
  play.page?.stop();
  play.free = false;
  $('daily').ariaPressed = 'true';
  $('freeplay').ariaPressed = 'false';
  $('freeplay').removeAttribute('aria-label');
  play.games = play.day.games;
  play.facts = Object.fromEntries(play.games.map(g => [g.id, g.facts]));
}
$('daily').onclick = () => {
  if (!play.day || play.day.day !== Data.today()) return location.reload();
  leaveFree();
  home();
};
$('freeplay').onclick = openFilters;
$('closeFilters').onclick = () => dialog.close();
dialog.onclose = () => { request++; busy(false); };
$('pickGames').onchange = () => { if (catalog) update(); };
$('clearFilters').onclick = () => { setFilters({ ...defaults, demos: false }); if (catalog) update(); };
$('pickGames').onsubmit = e => { e.preventDefault(); start($('deal').dataset.resume === 'yes'); };
$('restart').onclick = () => start();
