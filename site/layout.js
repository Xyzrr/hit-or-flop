import { $, calm, clamp, view } from './dom.js';
import { outcomes, play, points, total } from './state.js';
import { camera, scene } from './world/canvas.js';
import { World } from './world/world.js';
import { height } from './rules.js';
import { Sound } from './sound.js';
import { Effects } from './world/effects.js';
import { fitNote } from './notes.js';

// Where everything goes on each screen. The slider's scale runs from lx for lw pixels.
export const cameraNow = () => {
  const c = cameraFor();
  // Build the miniature from the launch geometry. Only its projection changes on submit.
  c.venueScale = 1;
  if (play.mode === 'read') {
    const { vw, vh, ps } = cameraFor('launch');
    c.venueScale = Math.min(1, c.vw / vw, c.vh / vh);
    Object.assign(c, { vw, vh, ps });
  }
  return c;
};

function cameraFor(mode = play.mode) {
  const big = clamp(view.height * 0.042, 24, 42);
  if (mode === 'home') {
    const n = play.rival ? 1 : 0;
    if (view.phone) {
      const g = view.height - $('home').offsetHeight - (n ? 16 : 62),
        vh = Math.min(g - (n ? 72 : 96), view.width * (n ? 0.62 : 0.95));
      return {
        g,
        lx: view.width + 60,
        lw: 300,
        ps: 21,
        n,
        up: 0,
        // A challenge can fill a short phone. Leave the venue out when there's no room for it.
        vx: vh < 60 ? view.width * -2 : view.width / 2,
        vw: view.width - 84,
        vh: Math.max(60, vh),
      };
    }
    const g = view.height * 0.84,
      vw = Math.min(view.width * 0.46, 760);
    return {
      g,
      lx: view.width * 2,
      lw: 900,
      ps: big,
      n,
      up: 0,
      vx: view.width - vw / 2 - Math.max(28, view.width * 0.06),
      vw,
      vh: Math.min(g - 96, vw * 0.78),
    };
  }
  if (mode === 'read') {
    if (shortLandscape()) {
      const width = Math.min(320, Math.floor(view.width * 0.45));
      const g = view.height - 144;
      return { g, lx: view.width - width, lw: width - 32, ps: 13, vx: view.width - width / 2 - 16,
        vw: width - 32, vh: Math.max(45, g - 122), n: 0, up: 0 };
    }
    if (view.phone)
      return { g: view.height - 146, lx: 28, lw: view.width - 56, ps: 13, vx: view.width / 2, vw: view.width - 90, vh: 112, n: 0, up: 0 };
    const g = view.height < 700 ? 262 : 322;
    return { g, lx: view.width - 330, lw: 292, ps: 15, vx: view.width - 184, vw: 296, vh: g - 122, n: 0, up: 0 };
  }
  if (mode === 'recap')
    return {
      g: view.height - Math.max(70, view.height * 0.13),
      lx: view.width + 400,
      lw: 600,
      ps: 20,
      n: 0,
      up: 0,
      vx: view.width / 2,
      vw: 400,
      vh: 200,
    };
  // On a phone the venue is as big on launch night as it will be above the tallest result, so nobody changes size in between.
  if (view.phone) {
    const launch = mode === 'launch',
      low = Math.max(250, view.height * 0.44 - 44),
      g = launch ? view.height * 0.7 : Math.max(low, view.height - $('panel').offsetHeight - 44);
    return {
      g,
      lx: 20,
      lw: view.width - 46,
      ps: 21,
      vx: launch ? view.width / 2 + 25 : view.width / 2,
      vw: view.width - 120,
      // Leave room for the header, result marquee and raised roof.
      vh: low - 152,
      n: 1,
      up: 0,
    };
  }
  const g = view.height * 0.82,
    L = Math.min(view.width * 0.4, 620);
  return {
    g,
    lx: 0,
    lw: view.width,
    ps: big,
    vx: mode === 'launch' ? view.width * 0.56 : (view.width - L) / 2,
    vw: view.width - L - 100,
    vh: Math.min(Math.max(100, g - 216), (view.width - L) * 0.62),
    n: 1,
    up: 0,
  };
}

// A stacked phone layout leaves no room to read the store in landscape.
const shortLandscape = () => view.width >= 500 && view.height < 500;

export function layout(ms = 0) {
  view.width = innerWidth;
  view.height = innerHeight;
  view.phone = view.width < 700;
  World.size();
  const m = $('memo');
  const inFolder = view.phone || view.height < 600 || document.body.classList.contains('revisiting');
  if (inFolder) m.style.left = m.style.width = m.style.top = '';
  if (inFolder !== (m.parentNode === $('folder'))) inFolder ? $('folder').prepend(m) : document.body.insertBefore(m, $('panel'));
  fitNote();
  boxes();
  World.go(cameraNow(), calm ? 0 : ms);
  signs();
}

export function boxes() {
  $('sign').disabled = play.mode !== 'read';
  const p = $('panel').style,
    ho = $('home').style,
    f = $('file').style,
    c = $('commit').style,
    l = $('lane').style,
    g = cameraFor();
  if (view.phone) {
    ho.left = ho.right = '18px';
    ho.top = '';
    ho.bottom = '18px';
    ho.width = '';
    ho.translate = '';
    f.left = f.right = '8px';
    f.width = '';
    f.top = '62px';
    if (play.mode === 'read') f.bottom = view.height - g.g + 158 + 'px';
  } else {
    const hx = Math.max(28, view.width * 0.075);
    ho.left = hx + 'px';
    ho.right = ho.bottom = '';
    ho.top = '50%';
    ho.translate = '0 -50%';
    ho.width = Math.min(620, view.width * 0.42) + 'px';
    f.left = '20px';
    f.right = '';
    f.width = view.width - 384 + 'px';
    f.top = '66px';
    f.bottom = '16px';
  }
  if (play.mode === 'read') {
    const compact = shortLandscape();
    const top = view.phone && !compact ? 148 : g.vh + 44;
    if (compact) {
      f.left = '8px';
      f.right = '';
      f.width = g.lx - 48 + 'px';
      f.bottom = '10px';
    }
    l.left = g.lx - 16 + 'px';
    l.width = g.lw + 32 + 'px';
    l.top = g.g - top + 'px';
    l.height = top + 62 + 'px';
    c.left = compact ? l.left : (view.phone ? 12 : view.width - 344) + 'px';
    c.width = compact ? l.width : (view.phone ? view.width - 24 : 320) + 'px';
    c.top = g.g + (view.phone ? 74 : 78) + 'px';
    if ($('memo').parentNode !== $('folder')) {
      const m = $('memo').style;
      m.left = view.width - 344 + 'px';
      m.width = '320px';
      m.top = g.g + 154 + 'px';
    }
  }
  if (play.mode === 'launch') {
    Object.assign(p, { left: '0', right: '', top: '0', bottom: '', width: '', translate: '' });
  } else if (play.mode === 'result') {
    p.transform = '';
    if (view.phone) {
      if (document.body.classList.contains('revisiting')) f.bottom = 'calc(86px + env(safe-area-inset-bottom))';
      Object.assign(p, { left: '0', right: '0', width: '', translate: '', top: '', bottom: '0' });
    } else {
      const inset = clamp(view.width * 0.03, 22, 40);
      f.width = view.width - Math.min(view.width * 0.4, 620) - 20 + 'px';
      p.right = inset + 'px';
      p.width = Math.min(view.width * 0.4, 620) - inset - 24 + 'px';
      p.left = p.bottom = p.translate = '';
      // Keep Next at Launch's height. Scroll tall results inside the panel
      // instead of pushing the button out from under the pointer.
      const desired = cameraFor('read').g + 78 - $('next').offsetTop;
      const top = clamp(desired, 60, Math.max(60, view.height - $('next').offsetTop - $('next').offsetHeight - 14));
      p.top = top + 'px';
      p.setProperty('--panel-top', p.top);
    }
  }
}

// The number over the door, and the slider's handle, sit on top of the canvas, so they follow the venue. Before there's a forecast the sign stands on the empty lot.
function signs() {
  $('sign').hidden = play.mode !== 'read';
  const C = camera,
    b = World.venue(),
    s = play.mode === 'launch' ? $('panel') : $('sign'),
    w = s.offsetWidth,
    h = s.offsetHeight,
    set = scene.seats != null;
  if (play.mode === 'result') {
    const board = $('finalSign');
    const roof = b.top - C.up;
    const right = view.phone ? view.width : $('panel').offsetLeft;
    const x = clamp(C.vx, board.offsetWidth / 2 + 10, right - board.offsetWidth / 2 - 10);
    const y = Math.max(62, roof - board.offsetHeight - 9);
    board.style.transform = `translate(${x - board.offsetWidth / 2}px,${y}px)`;
    return;
  }
  if (play.mode === 'launch') {
    const x = clamp(C.vx, w / 2 + 9, view.width - w / 2 - 9);
    const y = b.top - 8 - C.up;
    const scale = Math.min(1, (b.top - 62) / h, 0.6 + C.n * 0.4);
    s.style.transform = `translate(${x - w / 2}px,${y - h}px) scale(${Math.max(0.35, scale)})`;
    return;
  }
  const x = clamp((set ? b.x + b.w / 2 : C.vx) - w / 2, 4, view.width - w - 4),
    y = set ? b.top - h - 3 - C.up : C.g - h - 30;
  s.style.transform = `translate(${x}px,${y}px)`;
  $('knob').style.left = 16 + (play.guess == null ? 0.46 : height(play.guess)) * C.lw + 'px';
}

World.onpaint = signs;

export function showTotal(v = total(play.mode === 'launch' || play.mode === 'result' ? 1 : 0)) {
  $('sum').textContent = v;
  const rival = play.rival;
  $('total').toggleAttribute('data-duel', !!rival);
  if (rival) {
    const completed = play.run.i + (play.mode === 'result' ? 1 : 0);
    const theirScore = points(outcomes(rival.guesses.slice(0, completed)));
    $('opponent').textContent = rival.name || 'Friend';
    $('theirSum').textContent = theirScore;
  }
}

export const showMuted = () => {
  $('mute').ariaLabel = Sound.muted ? 'Turn sound on' : 'Mute';
  $('mute').innerHTML =
    `<svg viewBox="0 0 24 24" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path fill="currentColor" d="M3 9.5v5h4l5 4v-13l-5 4z"/>${Sound.muted ? '<path d="m16 9 5 6m0-6-5 6"/>' : '<path d="M16 9q2 3 0 6m3-9q4 6 0 12"/>'}</svg>`;
};

$('mute').onclick = e => {
  e.stopPropagation();
  Sound.wake();
  Sound.mute();
  play.page?.setMuted(Sound.muted);
  showMuted();
};

export const reset = () => {
  $('panel').scrollTop = 0;
  $('total').className = '';
  Object.assign(scene, {
    last: 0,
    marquee: 0,
    lastSeat: 0,
    wave: 0,
    walk: null,
    groups: [],
    arrivals: null,
    street: null,
    ambient: false,
    preview: null,
    seats: null,
    count: 0,
    party: false,
    moving: false,
    flame: false,
    tumbleweed: null,
    burst: false,
    balloon: false,
    dim: 0,
    burstAt: null,
  });
  camera.up = 0;
  Effects.clear();
  $('recap').hidden = true;
  $('panel').style.visibility = '';
  $('jack').className = '';
};
