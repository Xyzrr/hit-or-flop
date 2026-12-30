import { camera, ctx, disc, line, noise, rect, scene } from './canvas.js';
import { clamp, view } from '../dom.js';
import { drawStill, planSeats } from './seats.js';
import { drawSeated } from './people.js';
import { drawStreet } from './street.js';

// Five kinds of place, but every seat plan is made from the exact forecast. Up to about a thousand seats, each seat you see is one seat.
// Past that the stands show the crowd in proportion, and the front row stays exact: the first eight guests, and the last eight seats to fill.
const typeOf = n => (n < 32 ? 0 : n < 317 ? 1 : n < 3163 ? 2 : n < 31623 ? 3 : 4);

const VENUES = [
  { lo: 1, hi: 31, wall: '#f6c7b1', step: '#e9b09c', seat: '#c0566f', shell: '#ee7d92' },
  { lo: 32, hi: 316, wall: '#6b2350', step: '#571a42', seat: '#a5476a', shell: '#b4395a' },
  { lo: 317, hi: 3162, wall: '#8f1f3c', step: '#7a1832', seat: '#c74058', shell: '#f0b7a6' },
  { lo: 3163, hi: 31622, wall: '#3f1c5c', step: '#33154c', seat: '#6d4390', shell: '#5fb0bf' },
  { lo: 31623, hi: 100000, wall: '#2c5563', step: '#234753', seat: '#4a7f8d', shell: '#f3c9cf' },
];

export let venueBox = { x: 0, w: 0, h: 0, top: 0 };

export function drawVenue(t) {
  if (scene.seats == null || camera.vx > view.width * 1.6) return;
  const n = scene.seats,
    ty = typeOf(Math.max(1, n)),
    K = VENUES[ty],
    f = clamp(Math.log(Math.max(1, n) / K.lo) / Math.log(K.hi / K.lo), 0, 1),
    w = camera.vw * (ty ? 0.7 + 0.3 * f : 0.42 + 0.5 * f),
    h = camera.vh * (ty ? 0.74 + 0.26 * f : 0.62 + 0.3 * f),
    x = camera.vx - w / 2,
    over = Math.max(0, scene.count - n),
    lift = scene.burst ? h * 0.02 : 0,
    jig = scene.burst && (scene.moving || scene.party) ? Math.sin(t / 40) * 2.5 : 0,
    roof = h * [0.26, 0.13, 0.2, 0.2, 0.08][ty];
  const wt = clamp(h * 0.045, 4, 14),
    bulge = over > 0 && !scene.burst ? Math.min(8, over) * 0.5 : 0;
  venueBox = { x, w, h, top: camera.g - h - lift };
  ctx.save();
  ctx.translate(camera.vx, camera.g - camera.up);
  if (scene.flame) {
    const fl = h * 0.55 + 16 * Math.sin(t / 25),
      g = ctx.createLinearGradient(0, 0, 0, fl);
    g.addColorStop(0, '#fff');
    g.addColorStop(0.3, '#ffd968');
    g.addColorStop(0.75, '#ff7a4d');
    g.addColorStop(1, '#ff7a4d00');
    ctx.fillStyle = g;
    for (const k of [-0.3, 0, 0.3]) {
      ctx.beginPath();
      ctx.roundRect(w * k - w * 0.09, 2, w * 0.18, fl * (k ? 0.8 : 1), [0, 0, 40, 40]);
      ctx.fill();
    }
  }
  const wall = h - roof,
    iw = w - wt * 2,
    ih = wall * 0.86,
    L0 = -w / 2,
    trim = '#fff4ea';
  // the room
  if (ty < 4) rect(L0 + wt / 2, -wall - lift, w - wt, wall + lift, K.wall);
  drawDecor(ty, w, wall, h, wt, t, f);
  const sc = screenBox(ty, w, wall),
    seatH = (wall - sc.top - sc.h) * (ty === 4 ? 1.02 : ty === 3 ? 0.95 : 0.9),
    P = planSeats(n, iw * 0.95, seatH, ty === 0 ? 0.62 : 0.36),
    drop = ty === 0 ? h * 0.03 : h * 0.02;
  drawScreen(ty, w, wall);
  // the stands
  if (ty > 1)
    for (let r = P.rows - 1; r >= 0; r--) {
      const y = -r * P.py - drop,
        sw = ty === 4 ? w * (0.9 + (0.1 * (r + 1)) / P.rows) : iw;
      rect(-sw / 2, y - P.py * 0.14, sw, P.py + 1, r % 2 ? K.step : K.wall);
    }
  const got = Math.min(scene.count, n),
    fill = P.N === n ? got : Math.floor((got / n) * P.N),
    a = P.a,
    bob = scene.party ? a * 0.2 : 0;
  scene.size = (P.a * iw * 0.95) / P.w;
  if (P.still) drawStill(P, K, fill, iw * 0.95, seatH, drop, t);
  else
    for (let i = P.N - 1; i >= 0; i--) {
      const X = P.X[i],
        y = P.Y[i] - drop,
        k = P.rank[i],
        row = Math.floor(i / P.cols);
      if (k < fill) {
        const fresh = scene.moving && k > fill - 1 - Math.max(3, P.N * 0.03);
        drawSeated(ctx, X, y, a, i, fresh ? a * 0.22 * Math.abs(Math.sin(t / 60 + i)) : bob * Math.abs(Math.sin(t / 150 + i * 2.1)));
      }
      if (ty === 0 || a > 9) {
        rect(X - a * 0.36, y - a * 0.5, a * 0.72, a * 0.42, K.seat, a * 0.14);
        if (a > 20) {
          rect(X - a * 0.3, y - a * 0.1, a * 0.07, a * 0.12, '#5e1a40');
          rect(X + a * 0.23, y - a * 0.1, a * 0.07, a * 0.12, '#5e1a40');
        }
      } else rect(X - a * 0.3, y - a * 0.42, a * 0.6, a * 0.3, K.seat);
      if (ty < 2 && a > 9 && i % P.cols === 0) {
        const m = row === P.rows - 1 ? P.N - row * P.cols : P.cols,
          half = ((m - 1) / 2) * P.px + a * 0.56,
          th = a * 0.13;
        rect(-half, y - a * 0.3, half * 2, th, ty ? '#d99f5c' : '#fff4ea', 2);
        rect(-half + a * 0.12, y - a * 0.3 + th, a * 0.09, a * 0.3 - th, ty ? '#8a5a34' : '#e8c9b8');
        rect(half - a * 0.21, y - a * 0.3 + th, a * 0.09, a * 0.3 - th, ty ? '#8a5a34' : '#e8c9b8');
      }
    }
  if (scene.balloon && scene.count < n) {
    const bx = w * 0.41,
      by = -wall * 0.5 + Math.sin(t / 700) * 4,
      z = clamp(h * 0.05, 7, 18);
    line(
      [
        [bx, by + z],
        [bx - z * 0.3, by + z * 3],
        [bx + z * 0.2, by + z * 5],
      ],
      '#fff4ea',
      1.2,
    );
    disc(bx, by, z, '#d92b3a');
    disc(bx - z * 0.35, by - z * 0.35, z * 0.2, '#ffb5bd');
  }
  drawShell(ty, K, w, wall, h, roof, wt, lift, jig, bulge, t);
  ctx.restore();
  if (camera.ps > 18 || scene.count) drawStreet(t, over);
}

function drawDecor(ty, w, wall, h, wt, t, f) {
  const z = wall;
  if (ty === 0) {
    const u = clamp(z * 0.3, 14, 70);
    rect(-w * 0.36, -z * 0.9, u * 0.95, u * 0.8, '#fff4ea');
    rect(-w * 0.36 + 3, -z * 0.9 + 3, u * 0.95 - 6, u * 0.8 - 6, camera.n > 0.5 ? '#3d1a4c' : '#8fd3e0');
    rect(-w * 0.36 + u * 0.45, -z * 0.9, 3, u * 0.8, '#fff4ea');
    const fh = z * 0.62,
      fw = Math.min(fh * 0.44, w * 0.16);
    rect(w / 2 - wt - fw - 4, -fh, fw, fh, '#cfe3dc', 5);
    rect(w / 2 - wt - fw - 4, -fh * 0.64, fw, 2.5, '#9dbdb4');
    rect(w / 2 - wt - fw + 2, -fh * 0.86, 3, fh * 0.13, '#7fa39a');
    rect(w / 2 - wt - fw + 2, -fh * 0.56, 3, fh * 0.16, '#7fa39a');
  }
  if (ty === 1) {
    const bw = w * 0.8,
      by = -z * 0.94,
      sh = z * 0.1;
    for (let r = 0; r < 2; r++) {
      rect(-bw / 2, by + sh + r * sh * 1.25, bw, 2.5, '#d99f5c');
      for (let i = 0; i < bw / 8 - 1; i++) {
        const hh = sh * (0.55 + 0.4 * noise(i + r * 50));
        rect(
          -bw / 2 + 3 + i * 8,
          by + sh + r * sh * 1.25 - hh,
          4.4,
          hh,
          ['#8fe0ea', '#ffcf3f', '#d92b3a', '#7fc08f', '#f0b7a6'][Math.floor(noise(i * 3 + r) * 5)],
          1,
        );
      }
    }
  }
  if (ty === 2) {
    ctx.fillStyle = '#d92b3a';
    for (const m of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(m * w * 0.5, -z);
      ctx.lineTo(m * w * 0.2, -z);
      ctx.quadraticCurveTo(m * w * 0.26, -z * 0.8, m * w * 0.5, -z * 0.62);
      ctx.fill();
    }
    for (let i = 0; i < 9; i++) {
      ctx.fillStyle = i % 2 ? '#d92b3a' : '#b81f30';
      ctx.beginPath();
      ctx.arc((i - 4) * w * 0.108, -z, w * 0.056, 0, Math.PI);
      ctx.fill();
    }
  }
  if (ty === 3)
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * w * 0.24,
        s = Math.sin(t / 900 + i * 1.8) * w * 0.1;
      ctx.fillStyle = ['#ffd96830', '#ff8fa330', '#8fe0ea30', '#ffd96830'][i];
      ctx.beginPath();
      ctx.moveTo(x - 3, -z);
      ctx.lineTo(x + 3, -z);
      ctx.lineTo(x + s + w * 0.09, 0);
      ctx.lineTo(x + s - w * 0.09, 0);
      ctx.fill();
    }
}

function drawShell(ty, K, w, wall, h, roof, wt, lift, jig, bulge, t) {
  const X = w / 2,
    col1 = K.shell,
    top = -wall - lift + jig,
    trim = '#fff4ea',
    dh = clamp(h * 0.26, 20, camera.ps * 2.4),
    dw = dh * 0.55;
  if (ty < 4) {
    for (const m of [-1, 1]) {
      if (!scene.burst) {
        ctx.fillStyle = col1;
        ctx.beginPath();
        const o = X + bulge;
        ctx.moveTo(m * (X - wt), 0);
        ctx.lineTo(m * X, 0);
        ctx.quadraticCurveTo(m * (o + bulge), -wall / 2, m * X, -wall);
        ctx.lineTo(m * (X - wt), -wall);
        ctx.quadraticCurveTo(m * (o + bulge - wt), -wall / 2, m * (X - wt), 0);
        ctx.fill();
        if (m < 0) {
          rect(-X - 1, -dh, wt + 2, dh, '#ffd968');
        }
      } else {
        ctx.fillStyle = col1;
        ctx.beginPath();
        ctx.moveTo(m * (X - wt), -wall * 0.99 - lift);
        ctx.lineTo(m * X, -wall * 0.99 - lift);
        ctx.lineTo(m * X, -wall * 0.78);
        ctx.lineTo(m * (X - wt * 0.4), -wall * 0.72);
        ctx.lineTo(m * (X - wt), -wall * 0.8);
        ctx.fill();
        for (let i = 0; i < 9; i++) {
          const z = wt * (0.5 + noise(i * 5 + m) * 0.9);
          ctx.save();
          ctx.translate(m * (X + noise(i + m * 9) * w * 0.12 - w * 0.02), -z * 0.4);
          ctx.rotate(noise(i * 3) * 3);
          rect(-z / 2, -z / 3, z, z * 0.66, i % 3 ? col1 : trim);
          ctx.restore();
        }
      }
    }
    ctx.save();
    ctx.translate(0, top);
    if (lift) ctx.rotate(jig * 0.004 + 0.02 * Math.min(1, lift / 30));
    if (ty === 0) {
      ctx.fillStyle = '#b4395a';
      rect(X * 0.3, -roof * 1.22, w * 0.07, roof * 0.7, '#d9657e');
      ctx.beginPath();
      ctx.moveTo(-X - wt, 2);
      ctx.lineTo(-X * 0.55, -roof);
      ctx.lineTo(X * 0.55, -roof);
      ctx.lineTo(X + wt, 2);
      ctx.fill();
      rect(-X - wt, -2, w + wt * 2, Math.max(4, wt * 0.5), trim, 2);
    }
    if (ty === 1) {
      rect(-X - 3, -roof, w + 6, roof, '#d9657e');
      rect(-X - 6, -roof - 4, w + 12, 6, trim, 2);
      const m = Math.max(6, Math.round(w / 26));
      for (let i = 0; i < m; i++) {
        ctx.fillStyle = i % 2 ? trim : '#d92b3a';
        ctx.beginPath();
        ctx.roundRect(-X - 3 + (i * (w + 6)) / m, -2, (w + 6) / m, roof * 0.55, [0, 0, 6, 6]);
        ctx.fill();
      }
    }
    if (ty === 2) {
      ctx.fillStyle = '#f0b7a6';
      ctx.beginPath();
      ctx.moveTo(-X - wt, -roof * 0.32);
      ctx.lineTo(0, -roof * 1.02);
      ctx.lineTo(X + wt, -roof * 0.32);
      ctx.fill();
      ctx.fillStyle = '#d9657e';
      ctx.beginPath();
      ctx.moveTo(-X * 0.72, -roof * 0.36);
      ctx.lineTo(0, -roof * 0.84);
      ctx.lineTo(X * 0.72, -roof * 0.36);
      ctx.fill();
      rect(-X - wt, -roof * 0.36, w + wt * 2, roof * 0.38, trim, 2);
      const m = Math.round(w / 22);
      for (let i = 0; i <= m; i++)
        disc(-X + (i * w) / m, -roof * 0.16, Math.max(1.6, wt * 0.2), (i + Math.floor(t / 260)) % 2 ? '#ffcf3f' : '#d92b3a');
    }
    if (ty === 3) {
      ctx.fillStyle = '#5fb0bf';
      ctx.beginPath();
      ctx.moveTo(-X - wt, 2);
      ctx.quadraticCurveTo(-X * 0.5, -roof * 1.25, 0, -roof * 1.02);
      ctx.quadraticCurveTo(X * 0.5, -roof * 1.25, X + wt, 2);
      ctx.fill();
      for (const k of [-0.6, -0.2, 0.2, 0.6])
        line(
          [
            [X * k, 0],
            [X * k * 0.8, -roof * 0.86],
          ],
          '#8fd3e0',
          2.5,
        );
      rect(-X - wt, -2, w + wt * 2, Math.max(4, wt * 0.5), trim, 2);
    }
    if (ty) {
      const f = [0, 0.52, 0.3, 0.44][ty] * roof;
      ctx.font = `${f}px "Yeseva One",Georgia,serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = ty === 3 ? '#32102a' : '#fff4ea';
      ctx.fillText([0, 'Bar', 'Theater', 'Arena'][ty], 0, [0, -roof * 0.36, -roof * 0.46, -roof * 0.34][ty]);
    }
    ctx.restore();
    if (ty === 2 && !scene.burst)
      for (const m of [-1, 1]) {
        rect(m * X - (m > 0 ? wt * 1.5 : -wt * 0.1), -wall, wt * 1.4, wall, trim);
        if (m < 0) rect(-X + wt * 0.2, -dh, wt * 1.1, dh, '#5e1a40');
      }
  } else {
    for (const m of [-1, 1]) {
      const lx = m * X * 0.97;
      line(
        [
          [lx, 0],
          [lx, -h - lift],
        ],
        '#e6a3ae',
        Math.max(2, wt * 0.45),
      );
      rect(lx - h * 0.07, -h - lift - h * 0.05, h * 0.14, h * 0.085, trim, 2);
      for (let i = 0; i < 6; i++)
        disc(lx - h * 0.05 + (i % 3) * h * 0.05, -h - lift - h * 0.03 + (i > 2 ? h * 0.04 : 0), h * 0.014, '#ffcf3f');
      if (camera.n > 0.4) {
        ctx.fillStyle = '#fff4ea16';
        ctx.beginPath();
        ctx.moveTo(lx, -h);
        ctx.lineTo(-m * X * 0.5, 0);
        ctx.lineTo(-m * X * 0.05, 0);
        ctx.fill();
      }
      ctx.fillStyle = col1;
      ctx.beginPath();
      if (scene.burst) {
        ctx.moveTo(m * X * 1.01, -wall * 0.9);
        ctx.lineTo(m * X * 0.94, -wall * 0.9);
        ctx.lineTo(m * X * 0.95, -wall * 0.62);
        ctx.lineTo(m * X * 1.0, -wall * 0.7);
      } else {
        ctx.moveTo(m * X * 0.93, 0);
        ctx.lineTo(m * X * 0.98, 0);
        ctx.lineTo(m * X * 1.02, -wall * 0.93);
        ctx.lineTo(m * X * 0.97, -wall * 0.93);
      }
      ctx.fill();
    }
  }
  rect(-X - wt, -1, w + wt * 2, 3, trim);
}

// The game itself, on whatever screen the place has. Everyone faces it, and it lights up when the doors open.
const SCREEN_RATIO = 460 / 215;

function screenBox(ty, w, wall) {
  const top = wall * [0.09, 0.08, 0.13, 0.1, -0.06][ty],
    h = Math.min(wall * [0.46, 0.46, 0.48, 0.46, 0.5][ty], (w * 0.8) / SCREEN_RATIO);
  return { top, h, w: h * SCREEN_RATIO };
}

// A screenshot doesn't say which game it is, so the name goes along the bottom, on two lines if it's long.
function caption(name, x, y, w, h) {
  let f = h * 0.17,
    lines = [name];
  const font = () => (ctx.font = `${f}px "Yeseva One",Georgia,serif`),
    wide = () => Math.max(...lines.map(l => ctx.measureText(l).width));
  font();
  if (wide() > w * 0.9 && name.includes(' ')) {
    const at = [...name.matchAll(/ /g)].map(m => m.index).sort((a, b) => Math.abs(a - name.length / 2) - Math.abs(b - name.length / 2))[0];
    lines = [name.slice(0, at), name.slice(at + 1)];
    f *= 0.85;
    font();
  }
  if (wide() > w * 0.9) {
    f *= (w * 0.9) / wide();
    font();
  }
  const lh = f * 1.15,
    bh = lh * lines.length + f * 0.9,
    g = ctx.createLinearGradient(0, y + h - bh, 0, y + h);
  g.addColorStop(0, '#1b082600');
  g.addColorStop(0.35, '#1b0826cc');
  g.addColorStop(1, '#1b0826f2');
  ctx.fillStyle = g;
  ctx.fillRect(x, y + h - bh, w, bh);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#fff4ea';
  lines.forEach((l, i) => ctx.fillText(l, x + w / 2, y + h - f * 0.42 - lh * (lines.length - 1 - i)));
}

function drawScreen(ty, w, wall) {
  const { top, h, w: sw } = screenBox(ty, w, wall),
    x = -sw / 2,
    y = -wall + top,
    b = Math.max(2, h * 0.045),
    m = scene.art,
    lit = scene.lit || 0,
    ink = '#1b0826';
  if (lit && camera.n > 0.3) {
    const g = ctx.createRadialGradient(0, y + h / 2, h * 0.3, 0, y + h / 2, sw * 0.95);
    g.addColorStop(0, `rgba(255,244,234,${0.34 * lit})`);
    g.addColorStop(1, '#fff4ea00');
    ctx.fillStyle = g;
    ctx.fillRect(-w / 2, y - h * 0.4, w, h * 2.1);
  }
  if (ty === 4) for (const k of [-0.32, 0.32]) rect(sw * k - b, y + h, b * 2, wall * 0.2, '#8a5a78');
  if (ty === 3)
    for (const k of [-0.4, 0.4])
      line(
        [
          [sw * k, -wall],
          [sw * k, y],
        ],
        '#8fd3e0',
        Math.max(1.2, b * 0.5),
      );
  if (ty === 1) rect(-b * 1.5, -wall, b * 3, top, ink);
  rect(x - b, y - b, sw + b * 2, h + b * 2, ty === 2 ? '#ffcf3f' : ink, ty === 2 ? 1 : b * 1.4);
  if (scene.ambient) {
    rect(x, y, sw, h, '#32102a');
    ctx.font = `${h * 0.78}px "Yeseva One",Georgia,serif`;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#ffd968';
    ctx.fillText('?', 0, y + h * 0.78);
  } else if (m?.complete && m.naturalWidth) {
    const a = m.naturalWidth / m.naturalHeight,
      cw = a > SCREEN_RATIO ? m.naturalHeight * SCREEN_RATIO : m.naturalWidth,
      ch = a > SCREEN_RATIO ? m.naturalHeight : m.naturalWidth / SCREEN_RATIO;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(m, (m.naturalWidth - cw) / 2, (m.naturalHeight - ch) / 2, cw, ch, x, y, sw, h);
    if (m.title) caption(m.title, x, y, sw, h);
  } else {
    rect(x, y, sw, h, '#32102a');
    if (m?.title) caption(m.title, x, y, sw, h);
  }
  if (lit < 1) rect(x, y, sw, h, `rgba(27,8,38,${(camera.n > 0.5 ? 0.62 : 0.16) * (1 - lit)})`);
  if (ty === 0) {
    ctx.fillStyle = '#cfe3dc';
    ctx.beginPath();
    ctx.moveTo(x - b, y + h + b);
    ctx.lineTo(-x + b, y + h + b);
    ctx.lineTo(-x + b * 3.4, y + h + b * 3.2);
    ctx.lineTo(x - b * 3.4, y + h + b * 3.2);
    ctx.fill();
    rect(x - b * 5, y + h + b * 3.2, sw + b * 10, Math.max(2, b * 1.1), '#fff4ea');
  }
}
