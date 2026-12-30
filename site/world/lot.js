import { camera, ctx, disc, line, noise, rect, scene } from './canvas.js';
import { groupOf, peopleSprites } from './people.js';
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

function placard() {
  line([[17, 0], [20, -60]], '#885038', 4);
  line([[16, 0], [19, -60]], '#d4965a', 2);
  ctx.save();
  ctx.translate(10, -55);
  ctx.rotate(scene.burst ? 0.32 : -0.09);
  rect(-32, -15, 64, 34, '#8e523b', 1);
  rect(-32, -17, 64, 34, '#f4c782', 1);
  rect(-29, -19, 14, 5, '#fff1b9bb');
  rect(14, 14, 12, 5, '#fff1b9bb');
  ctx.lineCap = ctx.lineJoin = 'round';
  ctx.lineWidth = 2.2;
  for (const [row, word] of ['LAUNCH', 'PARTY'].entries()) {
    ctx.strokeStyle = row ? '#ac2638' : '#32102a';
    [...word].forEach((c, i) => {
      ctx.save();
      ctx.translate(-26 + i * 9.2, row * 14 - 12 + noise(i + row) * 1.3);
      ctx.rotate((noise(i + 7) - 0.5) * 0.18);
      ctx.stroke(strokes[c]);
      ctx.restore();
    });
  }
  line([[23, 2], [22, 8]], '#ac2638', 2.5);
  disc(22, 12, 1.5, '#ac2638');
  ctx.restore();
}

// The only seat in the lot. Match the sprite of the first person walking in.
function chair() {
  const steel = '#c0ccd0';
  for (const x of [-8, 6]) {
    line([[x, 0], [x + 5, -11], [x + 2, -23]], steel, 1.6);
    line([[x + 6, 0], [x - 1, -12]], '#8195a5', 1.6);
    disc(x + 2.5, -6, 1.1, '#4b4357');
  }
  rect(-8, -24, 19, 8, '#318797', 2);
  rect(-8, -24, 19, 2, '#8fe0ea', 1);
  rect(-10, -13, 22, 3, '#5fb0bf', 1);
  if (!scene.count) return;
  const person = peopleSprites(scene.size, false, groupOf(0)?.color)[Math.floor(noise(0.5) * 24)];
  ctx.drawImage(person, 0, 0, person.width, person.height * 0.83, -10, -35, 20, 25);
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
  placard();
  chair();
  ctx.restore();

  if (scene.walk || scene.count > 1) walkers(t, camera.vx, Math.max(0, scene.count - 1));
  return { x: camera.vx - 42 * unit, w: 84 * unit, h: 80 * unit, top: camera.g - 80 * unit };
}
