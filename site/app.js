import { initSocial } from './social.js';
import './revisit.js';
import { $, clamp, el } from './dom.js';
import { roundGuesses, isDone, play, reconcileLineup, reloadScreen, saved, sendGuesses, setMode, store } from './state.js';
import { Sound } from './sound.js';
import { aim, exact, readPage } from './forecast.js';
import { commit, restoreResult, skip } from './launch.js';
import { STOPS, decode, decodeFree, height, nearest } from './rules.js';
import { layout, reset, showMuted } from './layout.js';
import { fullHouse, home } from './home.js';
import { Data } from './data.js';
import { leaveFree, openFreeLineup } from './free.js';

$('start').onclick = () => {
  if (!play.day) return boot();
  if (newDay()) return;
  Sound.wake();
  Sound.start();
  const g = [...roundGuesses()];
  play.run = { g, i: g.length };
  readPage();
};

addEventListener('keydown', e => {
  if ($('social').open || $('exact').open || $('filters').open || e.metaKey || e.ctrlKey || e.altKey) return;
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

// Only compare forecasts against the exact lineup that produced them.
const fromHash = () => {
  const d = decode(location.hash);
  if (d) play.dailyRival = d.day === play.day.number ? d : null;
  return !!d;
};

function restoreScreen(screen) {
  if (!screen || screen.free !== play.free || screen.mode === 'recap' ||
      screen.apps !== play.games.map(g => g.id).join(',')) return false;
  const g = [...roundGuesses()], { i, guess } = screen;
  if (g.join(',') !== screen.guesses || !Number.isInteger(i) || !play.games[i] ||
      (g.length !== i && g.length !== i + 1)) return false;
  play.run = { g, i };
  readPage();
  if (g.length > i) {
    play.guess = g[i];
    restoreResult();
  } else if (Number.isInteger(guess)) aim(guess, true);
  return true;
}

async function boot() {
  setMode('home');
  reset();
  $('freeplay').disabled = true;
  const b = $('start');
  $('hTitle').textContent = 'Flopcast';
  $('hText').textContent = '';
  $('home').hidden = isDone() && saved.day === Data.today();
  b.hidden = true;
  layout();
  fullHouse();
  try {
    const date = new URLSearchParams(location.search).get('day');
    const dare = decode(location.hash);
    const today = Data.today();
    let d;
    if (dare && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < today) {
      const old = await Data.load(saved.player, date).catch(() => null);
      if (old?.number === dare.day) d = old;
    }
    play.archived = !!d;
    d ??= await Data.load(saved.player, today);
    play.games = d.games;
    play.facts = Object.fromEntries(play.games.map(g => [g.id, g.facts]));
    play.day = d;
  } catch (e) {
    console.error(e);
    $('freeplay').disabled = false;
    $('home').hidden = false;
    b.textContent = 'Try again';
    b.hidden = false;
    $('hText').textContent = 'Couldn’t load today’s games.';
    layout();
    return;
  }
  if (saved.day && saved.day !== Data.today() && saved.g.length && !saved.history[saved.day]) saved.history[saved.day] = saved.g;
  if (!play.archived && saved.day !== play.day.day) {
    saved.g = [];
    saved.day = play.day.day;
  }
  reconcileLineup(play.day);
  store();
  $('home').hidden = false;
  b.hidden = false;
  const freeLink = location.hash.startsWith('#free1-');
  const challenge = decodeFree(location.hash);
  const screen = reloadScreen();
  const resumeFree = !freeLink && screen?.free && screen.apps === saved.free?.apps.join(',');
  const apps = challenge?.apps ?? (resumeFree ? saved.free.apps : null);
  const available = apps && await openFreeLineup(apps, challenge).catch(() => false);
  $('freeplay').disabled = false;
  fromHash();
  if (!restoreScreen(screen)) home();
  if ((freeLink || resumeFree) && !available) {
    const notice = resumeFree ? 'Couldn’t restore your Free play games. Try Free play again.' : 'This Free play challenge couldn’t load. The link may be incomplete or a game unavailable.';
    const message = el('p', 'note', notice);
    message.role = 'alert';
    (play.mode === 'recap' ? $('recap') : $('home')).prepend(message);
  }
  sendGuesses();
}

// A page left open past midnight moves on to the new day, but never in the middle of a round.
const newDay = () => {
  const old = !play.archived && !play.free && play.day && (play.mode === 'home' || play.mode === 'recap') && Data.today() !== play.day.day;
  if (old) location.replace(location.pathname);
  return old;
};

addEventListener('visibilitychange', () => {
  if (!document.hidden) newDay();
});

setInterval(newDay, 3e4);

showMuted();

// Keep the unpositioned controls out of the first paint. A slow font server
// shouldn't hold up a playable round. Late fonts still trigger layout below.
const fonts = Promise.race([document.fonts?.ready, new Promise(resolve => setTimeout(resolve, 900))]);
Promise.all([boot(), fonts]).then(() => {
  layout();
  $('opening')?.remove();
  initSocial();
});

// Re-enter through boot for new links, including back/forward between two
// different lineups. Never apply a rival to a previously loaded round.
addEventListener('hashchange', e => {
  if ([e.oldURL, e.newURL].some(url => new URL(url).hash.startsWith('#free1-'))) return location.reload();
  if (play.day && decode(location.hash)) {
    leaveFree();
    fromHash();
    home();
  }
});

let rz;

addEventListener('resize', () => {
  if ($('social').open || $('exact').open) return;
  clearTimeout(rz);
  rz = setTimeout(layout, 60);
});

document.fonts?.ready.then(() => layout());
