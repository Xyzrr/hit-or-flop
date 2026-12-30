import { $, clamp } from './dom.js';
import { isDone, play, saved, sendGuesses, setMode, store } from './state.js';
import { Sound } from './sound.js';
import { recap } from './recap.js';
import { aim, exact, readPage } from './forecast.js';
import { commit, skip } from './launch.js';
import { STOPS, decode, height, nearest } from './rules.js';
import { layout, reset, showMuted } from './layout.js';
import { fullHouse, home } from './home.js';
import { Data } from './data.js';
import { leaveFree } from './free.js';

$('start').onclick = () => {
  if (!play.day) return boot();
  if (newDay()) return;
  Sound.wake();
  Sound.start();
  if (isDone()) {
    play.run = { g: saved.g, i: 6 };
    return recap();
  }
  play.run = { g: [...saved.g], i: saved.g.length };
  readPage();
};

addEventListener('keydown', e => {
  if ($('exact').open || $('filters').open || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key;
  if (play.mode === 'launch') {
    if ([' ', 'Enter', 'Escape'].includes(k) && !e.repeat) {
      e.preventDefault();
      skip();
    }
    return;
  }
  if (play.mode !== 'read') return;
  const inPage = $('folder').contains(e.target) && e.target !== $('folder'),
    R = $('range'),
    free = e.target === R || e.target === document.body;
  if (k === 'Enter' && free && !e.repeat) {
    e.preventDefault();
    commit();
  } else if (
    ['ArrowRight', 'ArrowLeft', 'ArrowUp', 'ArrowDown'].includes(k) &&
    (e.target === R || (e.target === document.body && /t$/.test(k)))
  ) {
    e.preventDefault();
    aim(
      play.guess == null
        ? 300
        : STOPS[clamp(STOPS.indexOf(nearest(height(play.guess))) + (k === 'ArrowUp' || k === 'ArrowRight' ? 1 : -1), 0, STOPS.length - 1)],
    );
  } else if (/^\d$/.test(k) && !inPage) {
    e.preventDefault();
    exact();
    $('exactIn').value = k;
  }
});

// A dare is for one day's six games, so on any other day the link just opens the game.
const fromHash = () => {
  const d = decode(location.hash);
  if (d) play.rival = d.day === play.day.number ? d : null;
  return !!d;
};

async function boot() {
  setMode('home');
  reset();
  $('freeplay').disabled = true;
  const b = $('start');
  $('hTitle').textContent = 'Flopcast';
  $('hText').textContent = $('hNote').textContent = '';
  b.hidden = true;
  layout();
  fullHouse();
  try {
    const d = await Data.load(saved.player);
    play.games = d.games;
    play.facts = Object.fromEntries(play.games.map(g => [g.id, g.facts]));
    play.day = d;
    $('freeplay').disabled = false;
  } catch (e) {
    console.error(e);
    $('freeplay').disabled = false;
    b.textContent = 'Try again';
    b.hidden = false;
    $('hText').textContent = 'Couldn’t load today’s games.';
    layout();
    return;
  }
  if (saved.day !== play.day.day) {
    saved.g = [];
    saved.day = play.day.day;
    store();
  }
  b.hidden = false;
  fromHash();
  home();
  sendGuesses();
}

// A page left open past midnight moves on to the new day, but never in the middle of a round.
const newDay = () => {
  const old = !play.free && play.day && (play.mode === 'home' || play.mode === 'recap') && Data.today() !== play.day.day;
  if (old) location.reload();
  return old;
};

addEventListener('visibilitychange', () => {
  if (!document.hidden) newDay();
});

setInterval(newDay, 3e4);

showMuted();

boot();

addEventListener('hashchange', () => {
  if (play.day && decode(location.hash)) {
    leaveFree();
    fromHash();
    home();
  }
});

let rz;

addEventListener('resize', () => {
  if ($('exact').open) return;
  clearTimeout(rz);
  rz = setTimeout(layout, 60);
});

document.fonts?.ready.then(() => layout());
