import { venueArt } from './forecast.js';
import { recap } from './recap.js';
import { dareTerms, meetRival } from './social.js';
import { scene } from './world/canvas.js';
import { $, bodyClass, calm, el, view } from './dom.js';
import { layout, reset } from './layout.js';
import { World } from './world/world.js';
import { beginRound, roundGuesses, isDone, outcomes, play, points, setMode } from './state.js';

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

// Wait briefly for the friend's name and group. If they're slow, fill them in when they arrive.
export async function meet(rival) {
  if (!rival) return;
  let late = false;
  const known = meetRival(rival).then(() => { if (late && play.rival === rival && play.mode === 'home') home(); });
  await Promise.race([known, new Promise(done => setTimeout(done, 900))]);
  late = true;
}

export function home(showStart = false) {
  const guesses = roundGuesses();
  if (isDone() && !showStart) {
    beginRound();
    return recap();
  }
  play.token++;
  setMode('home');
  play.run = null;
  play.guess = null;
  play.outcome = null;
  reset();
  const d = play.rival && outcomes(play.rival.guesses),
    nm = play.rival?.name || 'your friend';
  $('home').classList.toggle('dare', !!d);
  // A challenge opens at night, so it never passes for the ordinary start screen.
  bodyClass.toggle('night', !!d);
  for (const old of $('home').querySelectorAll('.dareTag,.dareScore,.dareTurns,.dareTerms')) old.remove();
  $('hTitle').translate = !!d;
  $('hTitle').textContent = d ? `Can you beat ${nm}?` : 'Flopcast';
  $('hText').textContent = d
    ? 'Same six Steam games. Prove you can spot a hit.'
    : 'Can you tell the Steam hits from the flops?';
  $('start').textContent = isDone() ? 'View results' : guesses.length ? 'Keep going' : d ? 'Take the dare' : 'Start the daily six';
  if (d) {
    // Their points for each game are the target. Their guesses stay hidden until the results.
    const score = el('div', 'dareScore');
    score.append(el('strong', '', points(d)), el('span', '', ' / 600'));
    const turns = el('div', 'dareTurns');
    turns.role = 'img';
    turns.ariaLabel = 'Points for each game: ' + d.map(o => o.pts).join(', ');
    turns.append(...d.map(o => {
      const turn = el('span');
      turn.title = o.pts + ' / 100';
      turn.dataset.tier = o.tier;
      return turn;
    }));
    $('hTitle').before(el('p', 'dareTag', (play.rival.club?.name || 'Challenge') + ' · ' + (play.free ? 'Free play' : 'Daily #' + play.day.number)));
    $('hTitle').after(score, turns);
    if ((play.rival.club || play.rival.friend) && !isDone()) $('start').after(dareTerms(play.rival));
  }
  fullHouse(play.games);
}
