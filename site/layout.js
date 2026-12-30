import { $, calm, clamp, view } from './dom.js';
import { play, total } from './state.js';
import { camera, scene } from './world/canvas.js';
import { World } from './world/world.js';
import { height } from './rules.js';
import { Sound } from './sound.js';
import { Effects } from './world/effects.js';

// Where everything goes on each screen. The slider's scale runs from lx for lw pixels.
export const cameraNow = () => {
  const c = cameraFor();
  return { gb: view.phone && play.mode === 'result' ? 46 : 9999, z: play.mode === 'result' ? scene.res : 1, ax: c.vx, ...c };
};

// After a forecast that was too high, the camera moves in on the few who came. The emptier the venue, the closer.
export const closeUp = o => (o.low || o.tier > 3 ? 1 : Math.min(2.2, 1 + 0.55 * Math.log10(o.guess / Math.max(1, o.count))));

function cameraFor() {
  const big = clamp(view.height * 0.042, 24, 42);
  if (play.mode === 'home') {
    if (view.phone) {
      const g = view.height - $('home').offsetHeight - 62;
      return {
        g,
        lx: view.width + 60,
        lw: 300,
        ps: 21,
        n: 0,
        up: 0,
        vx: view.width / 2,
        vw: view.width - 84,
        vh: Math.min(g - 96, view.width * 0.95),
      };
    }
    const g = view.height * 0.84,
      vw = Math.min(view.width * 0.46, 760);
    return {
      g,
      lx: view.width * 2,
      lw: 900,
      ps: big,
      n: 0,
      up: 0,
      vx: view.width - vw / 2 - Math.max(28, view.width * 0.06),
      vw,
      vh: Math.min(g - 96, vw * 0.78),
    };
  }
  if (play.mode === 'read') {
    if (view.phone)
      return { g: view.height - 146, lx: 28, lw: view.width - 56, ps: 13, vx: view.width / 2, vw: view.width - 90, vh: 112, n: 0, up: 0 };
    const g = view.height < 700 ? 262 : 322;
    return { g, lx: view.width - 330, lw: 292, ps: 15, vx: view.width - 184, vw: 296, vh: g - 122, n: 0, up: 0 };
  }
  if (play.mode === 'recap')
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
    const launch = play.mode === 'launch',
      low = Math.max(250, view.height * 0.44 - 44),
      g = launch ? view.height * 0.7 : Math.max(low, view.height - $('panel').offsetHeight - 44);
    return {
      g,
      lx: 20,
      lw: view.width - 46,
      ps: 21,
      vx: launch ? view.width / 2 + 44 : view.width / 2,
      vw: view.width - 120,
      vh: low - 112,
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
    vx: (L + view.width) / 2 + 14,
    vw: view.width - L - 100,
    vh: Math.min(g - 150, (view.width - L) * 0.62),
    n: 1,
    up: 0,
  };
}

export function layout(ms = 0) {
  view.width = innerWidth;
  view.height = innerHeight;
  view.phone = view.width < 700;
  World.size();
  const m = $('memo');
  if (view.phone !== (m.parentNode === $('folder'))) view.phone ? $('folder').prepend(m) : document.body.insertBefore(m, $('panel'));
  boxes();
  World.go(cameraNow(), calm ? 0 : ms);
  signs();
}

export function boxes() {
  const p = $('panel').style,
    ho = $('home').style,
    f = $('file').style,
    r = $('recap').style,
    c = $('commit').style,
    l = $('lane').style,
    g = cameraNow();
  if (view.phone) {
    ho.left = ho.right = '18px';
    ho.top = '';
    ho.bottom = '18px';
    ho.width = '';
    ho.translate = '';
    f.left = f.right = '8px';
    f.width = '';
    f.top = '62px';
    f.bottom = view.height - g.g + 158 + 'px';
    r.left = r.right = r.bottom = '0';
    r.width = '';
    r.top = '56px';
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
    const rx = Math.max(20, (view.width - 720) / 2);
    r.left = rx + 'px';
    r.right = 'auto';
    r.width = Math.min(720, view.width - rx - 24) + 'px';
    r.top = '64px';
    r.bottom = '20px';
  }
  if (play.mode === 'read') {
    const top = view.phone ? 148 : g.vh + 44;
    l.left = g.lx - 16 + 'px';
    l.width = g.lw + 32 + 'px';
    l.top = g.g - top + 'px';
    l.height = top + 62 + 'px';
    c.left = (view.phone ? 12 : view.width - 344) + 'px';
    c.width = (view.phone ? view.width - 24 : 320) + 'px';
    c.top = g.g + (view.phone ? 74 : 78) + 'px';
    const m = $('memo').style;
    if (view.phone) m.left = m.width = m.top = '';
    else {
      m.left = view.width - 344 + 'px';
      m.width = '320px';
      m.top = g.g + 154 + 'px';
    }
  }
  if (play.mode === 'launch' || play.mode === 'result') {
    if (view.phone) {
      p.left = p.right = '0';
      p.width = '';
      p.translate = '';
      if (play.mode === 'launch') {
        p.top = '74px';
        p.bottom = '';
      } else {
        p.top = '';
        p.bottom = '0';
      }
    } else {
      const px = Math.max(26, view.width * 0.03);
      p.left = px + 'px';
      p.width = Math.min(view.width * 0.4, 620) - px - 24 + 'px';
      p.right = p.bottom = '';
      p.top = play.mode === 'launch' ? view.height * 0.2 + 'px' : '50%';
      p.translate = play.mode === 'launch' ? '' : '0 -52%';
    }
  }
}

// The number over the door, and the slider's handle, sit on top of the canvas, so they follow the scene and its zoom. Before there's a forecast the sign stands on the empty lot.
function signs() {
  const C = camera,
    b = World.venue(),
    s = $('sign'),
    w = s.offsetWidth,
    h = s.offsetHeight,
    set = scene.seats != null;
  s.hidden = play.mode === 'home' || play.mode === 'recap';
  const x = clamp((set ? b.x + b.w / 2 : C.vx) - w / 2, 4, view.width - w - 4),
    y = set ? b.top - h - 3 - C.up : C.g - h - 30;
  s.style.transform = `translate(${C.ax + (x - C.ax) * C.z}px,${C.g + (y - C.g) * C.z}px) scale(${C.z})`;
  $('knob').style.left = 16 + (play.guess == null ? 0.46 : height(play.guess)) * C.lw + 'px';
}

World.onpaint = signs;

export function showTotal(v = total(play.mode === 'launch' || play.mode === 'result' ? 1 : 0)) {
  $('sum').textContent = v;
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
  showMuted();
};

export const reset = () => {
  $('total').className = '';
  Object.assign(scene, {
    last: 0,
    res: 1,
    walk: null,
    ambient: false,
    seats: null,
    count: 0,
    party: false,
    moving: false,
    flame: false,
    tumbleweed: null,
    burst: false,
    balloon: false,
    shake: 0,
  });
  camera.up = 0;
  Effects.clear();
  $('recap').hidden = true;
  $('panel').style.visibility = '';
  $('jack').className = '';
};
