import { camera, ctx, noise, scene } from './canvas.js';
import { view } from '../dom.js';
import { COATS, HAIR, SKIN, drawSeated, groupOf, look } from './people.js';

let plan = null;
let planKey = '';

// Friends tend to choose neighboring seats. Rank whole parties once per
// layout so the order stays put as the count rises or the camera moves.
function seatingOrder(n, N, cols, rows) {
  const parties = [];
  for (let row = 0; row < rows; row++) {
    const width = Math.min(cols, N - row * cols);
    for (let col = 0; col < width;) {
      const start = row * cols + col, seed = n * 31 + start * 7;
      const roll = noise(seed);
      const size = Math.min(width - col, roll < .3 ? 1 : roll < .76 ? 2 : roll < .94 ? 3 : 4);
      // Prefer a clear view near the center, several rows back from the
      // screen. A few parties head straight for the ends of the rows.
      const side = Math.abs(2 * col + size - width) / cols;
      const depth = Math.abs((row + .5) / rows - .43);
      const aisle = noise(seed + 1) < .09;
      const distance = Math.hypot(aisle ? 1 - side : side, depth * 1.45);
      const priority = distance + noise(seed + 2) * .43 + (aisle ? .21 : 0);
      parties.push({ start, size, priority });
      col += size;
    }
  }
  parties.sort((a, b) => a.priority - b.priority);
  const order = new Uint32Array(N);
  let next = 0;
  for (const { start, size } of parties) {
    // The first person through the entrance takes the far seat.
    for (let i = size - 1; i >= 0; i--) order[next++] = start + i;
  }
  return order;
}

export function planSeats(n, w, h, cap = 0.36) {
  const k = [n, w, h, camera.ps, view.width, cap].join('|');
  if (k === planKey) return plan;
  planKey = k;
  const cell = view.width < 700 ? 3.4 : Math.max(4.2, view.width / 300),
    max = Math.max(100, (w * h) / cell ** 2 / 1.1),
    N = Math.min(n, Math.floor(max));
  let a = Math.min(Math.sqrt((w * h) / Math.max(1, N)), h * cap, w * 0.3, camera.ps * 1.3);
  while (Math.floor(w / a) * Math.floor(h / a) < N) a *= 0.985;
  let cols = Math.floor(w / a),
    rows = Math.ceil(N / cols);
  if (rows > 1 && N / cols < 3) {
    cols = Math.ceil(N / rows);
  }
  const px = Math.min(w / cols, a * 1.35),
    py = Math.min(h / rows, a * 1.25),
    X = new Float32Array(N),
    Y = new Float32Array(N);
  for (let i = 0; i < N; i++) {
    const row = Math.floor(i / cols),
      inRow = row === rows - 1 ? N - row * cols : cols;
    X[i] = ((i % cols) - (inRow - 1) / 2) * px;
    Y[i] = -row * py;
  }
  const order = seatingOrder(n, N, cols, rows),
    rank = new Uint32Array(N);
  order.forEach((i, j) => (rank[i] = j));
  return (plan = {
    n,
    N,
    a: Math.min(a, px, py * 1.15),
    py,
    px,
    rows,
    cols,
    X,
    Y,
    order,
    rank,
    w,
    h,
    still: N > 600 ? newStills(w, h) : null,
  });
}

// Past 600 seats, whoever has sat down is stamped on a still picture, so only new arrivals cost anything. Two pictures, so half can bounce while the other half lands.
function newStills(w, h) {
  const d = Math.min(devicePixelRatio || 1, 2),
    pad = 14,
    mk = () => {
      const m = document.createElement('canvas');
      m.width = Math.ceil((w + pad * 2) * d);
      m.height = Math.ceil((h + pad * 2) * d);
      const g = m.getContext('2d');
      g.setTransform(d, 0, 0, d, (w / 2 + pad) * d, (h + pad) * d);
      return m;
    };
  return { pad, seats: mk(), who: [mk(), mk()], done: 0, painted: false, pct: null };
}

// A single jump travels along the rows. x runs from 0 at the left wall to 1.
export function wave(t, x, a) {
  const phase = (t - scene.wave - x * 530) / 320;
  return phase > 0 && phase < 1 ? Math.max(6, a * 0.65) * 4 * phase * (1 - phase) : 0;
}

export function drawStill(P, K, fill, drop, t) {
  const S0 = P.still,
    a = P.a,
    g0 = S0.seats.getContext('2d'),
    put = (m, dy = 0) =>
      ctx.drawImage(m, -P.w / 2 - S0.pad, -P.h - S0.pad - drop - dy, P.w + S0.pad * 2, P.h + S0.pad * 2);
  if (!S0.painted) {
    S0.painted = true;
    g0.fillStyle = K.seat;
    for (let i = 0; i < P.N; i++) g0.fillRect(P.X[i] - a * 0.3, P.Y[i] - a * 0.42, a * 0.62, a * 0.34);
  }
  // Let arrivals cross the room before stamping them onto the cached stands.
  const arrived = fill, duration = 400;
  if (scene.arrivals && scene.last !== 2) {
    while (fill > 0 && t - scene.arrivals[Math.floor((fill - 1) * P.n / P.N)] < duration) fill--;
  }
  if (fill < S0.done || S0.groups !== scene.groups || S0.pct !== scene.pct) {
    for (const m of S0.who) {
      const g = m.getContext('2d');
      g.save();
      g.setTransform(1, 0, 0, 1, 0, 0);
      g.clearRect(0, 0, m.width, m.height);
      g.restore();
    }
    S0.done = 0;
    S0.pct = scene.pct;
    S0.groups = scene.groups;
  }
  if (fill > S0.done) {
    const G = S0.who.map(m => m.getContext('2d')),
      list = P.order.subarray(S0.done, fill);
    if (a < 4.5) {
      for (const i of list) {
        const g = G[i & 1],
          id = Math.floor(P.rank[i] * P.n / P.N),
          v = look(id),
          sad = noise(i * 2.3 + 11) > (scene.pct ?? 1);
        g.globalAlpha = sad ? 0.42 : 1;
        g.fillStyle = groupOf(id)?.color || COATS[v % 8];
        g.fillRect(P.X[i] - a * 0.45, P.Y[i] - a * 0.62, a * 0.9, a * 0.6);
        g.fillStyle = i % 3 ? HAIR[(v >> 2) & 3] : SKIN[v & 3];
        g.fillRect(P.X[i] - a * 0.3, P.Y[i] - a * 1.05, a * 0.6, a * 0.5);
      }
    } else for (const i of list.slice().sort((p, q) => q - p)) drawSeated(G[i & 1], P.X[i], P.Y[i], a, Math.floor(P.rank[i] * P.n / P.N), 0);
    S0.done = fill;
  }
  put(S0.seats);
  for (let rank = fill; rank < arrived; rank++) {
    const i = P.order[rank], id = Math.floor(rank * P.n / P.N);
    const remaining = (1 - Math.max(0, t - scene.arrivals[id]) / duration) ** 2;
    const x = P.X[i] - (P.X[i] + P.w / 2) * remaining, y = (P.Y[i] - drop) * (1 - remaining);
    drawSeated(ctx, x, y, a, id, a * 0.15 * Math.abs(Math.sin(t / 92 + id * 1.9)));
  }
  const b = scene.party || scene.moving ? Math.max(1, a * 0.28) : 0;
  S0.who.forEach((m, q) => {
    const hop = b * Math.abs(Math.sin(t / (scene.party ? 150 : 110) + q * 1.57));
    if (!scene.wave || t < scene.wave || t > scene.wave + 850) return put(m, hop);
    // Lift strips of the cached crowd while leaving the stands in place.
    const w = P.w + S0.pad * 2, h = P.h + S0.pad * 2;
    for (let i = 0; i < 48; i++) {
      const x = i / 48, y = wave(t, x, a);
      ctx.drawImage(m, x * m.width, 0, m.width / 48, m.height, (x - 0.5) * w, -h + S0.pad - drop - hop - y, w / 48, h);
    }
  });
}
