import { finished, nextGame } from './save.js';
import { linkCode } from './links.js';
import { initNavigation, enterRound, exitRound, dismissed } from './navigation.js';
import { initAnalytics } from './analytics.js';
import { recap } from './recap.js';
import { initSocial, takeDare } from './social.js';
import { suggestGame } from './suggest.js';
import './revisit.js';
import { $, clamp, el } from './dom.js';
import { beginRound, currentScreen, refreshProgress, isDone, play, reloadScreen, resumeRound, saved, sendGuesses, setDaily, setMode } from './state.js';
import { Sound } from './sound.js';
import { aim, exact, readPage } from './forecast.js';
import { commit, restoreResult, skip } from './launch.js';
import { STOPS, decode, height, nearest } from './rules.js';
import { layout, reset, showMuted } from './layout.js';
import { fullHouse, home, meet } from './home.js';
import { Data } from './data.js';
import { enterFree, leaveFree, restoreFree } from './free.js';

$('start').onclick = async () => {
  if (!play.day) return boot();
  if (newDay()) return;
  Sound.wake();
  if ((play.rival?.club || play.rival?.friend) && !isDone()) {
    const { token } = play;
    $('start').disabled = true;
    const ready = await takeDare(play.rival);
    $('start').disabled = false;
    if (!ready || play.token !== token) return;
  }
  enterRound(play.free ? 'free' : 'daily');
  if (isDone()) return home();
  Sound.start();
  beginRound();
  readPage();
};

$('suggest').onclick = suggestGame;

$('daily').onclick = () => {
  if (play.archived || linkCode('past')) return location.assign(location.pathname);
  if (!play.day || play.day.day !== Data.today()) return location.reload();
  if (!play.free && isDone()) return home();
  if (exitRound(play.challenge, finished(saved.g))) return;
  leaveFree();
  home();
};

$('next').onclick = () => {
  if (play.mode !== 'result') return;
  Sound.wake();
  dismissed('revisit');
  if (isDone()) return recap(true);
  play.run.i = nextGame(play.run.g, play.run.i);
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
  const onSlider = e.target === $('range');
  const onBody = e.target === document.body;
  const inPage = $('folder').contains(e.target) && e.target !== $('folder');
  const horizontal = k === 'ArrowLeft' || k === 'ArrowRight';
  const vertical = k === 'ArrowUp' || k === 'ArrowDown';
  if (k === 'Enter' && (onSlider || onBody) && !e.repeat) {
    e.preventDefault();
    commit();
  } else if ((horizontal && (onSlider || onBody)) || (vertical && onSlider)) {
    e.preventDefault();
    const step = k === 'ArrowUp' || k === 'ArrowRight' ? 1 : -1;
    if (play.guess == null) return aim(300);
    const index = STOPS.indexOf(nearest(height(play.guess)));
    aim(STOPS[clamp(index + step, 0, STOPS.length - 1)]);
  } else if (/^\d$/.test(k) && !inPage) {
    e.preventDefault();
    exact();
    $('exactIn').value = k;
  }
});

// Direct archive entries and challenge links both use the original six.
async function loadDaily(dare) {
  const date = new URLSearchParams(location.search).get('day');
  const today = Data.today();
  const past = linkCode('past');
  if (!dare && /^\d{4}-\d{2}-\d{2}$/.test(past) && past < today) {
    return { day: await Data.load(saved.player, past), archived: true };
  }
  if (dare && /^\d{4}-\d{2}-\d{2}$/.test(date) && date < today) {
    const old = await Data.load(saved.player, date).catch(() => null);
    if (old?.number === dare.day) return { day: old, archived: true };
  }
  return { day: await Data.load(saved.player, today), archived: false };
}

function restoreScreen(screen) {
  if (!resumeRound(screen)) return home();
  const { g, i } = play.run;
  readPage();
  if (g[i] != null) {
    play.guess = g[i];
    restoreResult();
  } else {
    if (Number.isInteger(screen.guess)) aim(screen.guess, true);
    $('folder').scrollTop = screen.scroll ?? 0;
  }
}

// Remember the current turn when leaving, including an unsubmitted slider value.
// resumeRound checks both lineup and saved guesses before restoring a result.
let dailyScreen, freeScreen;
function rememberRound() {
  if (!play.run) return;
  if (play.free) freeScreen = { screen: currentScreen(), games: play.games, challenge: play.challenge };
  else dailyScreen = currentScreen();
}

function navigate(round) {
  refreshProgress();
  play.page?.stop();
  if (round === 'free' && freeScreen) {
    const { games, challenge, screen } = freeScreen;
    if (!challenge && games.map(g => g.id).join(',') !== saved.free?.apps.join(',')) return location.reload();
    enterFree(games, challenge);
    return restoreScreen(screen);
  }
  if (play.free && !play.challenge) leaveFree();
  if (round === 'daily') return restoreScreen(dailyScreen);
  home(!play.free && !!dailyScreen);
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
  const dare = decode(linkCode('challenge'));
  try {
    const [{ day, archived }] = await Promise.all([loadDaily(dare), meet(dare)]);
    setDaily(day, archived);
    if (archived) {
      $('daily').ariaPressed = 'false';
      $('freeplay').ariaPressed = 'true';
    }
  } catch (e) {
    console.error(e);
    $('freeplay').disabled = false;
    $('home').hidden = false;
    b.textContent = 'Try again';
    b.hidden = false;
    $('hText').textContent = linkCode('past') ? 'Couldn’t load this past Daily.' : 'Couldn’t load today’s games.';
    layout();
    return;
  }
  $('home').hidden = false;
  b.hidden = false;
  const screen = reloadScreen();
  const notice = await restoreFree(screen);
  $('freeplay').disabled = false;
  play.dailyRival = dare?.day === play.day.number ? dare : null;
  // initNavigation consumes the one-shot continuation from the Google popup.
  const accepted = history.state?.acceptedDare;
  initNavigation(rememberRound, navigate);
  if (play.archived && !play.free && !dare && !screen && !isDone()) {
    beginRound();
    readPage();
  } else restoreScreen(screen);
  // A delayed lookup may reveal another invitation. Only accept what was shown.
  if (accepted?.url === location.href && play.rival && play.mode === 'home' && !isDone()
      && (!play.rival.club || accepted.group) && (!play.rival.friend || accepted.friend)) b.click();
  if (notice) {
    const message = el('p', 'note', notice);
    message.role = 'alert';
    (play.mode === 'recap' ? $('recap').firstElementChild : $('home')).prepend(message);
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

initAnalytics();
showMuted();

// Keep the unpositioned controls out of the first paint. A slow font server
// shouldn't hold up a playable round. Late fonts still trigger layout below.
const fonts = Promise.race([document.fonts?.ready, new Promise(resolve => setTimeout(resolve, 900))]);
Promise.all([boot(), fonts]).then(() => {
  layout();
  $('opening')?.remove();
  initSocial();
});

let rz;

addEventListener('resize', () => {
  if ($('social').open || $('exact').open) return;
  clearTimeout(rz);
  rz = setTimeout(layout, 60);
});

document.fonts?.ready.then(() => layout());
