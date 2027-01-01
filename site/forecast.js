import { modal } from './navigation.js';
import { suggestDemo } from './demoHint.js';
import { viewGame } from './analytics.js';
import { forecastDigits } from './format.js';
import { World } from './world/world.js';
import { outcomes, play, points, setMode } from './state.js';
import { layout, reset, showTotal } from './layout.js';
import { SteamPage } from './steam.js';
import { $, calm, clamp, el } from './dom.js';
import { camera, scene } from './world/canvas.js';
import { STOPS, TOP, height, nearest, num } from './rules.js';
import { Sound } from './sound.js';
import { commit } from './launch.js';
import { showNote } from './notes.js';

// The art for the venue's screen: Steam's header, or a screenshot with the game's name if the header fails or gives the answer away.
export const venueArt = g => {
  const m = new Image(),
    shot = g.cover ?? g.shots?.[0]?.[1],
    show = () => {
      m.onerror = null;
      m.title = g.name;
      if (shot) m.src = shot;
    };
  // Keep the venue canvas readable for snapshots when drawing Steam CDN artwork.
  m.crossOrigin = 'anonymous';
  m.alt = g.name;
  m.onload = World.paint;
  m.onerror = show;
  if (g.cover || !g.art) show();
  else m.src = g.art;
  return m;
};

export function readPage() {
  const { i } = play.run;
  play.token++;
  play.game = play.games[i];
  play.guess = null;
  play.outcome = null;
  reset();
  setMode('read');
  viewGame();
  World.live(false);
  play.page = SteamPage.mount($('page'), play.game, Sound.muted);
  $('folder').scrollTop = 0;
  showNote(play.game.memo);
  scene.lit = 0;
  scene.art = venueArt(play.game);
  $('revisit').textContent = 'Revisit game info';
  $('revisit').setAttribute('aria-expanded', 'false');
  $('tab').textContent = (play.archived && !play.free && !play.rival ? `#${play.day.number} · ` : '') + `${i + 1} of 6`;
  if (play.rival && i === 5) {
    const needed = points(outcomes(play.rival.guesses)) - points(outcomes(play.run.g.slice(0, i))) + 1;
    if (needed > 0 && needed <= 100) $('tab').textContent += ` · ${needed} to win`;
    if (needed === 101) $('tab').textContent += ' · 100 to tie';
  }
  $('commit').className = '';
  $('sign').className = 'ask';
  $('signNum').textContent = 'How many';
  $('sign').querySelector('span').textContent = 'reviews?';
  $('go').textContent = 'Drag to guess';
  $('go').disabled = true;
  $('lane').className = 'idle';
  $('range').min = 0;
  $('range').max = STOPS.length - 1;
  $('range').value = STOPS.indexOf(300);
  $('range').setAttribute('aria-valuetext', 'Not set');
  showTotal();
  layout();
  if (!calm) {
    $('file').animate(
      [
        { transform: 'translateY(60px)', opacity: 0 },
        { transform: 'none', opacity: 1 },
      ],
      { duration: 380, easing: 'cubic-bezier(.2,.9,.3,1)' },
    );
    Sound.paper();
  }
  const nx = play.games[i + 1];
  if (nx) for (const s of [nx.cover ?? nx.art, nx.video ? nx.poster : nx.shots[0]?.[1]]) if (s) new Image().src = s;
}

export function aim(v, quiet) {
  if (play.mode !== 'read' || play.outcome) return;
  v = clamp(Math.round(v), 0, TOP);
  if (v === play.guess) return;
  play.guess = v;
  scene.seats = v;
  $('sign').className = 'set';
  $('signNum').textContent = num(v);
  $('sign').querySelector('span').textContent = v === 1 ? 'review' : 'reviews';
  $('go').textContent = 'Launch';
  $('go').disabled = false;
  $('lane').className = '';
  $('commit').className = 'set';
  $('range').value = STOPS.indexOf(nearest(height(v)));
  $('range').setAttribute('aria-valuetext', num(v) + ' reviews');
  World.paint();
  if (!quiet) {
    Sound.wake();
    Sound.tick(height(v));
  }
}

const nudge = d => aim((play.guess ?? 300) + d);

for (const [id, d] of [
  ['less', -1],
  ['more', 1],
]) {
  let t = 0,
    n = 0;
  const stop = () => clearTimeout(t),
    rep = () => {
      nudge(d * (n++ > 25 ? Math.max(1, Math.round(play.guess * 0.01)) : 1));
      t = setTimeout(rep, n === 1 ? 380 : 55);
    };
  $(id).onpointerdown = e => {
    n = 0;
    rep();
    e.preventDefault();
  };
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) $(id).addEventListener(ev, stop);
  $(id).onclick = e => {
    if (e.detail === 0) nudge(d);
  };
}

{
  let drag = null;
  const g = $('grab'),
    C = camera;
  for (const [v, l] of [
    [0, '0'],
    [10, '10'],
    [100, '100'],
    [1000, '1k'],
    [10000, '10k'],
    [100000, '100k'],
  ]) {
    const e = el('span', '', l);
    e.style.left = height(v) * 100 + '%';
    $('ticks').append(e);
  }
  const hit = (e, id) => {
      const b = $(id).getBoundingClientRect();
      return e.clientX > b.left - 6 && e.clientX < b.right + 6 && e.clientY > b.top - 6 && e.clientY < b.bottom + 6;
    },
    to = e => aim(nearest(clamp((e.clientX - drag.off - C.lx) / C.lw, 0, 1)));
  g.onpointerdown = e => {
    if (play.mode !== 'read' || play.outcome) return;
    g.setPointerCapture(e.pointerId);
    const x = C.lx + (play.guess == null ? 0.46 : height(play.guess)) * C.lw,
      track = e.clientY > C.g + 12 && !hit(e, 'knob');
    drag = { off: track ? 0 : e.clientX - x, x: e.clientX, moved: track };
    if (track) to(e);
    $('range').focus({ preventScroll: true });
    e.preventDefault();
  };
  g.onpointermove = e => {
    if (!drag) return;
    if (!drag.moved && Math.abs(e.clientX - drag.x) > 4) drag.moved = true;
    if (drag.moved) to(e);
  };
  g.onpointerup = () => {
    if (drag && !drag.moved && play.guess == null) aim(300);
    if (drag?.moved) void suggestDemo();
    drag = null;
  };
  g.onpointercancel = () => (drag = null);
}

$('sign').onclick = exact;
$('range').onchange = suggestDemo;
$('range').onkeyup = e => { if (e.key.startsWith('Arrow')) void suggestDemo(); };
$('range').oninput = e => aim(STOPS[+e.target.value]);

export function exact() {
  if (play.mode !== 'read' || play.outcome) return;
  $('exactIn').setCustomValidity('');
  $('exactIn').value = play.guess ?? '';
  modal($('exact'), exact);
  $('exactIn').select();
}

const bounds = num(0) + ' to ' + num(TOP);
$('exactIn').placeholder = bounds;
$('exactIn').oninput = ({ target }) => {
  target.value = forecastDigits(target.value);
  target.setCustomValidity(+target.value > TOP ? `Enter a number from ${bounds}.` : '');
};

$('exact').oncancel = () => { $('exactIn').value = ''; };
$('exact').onclose = () => {
  const v = $('exactIn').value;
  if (v !== '') aim(+v);
};

$('exact').onclick = e => {
  if (e.target === $('exact')) {
    $('exactIn').value = '';
    $('exact').close();
  }
};

$('go').onclick = e => {
  e.stopPropagation();
  commit();
};
