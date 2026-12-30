import { scene } from './world/canvas.js';
import { $, calm, view } from './dom.js';
import { layout, reset } from './layout.js';
import { World } from './world/world.js';
import { isDone, outcomes, play, points, saved, setMode } from './state.js';

export const untilMidnight = () => {
  const n = new Date(),
    m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1),
    t = Math.max(1, Math.round((m - n) / 6e4));
  return t >= 60 ? `${Math.floor(t / 60)}h ${t % 60}m` : `${t}m`;
};

// The start screen's party: a full house, with more people always on the way.
export const fullHouse = () => {
  Object.assign(scene, {
    seats: 800,
    count: 640,
    pct: 1,
    art: null,
    lit: 1,
    party: true,
    ambient: true,
    walk: { from: 0, n: 110, dur: 7, travel: view.phone ? 2 : 3.6 },
  });
  layout();
  World.live(!calm);
};

export function home() {
  play.token++;
  setMode('home');
  play.run = null;
  play.guess = null;
  play.outcome = null;
  reset();
  const d = play.rival && outcomes(play.rival.guesses),
    nm = play.rival?.name || 'A friend',
    done = isDone();
  $('home').classList.toggle('dare', !!d);
  $('hTitle').textContent = d ? `${nm} scored ${points(d)}.` : 'Flopcast';
  $('hText').textContent = d
    ? 'Guess how many Steam reviews the same six games got.'
    : done
      ? `${points(outcomes(saved.g))} / 600 today`
      : 'Guess the review count for six Steam games. Each review brings one guest to your launch party.';
  $('start').textContent =
    d && done ? 'See who won' : d ? 'Take the dare' : done ? 'See your score' : saved.g.length ? 'Keep going' : 'Start';
  $('hNote').textContent = done && !d ? `New games in ${untilMidnight()}` : '';
  fullHouse();
}
