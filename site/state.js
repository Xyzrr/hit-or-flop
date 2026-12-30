import { Data } from './data.js';
import { CALLED, outcome } from './rules.js';
import { bodyClass } from './dom.js';

// What's on screen now. run is the round: { g: guesses, i: which game }. rival is the friend from a dare link.
// token changes whenever the screen does, so anything still animating knows to stop.
export const play = {
  day: null,
  free: false,
  games: [],
  facts: {},
  run: null,
  rival: null,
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
const KEY = 'flopcast';

export const dayNumber = () => Date.parse(play.day.day) / 864e5;

export const saved = { free: null, player: '', day: '', g: [], streak: 0, last: 0, exact: [], unsent: [] };

try {
  const o = JSON.parse(localStorage[KEY] || 'null');
  if (o && Array.isArray(o.g)) for (const k in saved) saved[k] = o[k] ?? saved[k];
} catch {}

saved.player ||= Data.player();

export const store = () => {
  try {
    localStorage[KEY] = JSON.stringify(saved);
  } catch {}
};

let sending = false;

export async function sendGuesses() {
  if (sending || !saved.unsent.length) return;
  sending = true;
  const n = saved.unsent.length,
    left = await Data.send(saved.player, saved.unsent.slice(0, n));
  saved.unsent = [...left, ...saved.unsent.slice(n)];
  sending = false;
  store();
  if (!left.length && saved.unsent.length) sendGuesses();
}

export const isDone = () => saved.g.length >= 6;

export const outcomes = g => g.map((v, i) => outcome(v, play.games[i].count));

export const points = o => o.reduce((a, b) => a + b.pts, 0);

export const called = o => o.filter(x => x.tier >= CALLED).length;

// The score so far. While a launch is running it leaves that one out, so nothing on screen gives the ending away.
export const total = (less = 0) => {
  const g = play.run ? play.run.g : saved.g;
  return points(outcomes(less ? g.slice(0, -less) : g));
};

export const setMode = m => {
  play.mode = m;
  bodyClass.remove('home', 'reading', 'launching', 'landed', 'recapping', 'away', 'stamped');
  bodyClass.add({ read: 'reading', launch: 'launching', result: 'landed', recap: 'recapping', home: 'home' }[m]);
  bodyClass.toggle('night', m === 'launch' || m === 'result');
};
