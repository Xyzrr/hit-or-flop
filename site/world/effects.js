import { $ } from '../dom.js';

export const Effects = (() => {
  // Confetti, fireworks and smoke, on one canvas over everything. Runs only while something is in the air.
  const fx = $('fx'),
    g = fx.getContext('2d');
  let bits = [],
    reward = null,
    raf = 0,
    last = 0,
    FW = 0,
    FHh = 0;
  function fxSize() {
    const d = Math.min(devicePixelRatio || 1, 2);
    FW = innerWidth;
    FHh = innerHeight;
    fx.width = FW * d;
    fx.height = FHh * d;
    g.setTransform(d, 0, 0, d, 0, 0);
  }
  function run(t) {
    const dt = Math.min(0.04, (t - last) / 1000 || 0.016);
    last = t;
    g.clearRect(0, 0, FW, FHh);
    bits = bits.filter(p => p.life > 0 && p.y < FHh + 40);
    for (const p of bits) {
      if (p.wait > 0) {
        p.wait -= dt;
        continue;
      }
      p.life -= dt;
      p.vy += p.g * dt;
      p.vx *= 1 - p.drag * dt;
      p.vy *= 1 - p.drag * dt;
      p.x += p.vx * dt + (p.sway ? Math.sin((p.a += dt * p.sway)) * 46 * dt : 0);
      p.y += p.vy * dt;
      p.r += p.vr * dt;
      g.save();
      g.translate(p.x, p.y);
      g.rotate(p.r);
      g.globalAlpha = Math.min(1, p.life * 2);
      const k = p.flip ? Math.cos(p.r * 2.3 + p.a) : 1;
      if (p.kind === 'spark') {
        g.fillStyle = p.c;
        g.beginPath();
        g.arc(0, 0, p.s, 0, 7);
        g.fill();
      } else {
        g.scale(1, Math.max(0.15, Math.abs(k)));
        g.fillStyle = p.c;
        g.fillRect(-4, -6, 8, 12);
      }
      g.restore();
    }
    if (reward) drawPayout(t);
    if (bits.length || reward) raf = requestAnimationFrame(run);
    else {
      raf = 0;
      g.clearRect(0, 0, FW, FHh);
    }
  }
  const kick = () => {
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(run);
    }
  };
  const Q = Math.random;
  function confetti(n, x, y, wide) {
    for (let i = 0; i < n; i++)
      bits.push({
        kind: 'paper',
        c: ['#ffd968', '#ff8fa3', '#fff1e6', '#8fe0ea'][i % 4],
        x: x + (Q() - 0.5) * wide,
        y: y - Q() * 40,
        vx: (Q() - 0.5) * 60,
        vy: Q() * 30,
        g: n === 1 ? 70 : 150,
        drag: 1.1,
        r: (Q() - 0.5) * 1.2,
        vr: (Q() - 0.5) * 3,
        sway: 2 + Q() * 2,
        a: Q() * 6,
        flip: 1,
        life: 7,
        wait: n > 20 ? Q() * 2.2 : Q() * 0.5,
      });
    kick();
  }
  // Side cannons send a quick ribbon of paper across the stage as the title lands.
  function cannons(n) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < n; i++) {
        bits.push({
          kind: 'paper', c: ['#ffd968', '#ff8fa3', '#fff1e6', '#8fe0ea'][i % 4],
          x: side < 0 ? 0 : FW, y: FHh * .79,
          vx: -side * FW * (.12 + Q() * .52), vy: -FHh * (.8 + Q() * 1.15),
          g: FHh * 1.85, drag: .92, r: Q() * 6, vr: 2 + Q() * 8,
          sway: 3, a: Q() * 6, flip: 1, life: 2, wait: Q() * .15,
        });
      }
    }
    kick();
  }
  function fireworks(x, y) {
    const c = ['#ffd968', '#ff8fa3', '#fff1e6', '#ff5d5d'];
    for (let b = 0; b < 6; b++) {
      const bx = x + (Q() - 0.5) * Math.min(FW * 0.8, 620),
        by = y + Q() * 170,
        w = 0.4 + b * 0.38,
        col = c[b % 4];
      for (let i = 0; i < 34; i++) {
        const a = (i / 34) * 6.283,
          v = 150 + Q() * 130;
        bits.push({
          kind: 'spark',
          c: col,
          s: 2.6,
          x: bx,
          y: by,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          g: 90,
          drag: 1.7,
          r: 0,
          vr: 0,
          a: 0,
          life: 1.25,
          wait: w,
        });
      }
    }
    for (let i = 0; i < 90; i++)
      bits.push({
        kind: 'paper',
        c: c[i % 4],
        x: Q() * FW,
        y: -20 - Q() * 60,
        vx: 0,
        vy: 40,
        g: 90,
        drag: 0.9,
        r: Q() * 6,
        vr: (Q() - 0.5) * 6,
        sway: 2 + Q() * 3,
        a: Q() * 6,
        flip: 1,
        life: 6,
        wait: 0.3 + Q() * 2.4,
      });
    kick();
  }
  function smoke(x, y, n, side = 0) {
    for (let i = 0; i < n; i++)
      bits.push({
        kind: 'spark',
        c: ['#fff1e6', '#f3c9cf', '#ffd968'][i % 3],
        s: side ? 3 + Q() * 9 : 7 + Q() * 16,
        x: x + (Q() - 0.5) * (side ? 12 : 90),
        y: side ? y + (Q() - 0.5) * 28 : y,
        vx: side ? side * (60 + Q() * 170) : (Q() - 0.5) * 420,
        vy: -Q() * 70,
        g: -30,
        drag: 2,
        r: 0,
        vr: 0,
        a: 0,
        life: side ? 0.35 + Q() * 0.38 : 0.7 + Q() * 0.9,
        wait: 0,
      });
    kick();
  }
  // Echo the slider handle. The first token arrives as the tally starts, the last on the ding.
  function payout(from, to, points, duration) {
    reward = { from, to, duration, start: performance.now(), n: points === 100 ? 12 : 7 };
    kick();
  }
  function drawPayout(t) {
    const { from, to, duration, start, n } = reward;
    const elapsed = t - start;
    if (elapsed >= duration + 280) {
      reward = null;
      return;
    }
    for (let i = 0; i < n; i++) {
      const p = (elapsed - duration * i / (n - 1)) / 280;
      if (p <= 0 || p >= 1) continue;
      const arc = 4 * p * (1 - p),
        x = (from.left + from.width / 2) * (1 - p) + (to.left + to.width / 2) * p,
        y = (from.top + from.height / 2) * (1 - p) + (to.top + to.height / 2) * p;
      g.save();
      g.translate(x + arc * (i % 3 - 1) * 17, y - arc * Math.min(115, from.top * 0.22));
      g.scale(0.45 + arc * 0.55, 0.45 + arc * 0.55);
      g.beginPath();
      g.arc(0, 0, 8, 0, Math.PI * 2);
      g.fillStyle = '#ffd968';
      g.fill();
      g.strokeStyle = '#421736';
      g.lineWidth = 2;
      g.stroke();
      g.beginPath();
      g.arc(0, 0, 5, 3.5, 4.9);
      g.strokeStyle = '#fff4ea';
      g.stroke();
      g.restore();
    }
  }
  const clear = () => {
    reward = null;
    bits = [];
  };
  return { payout, confetti, cannons, fireworks, smoke, clear, size: fxSize };
})();
