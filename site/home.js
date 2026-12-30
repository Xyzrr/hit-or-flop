import { venueArt } from './forecast.js';
import { recap } from './recap.js';
import { scene } from './world/canvas.js';
import { $, calm, view } from './dom.js';
import { layout, reset } from './layout.js';
import { World } from './world/world.js';
import { dailyGuesses, isDone, outcomes, play, points, setMode } from './state.js';

export const untilMidnight = () => {
  const n = new Date(),
    m = new Date(n.getFullYear(), n.getMonth(), n.getDate() + 1),
    t = Math.max(1, Math.round((m - n) / 6e4));
  return t >= 60 ? `${Math.floor(t / 60)}h ${t % 60}m` : `${t}m`;
};

// The start screen's party: a full house, with more people always on the way.
export const fullHouse = (games = []) => {
  Object.assign(scene, {
    seats: 800,
    count: 640,
    pct: 1,
    art: null,
    preview: games.map(game => ({ image: venueArt(game), name: game.name })),
    previewStart: performance.now(),
    lit: 1,
    party: true,
    ambient: true,
    walk: { from: 0, n: 110, dur: 7, travel: view.phone ? 2 : 3.6 },
  });
  layout();
  World.live(!calm);
};

export function home() {
  if (isDone()) {
    play.run = { g: [...dailyGuesses()], i: dailyGuesses().length };
    return recap();
  }
  play.token++;
  setMode('home');
  play.run = null;
  play.guess = null;
  play.outcome = null;
  reset();
  const d = play.rival && outcomes(play.rival.guesses),
    nm = play.rival?.name || 'A friend';
  $('home').classList.toggle('dare', !!d);
  $('hTitle').textContent = d ? `${nm} scored ${points(d)}.` : 'Flopcast';
  $('hText').textContent = d
    ? `Daily #${play.day.number} · Guess the reviews for the same six games. Beat ${nm === 'A friend' ? 'their' : nm + '’s'} score.`
    : 'Can you tell the Steam hits from the flops?';
  $('start').textContent = d ? 'Take the dare' : dailyGuesses().length ? 'Keep going' : 'Start the daily six';
  fullHouse(play.games);
}
