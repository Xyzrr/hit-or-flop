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

function walkers(t) {
  const k = scene.walk,
    w = scene.size,
    door = venueBox.x,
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

// Whoever didn't fit packs the floor in rows from edge to edge, nearest the venue first, until it's full.
// The far left stays clear for the next arrivals until they're walking in, so the floor never gives away what's coming.
// S.last is 1 in the last beat and 2 once it has landed.
function overflow(t, over) {
  const w = scene.size,
    door = venueBox.x,
    burst = scene.burst,
    xl = burst ? -w * 0.5 : door * 0.6,
    xr = burst ? view.width + w * 0.5 : door - w * 0.5,
    pitch = w * 0.62,
    cols = Math.max(1, Math.ceil((xr - xl) / pitch)),
    rows = burst ? Math.ceil(floorH() / (w * 0.5)) + 1 : Math.min(8, Math.ceil(floorH() / (w * 0.5))),
    n = cols * rows,
    q = Math.min(1, over / n),
    // the floor fills back row first (.7), a little deeper in the middle (.3); this is its share of the crowd turned back into a cut-off
    near = q >= 1 ? 2 : q < 0.2143 ? Math.sqrt(0.42 * q) : q < 0.7857 ? 0.7 * q + 0.15 : 1 - Math.sqrt(0.42 * (1 - q)),
    mid = burst ? camera.vx : xr,
    clip = scene.last > 1 ? -1e4 : scene.last && scene.walk ? door * 0.6 - (door * 0.6 + w) * clamp(scene.step * 2, 0, 1) : door * 0.6,
    hop = scene.moving || scene.party ? 0.22 : 0;
  if (Crowd.on && n > 300)
    return Crowd.draw({ mode: 1, n, w, g: camera.g, xl, xr, mid, near, cols, pitch, clip, t: t / 1000, hop, seed: 60 });
  const Q = peopleSprites(w);
  for (let i = 0; i < n; i++) {
    const row = Math.floor(i / cols),
      x = xl + ((i % cols) + (row & 1 ? 0.5 : 0) + (noise(i * 3 + 1) - 0.5) * 0.4) * pitch,
      e = Math.abs(x - mid),
      a = (Math.min(mid + e, xr) - Math.max(mid - e, xl)) / (xr - xl);
    if (x < clip || a * 0.3 + (row / rows) * 0.7 + (noise(i * 5 + 2) - 0.5) * 0.06 > near) continue;
    ctx.drawImage(
      Q[Math.floor(noise(i + 0.5) * 24)],
      x - w / 2,
      camera.g + w * (0.25 + row * 0.5) - w * 1.5 - Math.abs(Math.sin(t / 90 + i * 1.3)) * w * hop,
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
  if (scene.burst || over > 30) overflow(t, over);
  else if (over > 0) {
    const w = scene.size,
      q = peopleSprites(w);
    for (let k = 0; k < over; k++)
      ctx.drawImage(
        q[Math.floor(noise(k + 0.5) * 24)],
        venueBox.x - w * 1.3 - (Math.floor(k / 3) % 8) * w * 0.6,
        camera.g + w * (0.25 + (k % 3) * 0.34) - w * 1.5 - (scene.party ? w * 0.2 * Math.abs(Math.sin(t / 140 + k)) : 0),
        w,
        w * 1.5,
      );
  }
}
