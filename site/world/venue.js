import { camera, ctx, disc, line, noise, rect, scene, tint } from './canvas.js';
import { calm, clamp, view } from '../dom.js';
import { drawStill, planSeats, wave } from './seats.js';
import { drawSeated } from './people.js';
import { arena, bar, festivalTower, house, theater } from './facades.js';
import { drawLot } from './lot.js';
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
  if (scene.seats === 0) {
    venueBox = drawLot(t);
    return;
  }
  const n = scene.seats,
    ty = typeOf(Math.max(1, n)),
    K = VENUES[ty],
    f = clamp(Math.log(Math.max(1, n) / K.lo) / Math.log(K.hi / K.lo), 0, 1),
    w = camera.vw * (ty ? 0.7 + 0.3 * f : 0.42 + 0.5 * f),
    h = camera.vh * (ty ? 0.74 + 0.26 * f : 0.62 + 0.3 * f),
    scale = camera.venueScale,
    over = Math.max(0, scene.count - n),
    age = scene.burstAt == null ? 2000 : Math.max(0, t - scene.burstAt),
    kick = Math.sin(age / 56) * Math.exp(-age / 190),
    lift = scene.burst ? h * (0.02 + 0.075 * kick) : 0,
    jig = scene.burst ? 6 * kick : 0,
    roof = h * [0.26, 0.13, 0.2, 0.2, 0.08][ty];
  const wt = clamp(h * 0.045, 4, 14),
    bulge = over > 0 && !scene.burst ? clamp(over / Math.max(7, n * 0.5), 0, 1) * wt : 0;
  venueBox = { x: camera.vx - w * scale / 2, w: w * scale, h: h * scale, top: camera.g - (h + lift) * scale };
  ctx.save();
  ctx.translate(camera.vx, camera.g - camera.up);
  ctx.scale(scale, scale);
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
    L0 = -w / 2;
  // the room
  if (ty < 4) rect(L0 + wt / 2, -wall - lift, w - wt, wall + lift, K.wall);
  const sc = screenBox(ty, w, wall);
  drawDecor(ty, w, wall, wt, t, sc.w);
  const seatH = (wall - sc.top - sc.h) * (ty === 4 ? 1.02 : ty === 3 ? 0.95 : 0.9),
    P = planSeats(n, iw * 0.95, seatH, ty === 0 ? 0.62 : 0.36),
    drop = ty === 0 ? h * 0.03 : h * 0.02;
  drawScreen(ty, w, wall, sc, t);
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
  scene.size = a;
  if (P.still) drawStill(P, K, fill, drop, t);
  else
    for (let i = P.N - 1; i >= 0; i--) {
      const X = P.X[i],
        y = P.Y[i] - drop,
        k = P.rank[i],
        row = Math.floor(i / P.cols);
      if (k < fill) {
        const fresh = scene.moving && k > fill - 1 - Math.max(3, P.N * 0.03);
        const hop = fresh ? a * 0.22 * Math.abs(Math.sin(t / 60 + i)) : bob * Math.abs(Math.sin(t / 150 + i * 2.1));
        const id = Math.floor(k * n / P.N);
        const age = t - (scene.arrivals?.[id] ?? -Infinity);
        const progress = scene.last === 2 ? 1 : clamp(age / (200 + (X + w / 2) * 0.55), 0, 1);
        const remaining = (1 - progress) ** 2;
        drawSeated(ctx, X - (X + w / 2) * remaining, y * (1 - remaining) - a * 0.12 * remaining,
          a, id, hop + wave(t, X / P.w + 0.5, a));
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
  // The outer sections go dark first. Keep a pool of light over the
  // audience, with enough contrast to see the unused rows on either side.
  if (scene.dim) {
    const reach = scene.dim / 2;
    const shade = ctx.createLinearGradient(-iw / 2, 0, iw / 2, 0);
    const dark = 'rgba(16, 11, 40, ' + 0.68 * Math.min(1, scene.dim * 3) + ')';
    shade.addColorStop(0, dark);
    shade.addColorStop(reach * 0.78, dark);
    shade.addColorStop(reach, '#100b2800');
    shade.addColorStop(1 - reach, '#100b2800');
    shade.addColorStop(1 - reach * 0.78, dark);
    shade.addColorStop(1, dark);
    const height = ty === 4 ? seatH : wall;
    ctx.save();
    ctx.beginPath();
    ctx.rect(-iw / 2, -height, iw, height);
    if (ty !== 4) ctx.rect(-sc.w / 2, -wall + sc.top, sc.w, sc.h);
    ctx.clip('evenodd');
    rect(-iw / 2, -height, iw, height, shade);
    ctx.restore();
  }
  if (scene.lastSeat && t < scene.wave + 350 && P.N) {
    const i = P.order[P.N - 1], x = P.X[i], y = P.Y[i] - drop - a * 0.4;
    const k = t - scene.wave, r = Math.max(5, a * 0.6);
    ctx.save();
    ctx.globalAlpha = k < 0 ? 1 : 1 - k / 350;
    ctx.strokeStyle = '#ffd968';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.arc(x, y, r + (k < 0 ? 18 * (k / 320) ** 2 : 30 * k / 350), 0, 2 * Math.PI);
    ctx.stroke();
    ctx.restore();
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
  // Footlights come on in range. Only a confirmed win lights the jambs.
  if (scene.marquee && !scene.burst) {
    const bulbs = Math.max(6, Math.round(w / 16));
    ctx.save();
    ctx.shadowColor = '#ffb535';
    ctx.shadowBlur = 7;
    for (let j = 0; j <= bulbs; j++)
      disc((j / bulbs - 0.5) * w, 0, 2.4, j % 2 ? '#fff4ea' : '#ffd968');
    if (scene.marquee === 2) {
      const progress = clamp((t - scene.wave) / 390, 0, 1);
      for (const side of [-1, 1])
        for (let j = 1; j <= Math.floor(wall * progress / 15); j++) {
          const x = ty === 4 ? w * (0.48 + 0.02 * j * 15 / wall) : (w - wt) / 2;
          disc(side * x, -15 * j, 2.4, j % 2 ? '#ffd968' : '#fff4ea');
        }
    }
    ctx.restore();
  }
  ctx.restore();
  if (camera.ps > 18 || scene.count) drawStreet(t, over);
}

function drawDecor(ty, w, z, wt, t, screenWidth) {
  const space = (w - screenWidth) / 2 - wt;
  if (space < 4 && ty < 3) return;
  if (ty === 0) {
    const u = Math.min(space * 0.72, z * 0.28);
    const x = -w / 2 + wt + space * 0.45, y = -z * 0.71;
    rect(x - u / 2, y - u / 2, u, u, '#fff4ea');
    rect(x - u * 0.42, y - u * 0.42, u * 0.84, u * 0.84, tint('#8fd3e0', '#3d1a4c'));
    rect(x - u * 0.04, y - u / 2, u * 0.08, u, '#fff4ea');
    rect(x - u / 2, y - u * 0.04, u, u * 0.08, '#fff4ea');
    rect(x - u * 0.59, y + u / 2, u * 1.18, u * 0.09, '#b4395a');
    // A standing lamp next to the TV.
    rect(-x - u * 0.05, y, u * 0.1, -y, '#8a4951');
    rect(-x - u * 0.48, y - u * 0.3, u * 0.96, u * 0.68, '#ffd968', [u * 0.21, u * 0.21, 0, 0]);
  }
  if (ty === 1) {
    const shelf = space * 0.86, pitch = shelf / Math.max(1, Math.round(shelf / (z * 0.055)));
    for (const side of [-1, 1]) {
      const x = side < 0 ? -w / 2 + wt : w / 2 - wt - shelf;
      for (let r = 0; r < 2; r++) {
        const y = -z * (0.68 - r * 0.16);
        rect(x, y, shelf, z * 0.018, '#d99f5c');
        for (let i = 0; i < Math.round(shelf / pitch); i++) {
          const cx = x + (i + 0.5) * pitch;
          const h = z * (0.08 + 0.05 * noise(i + r * 5));
          const color = ['#8fe0ea', '#ffcf3f', '#ee7d92', '#7fc08f'][(i + r) % 4];
          rect(cx - pitch * 0.13, y - h, pitch * 0.26, h * 0.4, color);
          rect(cx - pitch * 0.3, y - h * 0.7, pitch * 0.6, h * 0.7, color, 1);
        }
      }
    }
  }
  if (ty === 2) {
    for (const side of [-1, 1]) {
      ctx.save();
      ctx.translate(side * (w / 2 - wt), -z);
      ctx.scale(-side, 1);
      for (const [width, color] of [[0.96, '#a60d31'], [0.76, '#e92c40'], [0.45, '#c21732']]) {
        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(space * width, 0);
        ctx.quadraticCurveTo(space * width, z * 0.32, space * width * 0.34, z * 0.42);
        ctx.lineTo(space * width * 0.88, z * 0.63);
        ctx.lineTo(0, z * 0.63);
        ctx.fill();
      }
      rect(0, z * 0.4, space * 0.46, z * 0.034, '#ffd968', 2);
      ctx.restore();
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
      if (scene.dim > (i === 0 || i === 3 ? 0.2 : 0.55)) continue;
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
    dh = clamp(h * 0.26, 20, camera.ps * 2.4);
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
          const age = scene.burstAt == null ? 1000 : t - scene.burstAt;
          const flight = clamp(age / (420 + 300 * noise(i + m * 9)), 0, 1);
          const distance = wt + noise(i + m * 8) * w * 0.21;
          const y = -wall * (0.12 + i * 0.072) * (1 - flight) - wall * flight * (1 - flight) * 0.8;
          ctx.translate(m * (X + distance * flight), y - z * 0.4);
          ctx.rotate(m * (noise(i * 3) * 3 + flight * 5));
          rect(-z / 2, -z / 3, z, z * 0.66, i % 3 ? col1 : trim);
          ctx.restore();
        }
      }
    }
    ctx.save();
    ctx.translate(0, top);
    if (lift) ctx.rotate(jig * 0.004 + 0.02 * Math.min(1, lift / 30));
    if (ty === 0) house(w, roof, wt);
    if (ty === 1) bar(w, roof);
    if (ty === 2) theater(w, roof, wt, t);
    if (ty === 3) arena(w, roof, wt);
    ctx.restore();
    if (ty === 2 && !scene.burst)
      for (const m of [-1, 1]) {
        rect(m * X - (m > 0 ? wt * 1.5 : -wt * 0.1), -wall, wt * 1.4, wall, trim);
        if (m < 0) rect(-X + wt * 0.2, -dh, wt * 1.1, dh, '#5e1a40');
      }
  } else {
    for (const m of [-1, 1]) {
      const lx = m * X * 1.04;
      festivalTower(lx, h + lift, t);
      if (camera.n > 0 && scene.dim < 0.5) {
        ctx.save();
        ctx.globalAlpha = camera.n;
        ctx.fillStyle = '#fff4ea16';
        ctx.beginPath();
        ctx.moveTo(lx, -h);
        ctx.lineTo(-m * X * 0.5, 0);
        ctx.lineTo(-m * X * 0.05, 0);
        ctx.fill();
        ctx.restore();
      }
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

function drawArt(m, name, x, y, sw, h) {
  if (m?.complete && m.naturalWidth) {
    const a = m.naturalWidth / m.naturalHeight,
      cw = a > SCREEN_RATIO ? m.naturalHeight * SCREEN_RATIO : m.naturalWidth,
      ch = a > SCREEN_RATIO ? m.naturalHeight : m.naturalWidth / SCREEN_RATIO;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(m, (m.naturalWidth - cw) / 2, (m.naturalHeight - ch) / 2, cw, ch, x, y, sw, h);
    if (m.title) caption(m.title, x, y, sw, h);
  } else {
    rect(x, y, sw, h, '#32102a');
    if (name) {
      ctx.font = `${h * 0.2}px "Yeseva One",Georgia,serif`;
      ctx.textAlign = 'center';
      ctx.fillStyle = '#ffd968';
      ctx.fillText(name, 0, y + h * 0.57, sw * 0.9);
    }
  }
}

function drawScreen(ty, w, wall, screen, t) {
  const { top, h, w: sw } = screen,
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
  if (scene.preview?.length) {
    // Use the existing party animation clock. No timers survive the start of a round.
    const slides = scene.preview,
      elapsed = calm ? 0 : Math.max(0, t - scene.previewStart),
      index = Math.floor(elapsed / 3600) % slides.length,
      current = slides[index],
      fade = (elapsed % 3600 - 3100) / 500;
    drawArt(current.image, current.name, x, y, sw, h);
    if (fade > 0) {
      const next = slides[(index + 1) % slides.length];
      ctx.save();
      ctx.globalAlpha *= fade * fade * (3 - 2 * fade);
      drawArt(next.image, next.name, x, y, sw, h);
      ctx.restore();
    }
  } else if (!lit) {
    rect(x, y, sw, h, '#2a1a32');
    disc(x + sw - b * 1.5, y + h - b, b * 0.38, '#ee7d92');
  } else drawArt(m, m?.title, x, y, sw, h);
  if (lit > 0 && lit < 1) rect(x, y, sw, h, `rgba(42,26,50,${1 - lit})`);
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
