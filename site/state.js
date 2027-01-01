import { readSave, finished, nextGame } from './save.js';
import { saveKey } from './account.js';
import { Data } from './data.js';
import { outcome } from './rules.js';
import { $, bodyClass } from './dom.js';

// What's on screen now. run is the round: { g: guesses, i: which game }. rival is the friend from a dare link.
// token changes whenever the screen does, so anything still animating knows to stop.
export const play = {
  day: null,
  free: false,
  archived: false,
  games: [],
  run: null,
  dailyRival: null,
  challenge: null,
  get rival() { return this.free ? this.challenge : this.dailyRival; },
  game: null,
  page: null,
  guess: null,
  outcome: null,
  mode: 'home',
  token: 0,
  startedAt: 0,
};

// What's remembered between visits. day is the day g, the guesses, belongs to. unsent holds guesses not in Convex yet.
// People have saves in this shape, so changes must still read the old one.
const KEY = saveKey();
export const dayNumber = () => Date.parse(play.day.day) / 864e5;

function stored() {
  try { return localStorage[KEY]; } catch { return undefined; }
}

let snapshot = stored();
export const saved = readSave(snapshot);

// Before lineups were saved, the first two Dailies were corrected after opening.
// Their first games stayed in place. Never score an old guess against a replacement.
if (saved.player) {
  saved.lineups['2026-12-29'] ??= ['5074300', '3471980', '4044900', '3485770', '4612650', '2320980'];
  saved.lineups['2026-12-30'] ??= ['2111550', '3546440', '2521160', '5175310', '2378230', '2990040'];
}
saved.player ||= Data.player();

export function setDaily(daily, archived) {
  refreshProgress();
  play.day = daily;
  play.archived = archived;
  play.games = daily.games;
  if (saved.day && saved.day !== Data.today() && saved.g.length) saved.history[saved.day] ??= saved.g;
  if (saved.day !== Data.today() && archived) {
    saved.day = Data.today();
    saved.g = saved.history[saved.day] ?? [];
  } else if (!archived && saved.day !== daily.day) {
    saved.g = [];
    saved.day = daily.day;
  }
  reconcileLineup(daily);
  store();
}

function reconcileLineup({ day, games }) {
  const previous = saved.lineups[day], apps = games.map(g => g.id);
  const changed = previous ? apps.findIndex((app, i) => previous[i] !== app) : -1;
  if (changed >= 0) {
    if (saved.day === day) saved.g = saved.g.slice(0, changed);
    if (saved.history[day]) saved.history[day] = saved.history[day].slice(0, changed);
  }
  saved.lineups[day] = apps;
}

// A delayed upload or sign-in response must never replace another tab's progress.
export function store() {
  if (stored() !== snapshot) return false;
  try {
    const next = JSON.stringify(saved);
    localStorage[KEY] = next;
    snapshot = next;
  } catch {} // Private browsing and full storage still allow in-memory play.
  return true;
}

export function refreshProgress() {
  const raw = stored();
  if (raw === snapshot) return;
  const latest = readSave(raw);
  latest.player ||= saved.player;
  Object.assign(saved, latest);
  snapshot = raw;
}

// Re-read before submitting. A different mode can safely advance in a second
// tab, but never attach a guess to a replaced lineup or an already played turn.
export function roundIsCurrent() {
  refreshProgress();
  const apps = play.free ? play.challenge?.apps ?? saved.free?.apps : saved.lineups[play.day.day];
  if (!apps || play.games.some((game, i) => game.id !== apps[i])) return false;
  if (!play.free && !play.archived && play.day.day !== saved.day) return false;
  return play.run.g.join(',') === roundGuesses().join(',');
}

let sending = false;

export async function sendGuesses() {
  if (sending || !saved.unsent.length) return;
  sending = true;
  const batch = saved.unsent.slice();
  const left = await Data.send(saved.player, batch);
  sending = false;
  // Refreshing from another tab can replace the queue during the request.
  // Never remove items from a different batch just because its length matches.
  if (batch.every((item, i) => saved.unsent[i] === item)) {
    saved.unsent.splice(0, batch.length - left.length);
    store();
  }
  if (!left.length && saved.unsent.length) sendGuesses();
}

const dailyGuesses = () => play.archived ? saved.history[play.day.day] ?? [] : saved.g;
// A shared lineup has its own save slot. Keep the player's regular Free play
// round and filters intact, even when a friend sends several different links.
export function roundGuesses() {
  if (!play.free) return dailyGuesses();
  if (!play.challenge) return saved.free.g;
  return saved.challenges[play.challenge.apps.join('.')] ?? [];
}

export function beginRound() {
  const g = [...roundGuesses()];
  play.run = { g, i: nextGame(g), drafts: [] };
}

// The tab remembers the screen. Only the durable save can supply submitted guesses.
const screenKey = 'flopcast.screen';
export function currentScreen() {
  if (!play.run || !play.day) return null;
  return {
    drafts: play.run.drafts, scroll: $('folder').scrollTop,
    key: KEY, url: location.href, day: play.day.day, free: play.free,
    apps: play.games.map(g => g.id).join(','), guesses: play.run.g.join(','),
    i: play.run.i, guess: play.guess, mode: play.mode,
  };
}

addEventListener('pagehide', () => {
  try {
    sessionStorage.removeItem(screenKey);
    const screen = currentScreen();
    if (screen) sessionStorage.setItem(screenKey, JSON.stringify(screen));
  } catch {}
});

export function reloadScreen() {
  try {
    const screen = JSON.parse(sessionStorage.getItem(screenKey));
    sessionStorage.removeItem(screenKey);
    if (performance.getEntriesByType('navigation')[0]?.type === 'reload' &&
        screen?.key === KEY && screen.url === location.href &&
        (screen.free || screen.day === play.day.day)) return screen;
  } catch {}
}

// A refresh may race a lineup correction or a newer save in another tab.
// The saved slot may be an unanswered draft or a result waiting for Next.
export function resumeRound(screen) {
  if (!screen || screen.free !== play.free || screen.mode === 'recap') return false;
  const { i } = screen;
  if (!Number.isInteger(i) || !play.games[i] || screen.apps !== play.games.map(g => g.id).join(',')) return false;
  const guesses = roundGuesses();
  if (screen.guesses !== guesses.join(',')) return false;
  play.run = { g: [...guesses], i, drafts: screen.drafts ?? [] };
  return true;
}

export function saveRound() {
  const guesses = [...play.run.g];
  if (play.free) {
    if (!play.challenge) saved.free.g = guesses;
    // Remember completed draws too, so a friend's reply opens a duel even
    // after the sender has moved on to another six.
    if (play.challenge || finished(guesses)) {
      const key = play.games.map(game => game.id).join('.');
      delete saved.challenges[key];
      saved.challenges[key] = guesses;
      const keys = Object.keys(saved.challenges);
      if (keys.length > 20) delete saved.challenges[keys[0]];
    }
  } else if (play.archived) {
    saved.history[play.day.day] = guesses;
    if (finished(guesses)) saved.archived[play.day.day] = true;
  } else saved.g = guesses;
}
export const isDone = () => finished(roundGuesses());

export const outcomes = g => g.map((v, i) => outcome(v, play.games[i].count));

export const points = o => o.reduce((a, b) => a + b.pts, 0);

// The score so far. While a launch is running it leaves that one out, so nothing on screen gives the ending away.
function runningScore(guesses, omitCurrent) {
  return play.run.g.reduce((sum, guess, i) => {
    if (guess == null || (omitCurrent && i === play.run.i)) return sum;
    return sum + outcome(guesses[i], play.games[i].count).pts;
  }, 0);
}
export const total = omitCurrent => runningScore(play.run.g, omitCurrent);
export const rivalTotal = omitCurrent => runningScore(play.rival.guesses, omitCurrent);

// A total misread dims the screen, but the game stays recognizable.
export const screenLight = o => (o.tier === 0 ? 0.45 : 1);

// Apply the same lighting when the count settles and when a reveal is skipped.
export function resultMood(o) {
  bodyClass.toggle('miss', o.miss);
  document.body.dataset.mood = o.tier;
}

export const setMode = m => {
  if (bodyClass.contains('revisiting')) play.page.stop();
  delete document.body.dataset.mood;
  play.mode = m;
  bodyClass.remove('home', 'reading', 'launching', 'landed', 'recapping', 'away', 'stamped', 'miss', 'revisiting');
  bodyClass.add({ read: 'reading', launch: 'launching', result: 'landed', recap: 'recapping', home: 'home' }[m]);
  bodyClass.toggle('night', m === 'launch' || m === 'result');
};
