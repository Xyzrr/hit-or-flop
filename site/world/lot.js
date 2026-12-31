import { drawArt, SCREEN_RATIO } from './art.js';
import { camera, ctx, disc, line, noise, rect, scene } from './canvas.js';
import { groupOf, look, peopleSprites } from './people.js';
import { walkers } from './street.js';

// Marker strokes on a scrap of cardboard. Slightly crooked even before the crowd arrives.
const letters = {
  L: 'M0 0 L0 10 6 10',
  A: 'M0 10 L3 0 6 10 M1 7 L5 7',
  U: 'M0 0 L0 7 Q0 13 6 9 L6 0',
  N: 'M0 10 L0 0 6 10 6 0',
  C: 'M6 1 Q0 -3 0 5 Q0 12 6 9',
  H: 'M0 0 L0 10 M0 5 L6 5 M6 0 L6 10',
  P: 'M0 10 L0 0 C8 -2 8 6 0 5',
  R: 'M0 10 L0 0 C8 -2 8 6 0 5 L6 10',
  T: 'M0 0 L6 0 M3 0 L3 10',
  Y: 'M0 0 L3 5 6 0 M3 5 L3 10',
};
const strokes = Object.fromEntries(Object.entries(letters).map(([c, path]) => [c, new Path2D(path)]));

function placard(scale) {
  // Keep the chairs at street scale. On short screens shrink only the poster above it.
  const w = 150, h = w / SCREEN_RATIO;
  for (const side of [-1, 1]) {
    const x = side * 50 * scale;
    line([[x + side * 3, 0], [x, -36 - 60 * scale]], '#74402e', 6);
    line([[x + side * 3 - 1, 0], [x - 1, -36 - 60 * scale]], '#c98551', 3);
  }
  ctx.save();
  ctx.translate(0, -36);
  ctx.scale(scale, scale);
  ctx.rotate(scene.burst ? 0.065 : -0.042);
  rect(-80, -94, 160, 83, '#74392b', 2);
  rect(-80, -94, 160, 80, '#e9ad6b', 2);
  const lit = scene.lit || 0;
  if (lit) drawArt(scene.art, scene.art?.alt, -w / 2, -89, w, h);
  if (lit < 1) rect(-w / 2, -89, w, h, `rgba(42,26,50,${1 - lit})`);
  if (!lit) disc(w / 2 - 5, -89 + h - 3, 1.2, '#ee7d92');
  for (const x of [-77.5, 77.5]) {
    for (const y of [-91, -17]) disc(x, y, 1.15, '#764634');
  }

  ctx.rotate(0.072);
  rect(-65, -19, 130, 23, '#8e523b', 1);
  rect(-65, -19, 130, 21, '#ffdb93', 1);
  for (const side of [-1, 1]) {
    ctx.save();
    ctx.translate(side * 59, -18);
    ctx.rotate(side * 0.42);
    rect(-9, -3, 18, 6, '#fff1b9ce');
    ctx.restore();
  }
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 2.2;
  for (const [i, c] of [...'LAUNCHPARTY'].entries()) {
    ctx.save();
    ctx.strokeStyle = i < 6 ? '#32102a' : '#ac2638';
    ctx.translate(-55 + i * 9.5 + (i >= 6 ? 6 : 0), -14 + noise(i) * 1.3);
    ctx.rotate((noise(i + 7) - 0.5) * 0.14);
    ctx.stroke(strokes[c]);
    ctx.restore();
  }
  line([[55, -14], [54, -8]], '#ac2638', 2.5);
  disc(54, -4, 1.5, '#ac2638');
  ctx.restore();
}

// Keep the same face and shirt as the walker who reached this chair.
function chair(id, t) {
  const steel = '#c0ccd0';
  for (const x of [-8, 6]) {
    line([[x, 0], [x + 5, -11], [x + 2, -23]], steel, 1.6);
    line([[x + 6, 0], [x - 1, -12]], '#8195a5', 1.6);
    disc(x + 2.5, -6, 1.1, '#4b4357');
  }
  rect(-8, -24, 19, 8, '#318797', 2);
  rect(-8, -24, 19, 2, '#8fe0ea', 1);
  rect(-10, -13, 22, 3, '#5fb0bf', 1);
  // The counter pauses just before an exact sellout. Keep the last guest
  // standing by their chair for that beat instead of making them disappear.
  const waiting = id === scene.count && scene.lastSeat && t < scene.wave;
  if (id >= scene.count && !waiting) return;
  const person = peopleSprites(scene.size, false, groupOf(id)?.color)[look(id)];
  if (waiting) {
    ctx.drawImage(person, -10, -25, 20, 30);
    return;
  }
  ctx.drawImage(person, 0, 0, person.width, person.height * 0.83, -10, -31, 20, 25);
  for (const x of [-4, 3]) line([[x, -11], [x - 1, -4], [x - 3, -4]], '#32102a', 3);
}

export function drawLot(t) {
  const size = camera.ps * 1.5, unit = size * camera.venueScale / 20;
  scene.size = size;
  ctx.save();
  ctx.translate(camera.vx, camera.g);
  ctx.scale(unit, unit);
  for (const x of [-39, -30, 33, 48]) {
    line([[x - 3, -4], [x, 0], [x + 2, -6]], '#a36a58', 1.7);
  }
  const scale = Math.max(0.4, Math.min(1, camera.vw * camera.venueScale / (166 * unit),
    (camera.vh * camera.venueScale / unit - 36) / 101));
  placard(scale);
  // Fill from right to left so later guests never walk through someone seated.
  const chairs = [];
  for (let id = 0; id < scene.seats; id++) {
    const x = (scene.seats - 1 - 2 * id) * 13;
    chairs.push(x * unit);
    ctx.save();
    ctx.translate(x, 0);
    chair(id, t);
    ctx.restore();
  }
  ctx.restore();

  const over = Math.max(0, scene.count - chairs.length);
  if (scene.walk || over) walkers(t, camera.vx, over, chairs);
  const w = 166 * scale * unit, h = (36 + 101 * scale) * unit;
  return { x: camera.vx - w / 2, w, h, top: camera.g - h };
}
