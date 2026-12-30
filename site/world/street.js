import { clamp, view } from '../dom.js';
import { camera, ctx, noise, scene } from './canvas.js';
import { venueBox } from './venue.js';
import { Crowd } from './crowd.js';
import { peopleSprites } from './people.js';
import { height } from '../rules.js';

// Outside: everyone walks in from the left. Up to 40 are drawn one by one and reach the door as the count ticks up. S.walk is {from,n,dur,travel}; S.step runs from below 0 to 1, when the last one is in.
// Everyone in a launch is one size: a seat in the venue you booked. A big crowd covers more of the floor, and once the floor is full nobody is added.
const floorH = () => Math.max(20, Math.min(view.height - camera.g, camera.gb || 1e4));

const PACK = 0.3;

export function walkers(t, door = venueBox.x) {
  const k = scene.walk,
    w = scene.size,
    P = Math.max(60, door),
    span = (P / k.travel) * k.dur,
    seen = Math.min(1, k.travel / k.dur),
    G = floorH(),
    n = Math.min(k.n, Math.ceil((P * G) / (PACK * w * w) / seen)),
    band = clamp((PACK * w * w * n * seen) / P, w * 0.9, Math.max(w * 0.9, G - w * 0.25));
  if (n > 300 && Crowd.on) {
    Crowd.draw({ mode: 0, n, w, g: camera.g, band, door, span, step: scene.step, t: t / 1000, hop: 0.17, seed: 1 + (k.from % 50) });
    return;
  }
  const q = peopleSprites(w),
    m = Math.min(n, 900),
    one = m === k.n && m <= 40,
    rows = one ? (m <= 8 ? 1 : m <= 40 && 2) : 0,
    h0 = height(k.from),
    h1 = height(k.from + k.n),
    put = (i, u, y) => {
      const d = span * (u - scene.step);
      if (d <= 0 || d > P + w) return;
      const f = Math.min(1, 0.15 + d / (P * 0.35));
      ctx.drawImage(
        q[Math.floor(noise(i + k.from + 0.5) * 24)],
        door - d - w * 0.4,
        camera.g + w * 0.25 + y * f - w * 1.5 - Math.abs(Math.sin(t / 85 + i * 1.9)) * w * 0.17,
        w,
        w * 1.5,
      );
    };
  if (one) for (let r = 0; r < rows; r++) for (let i = r; i < m; i += rows) put(i, (height(k.from + i + 1) - h0) / (h1 - h0), r * w * 0.45);
  else for (let i = 0; i < m; i++) put(i, i === m - 1 ? 1 : noise(i * 7 + 1), (i / m) * band);
}

// The first guests wait at the door. As the walls give way, that queue
// dissolves into two streams pushing out from the sides of the venue.
function queue(t, over, opacity) {
  const w = scene.size, q = peopleSprites(w);
  const rows = clamp(Math.floor(floorH() / (0.48 * w)), 1, 8);
  const cols = Math.max(1, Math.floor(venueBox.x / (0.67 * w)));
  ctx.save();
  ctx.globalAlpha = opacity;
  for (let i = 0; i < Math.min(over, rows * cols, 900); i++) {
    const col = i % cols, row = Math.floor(i / cols);
    const hop = scene.party || scene.moving ? w * 0.14 * Math.abs(Math.sin(t / 125 + i)) : 0;
    ctx.drawImage(
      q[Math.floor(noise(i + 0.5) * 24)],
      venueBox.x - w * (1 + col * 0.67 + (row % 2) * 0.22),
      camera.g + w * (row * 0.48 - 1.25 + noise(i + 7) * 0.09) - hop,
      w,
      w * 1.5,
    );
  }
  ctx.restore();
}

function overflow(t, over, age) {
  const w = scene.size,
    xl = -w * 0.5,
    xr = view.width + w * 0.5,
    pitch = w * 0.62,
    cols = Math.max(1, Math.ceil((xr - xl) / pitch)),
    rows = Math.ceil(floorH() / (w * 0.5)) + 1,
    n = cols * rows,
    q = Math.min(1, over / n),
    // the floor fills back row first (.7), a little deeper in the middle (.3); this is its share of the crowd turned back into a cut-off
    near = q >= 1 ? 2 : q < 0.2143 ? Math.sqrt(0.42 * q) : q < 0.7857 ? 0.7 * q + 0.15 : 1 - Math.sqrt(0.42 * (1 - q)),
    mid = camera.vx,
    gate = venueBox.w / 2,
    hop = scene.moving || scene.party ? 0.16 : 0;
  if (Crowd.on && n > 300)
    return Crowd.draw({ mode: 1, n, w, g: camera.g, xl, xr, mid, near, cols, pitch, age, gate, t: t / 1000, hop, seed: 60 });
  const Q = peopleSprites(w);
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols),
      x = xl + ((i % cols) + (row & 1 ? 0.5 : 0) + (noise(i * 3 + 1) - 0.5) * 0.4) * pitch,
      e = Math.abs(x - mid),
      // Fraction of street closer to either exit, counting the middle only once.
      distance = Math.abs(e - gate),
      a = (Math.min(distance, mid - gate - xl) + Math.min(distance, xr - mid - gate)
        + 2 * Math.min(distance, gate)) / (xr - xl);
    const rank = a * 0.3 + (row / rows) * 0.7 + (noise(i * 5 + 2) - 0.5) * 0.06;
    if (rank > near) continue;
    // Match the WebGL crowd. Stagger departure by depth, then land in a short arc.
    const phase = clamp((age - 0.42 * rank) / 0.54, 0, 1);
    if (!phase) continue;
    const remaining = (1 - phase) ** 3;
    const spread = (x < mid ? -1 : 1) * (gate - e) * remaining;
    const leap = Math.sin(Math.PI * phase) * Math.min(36, w * 1.6);
    const bob = Math.abs(Math.sin(t / 90 + i * 1.3)) * w * hop;
    ctx.drawImage(
      Q[Math.floor(noise(i + 0.5) * 24)],
      x + spread - w / 2,
      camera.g + w * (-1.25 + row * 0.5 * (1 - remaining) + noise(i + 9) * 0.14) - leap - bob,
      w,
      w * 1.5,
    );
  }
}

export function drawStreet(t, over) {
  if (camera.up >= 1) return;
  if (scene.ambient) {
    const k = scene.walk;
    scene.step = (((t / 1000) % (k.dur + k.travel * 1.05)) - k.travel) / k.dur;
  }
  if (scene.walk) walkers(t);
  if (!over) return;
  const age = scene.burstAt == null ? 2 : Math.max(0, (t - scene.burstAt) / 1000);
  if (!scene.burst || age < 0.3) queue(t, over, scene.burst ? 1 - age / 0.3 : 1);
  if (scene.burst) overflow(t, over, age);
}
