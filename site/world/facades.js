import { camera, ctx, disc, line, rect, scene, tint } from './canvas.js';

const cream = '#fff4ea', ink = '#32102a', gold = '#ffd968';

function polygon(color, points) {
  ctx.fillStyle = color;
  ctx.beginPath();
  for (const [x, y] of points) ctx.lineTo(x, y);
  ctx.closePath();
  ctx.fill();
}

// Local origin is the middle of the eaves. Keep the peak clear of the forecast.
export function house(w, roof, trim) {
  const x = w / 2 + trim, r = Math.min(roof * 0.19, w * 0.08);
  rect(w * 0.26, -roof * 0.91, w * 0.085, roof * 0.72, '#a63c51');
  rect(w * 0.248, -roof * 0.92, w * 0.11, roof * 0.13, '#77283f', 2);
  polygon('#b53852', [[-x, 0], [0, -roof], [x, 0]]);
  line([[-x, 0], [0, -roof], [x, 0]], '#78243f', trim * 0.7);
  rect(-x, -2, x * 2, trim * 0.55, cream, 2);
  const y = -roof * 0.42;
  disc(0, y, r * 1.22, cream);
  disc(0, y, r, tint('#87ced6', '#ffc05b'));
  line([[-r, y], [r, y]], cream, r * 0.23);
  line([[0, y - r], [0, y + r]], cream, r * 0.23);
}

export function bar(w, roof) {
  const x = w / 2, stripes = 13, pitch = (w + 12) / stripes;
  rect(-x, -roof, w, roof, '#812644');
  for (let i = 0; i < stripes; i++) {
    const a = -x + w * i / stripes, b = -x - 6 + i * pitch;
    polygon(i % 2 ? cream : '#df3547', [[a, -roof], [a + w / stripes + 0.4, -roof], [b + pitch + 0.4, 0], [b, 0]]);
    rect(b, -1, pitch + 0.4, roof * 0.46, i % 2 ? '#ffd4b9' : '#b62442', [0, 0, 6, 6]);
  }
  rect(-x - 2, -roof - 1, w + 4, 3, '#6c2641', 1);

  // Projecting enamel sign with a neon mug. Draw in a fixed coordinate system.
  const radius = Math.min(w * 0.102, roof * 1.36);
  ctx.save();
  ctx.translate(-x + radius * 0.16, roof * 0.74);
  ctx.scale(radius / 24, radius / 24);
  disc(0, 0, 25, ink);
  disc(0, 0, 22, '#fa7796');
  disc(0, 0, 20, '#461735');
  ctx.shadowBlur = camera.n * 8;
  ctx.shadowColor = '#ffb342';
  line([[7, -3], [13, -3], [13, 6], [7, 7]], gold, 3);
  rect(-11, -7, 19, 20, '#ffb536', 3);
  for (const k of [-5, 1]) rect(k, -2, 2, 11, cream, 1);
  for (const [a, b, r] of [[-8, -8, 5], [-2, -11, 5], [4, -8, 5]]) disc(a, b, r, cream);
  rect(-11, -8, 4, 9, cream, 2);
  ctx.restore();
}

function star(x, y, r) {
  const points = [];
  for (let i = 0; i < 10; i++) {
    const a = i * Math.PI / 5, d = i % 2 ? r * 0.45 : r;
    points.push([x + d * Math.sin(a), y - d * Math.cos(a)]);
  }
  polygon(gold, points);
}

export function theater(w, roof, trim, t) {
  const x = w / 2 + trim;
  // Stepped cinema crown and a row of chasing bulbs.
  for (const [span, rise] of [[0.93, 0.52], [0.68, 0.68], [0.39, 0.84], [0.22, 1]]) {
    const y = -roof * rise;
    rect(-span * x, y, span * x * 2, -y, '#981e40', 3);
    rect(-span * x, y, span * x * 2, roof * 0.055, gold, 2);
  }
  for (let i = -1; i <= 1; i++) star(i * w * 0.145, -roof * 0.61, roof * (i ? 0.13 : 0.25));
  rect(-x, -roof * 0.34, 2 * x, roof * 0.37, gold, 3);
  rect(-x + 3, -roof * 0.29, 2 * x - 6, roof * 0.26, ink, 2);
  const n = 19;
  for (let i = 0; i < n; i++) {
    const lit = (i + Math.floor(t / 220)) % 3;
    disc((i - 9) * x / 10, -roof * 0.16, Math.min(roof * 0.087, w * 0.016), scene.dim > (9.5 - Math.abs(i - 9)) / 10 ? '#654156' : lit ? cream : '#ff962d');
  }
}

export function arena(w, roof, trim) {
  const x = w / 2 + trim;
  ctx.fillStyle = '#256381';
  ctx.beginPath();
  ctx.ellipse(0, 0, x, roof, 0, Math.PI, Math.PI * 2);
  ctx.fill();
  const point = (i, inset) => {
    const a = Math.PI * i / 16;
    return [-Math.cos(a) * x * inset, -Math.sin(a) * roof * inset];
  };
  for (let i = 0; i < 16; i++) {
    line([point(i, 1), point(i + 1, 1)], '#a0e3e6', trim * 0.4);
    line([point(i, 0.53), point(i + 1, 0.53)], '#69c0d3', trim * 0.29);
    line([point(i, i % 2 ? 1 : 0.53), point(i + 1, i % 2 ? 0.53 : 1)], '#69c0d3', trim * 0.24);
  }
  rect(-x, -trim * 0.36, x * 2, trim * 0.62, cream, 2);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * w * 0.42, -roof * 0.78);
    ctx.rotate(side * 0.25);
    line([[0, 0], [0, roof * 0.5]], ink, trim * 0.55);
    const u = Math.min(w * 0.043, roof * 0.22);
    rect(-1.85 * u, -u, 3.7 * u, 2 * u, ink, 3);
    for (let i = 0; i < 6; i++) disc((i % 3 - 1) * u, (i < 3 ? -0.4 : 0.4) * u, u * 0.31, scene.dim > 0.5 ? '#654156' : cream);
    ctx.restore();
  }
}

export function festivalTower(x, h, t) {
  const u = Math.min(h * 0.125, Math.abs(x) * 0.19, 36);
  ctx.save();
  ctx.translate(x, -h);
  const brace = u * 0.13;
  for (const side of [-1, 1]) rect(side * u * 0.38 - brace / 2, 0, brace, h, '#f3c9cf');
  for (let i = 0; i < 10; i++) {
    const a = (i % 2 ? -1 : 1) * u * 0.38;
    line([[a, i * h / 10], [-a, (i + 1) * h / 10]], '#bf7495', brace * 0.78);
  }
  rect(-u, 0, 2 * u, u * 1.3, ink, 3);
  for (let i = 0; i < 6; i++) {
    const on = (Math.floor(t / 450) + i) % 3;
    disc((i % 3 - 1) * u * 0.6, i < 3 ? u * 0.4 : u * 0.92, u * 0.21, scene.dim >= 0.5 ? '#654156' : on ? gold : '#8fe0ea');
  }
  for (let i = 0; i < 3; i++) {
    const y = h * 0.25 + i * u * 1.12;
    rect(-u * 0.58, y, u * 1.16, u * 1.08, '#170d28', 2);
    disc(0, y + u * 0.54, u * 0.43, '#755479');
    disc(0, y + u * 0.54, u * 0.33, ink);
    disc(0, y + u * 0.54, u * 0.14, '#bb95b5');
  }
  ctx.restore();
}
