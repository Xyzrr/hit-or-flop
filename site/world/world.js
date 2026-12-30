import { camera, canvas, ctx, disc, mix, noise, rect, scene, tint } from './canvas.js';
import { view } from '../dom.js';
import { Crowd } from './crowd.js';
import { drawVenue, venueBox } from './venue.js';
import { sheets } from './people.js';
import { Effects } from './effects.js';

// Draws the world: the party you book for each launch, and everyone who turns up.
// A seat for each review you forecast, a guest for each one the game got.

// The camera's move in progress, if any.
let moveFrom = null;

let moveTo = null;
let moveStart = 0;
let moveTime = 0;
let raf = 0;
let live = false;

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, camera.g);
  sky.addColorStop(0, tint('#fac8c1', '#210e31'));
  sky.addColorStop(1, tint('#ffe2c9', '#57234f'));
  rect(-8, -8, view.width + 16, view.height + 16, sky);
  const m = Math.min(view.width, 900) * 0.05 + 16,
    mx = view.width < 700 ? view.width - 40 : view.width * 0.93,
    my = view.width < 700 ? 96 : 118;
  if (camera.n > 0) {
    ctx.globalAlpha = camera.n * 0.55;
    for (let i = 0; i < view.width / 26; i++) {
      const x = noise(i + 20) * view.width, y = noise(i + 70) * camera.g * 0.6;
      disc(x, y, i % 4 ? 0.85 : 1.45, '#fff4ea');
    }
    ctx.globalAlpha = 1;
  }
  disc(mx, my, m, tint('#fff4ea', '#f6b9c2'));
  for (const [seed, hh, st, a, b] of [
    [7, 0.56, 74, '#f6bfb9', '#3d1a4c'],
    [91, 0.3, 96, '#f0a6a8', '#4b2057'],
  ]) {
    ctx.fillStyle = tint(a, b);
    let x = -20,
      k = seed;
    while (x < view.width + 20) {
      k = (k * 9301 + 49297) % 233280;
      const h = (Math.min(camera.g, view.height * 0.87) - 60) * hh * (0.45 + k / 233280),
        w = st * (0.7 + (k % 97) / 97);
      const roof = camera.g - h;
      ctx.fillRect(x, roof, w + 1, h);
      if (k % 3 === 0) ctx.fillRect(x + w * 0.26, roof - 7, w * 0.32, 8);
      if (camera.n > 0 && h > 48) {
        ctx.fillStyle = '#ffc58f';
        ctx.globalAlpha = camera.n * (seed === 7 ? 0.16 : 0.28);
        for (let j = 0; j < 5; j++) {
          const col = (k >> j) % 3, row = (k >> (j + 3)) % 4;
          ctx.fillRect(x + 9 + col * 11, roof + 10 + row * 9, 5, 4);
        }
        ctx.globalAlpha = 1;
        ctx.fillStyle = tint(a, b);
      }
      x += w;
    }
  }
  rect(-8, camera.g, view.width + 16, view.height - camera.g + 8, tint('#7a1f46', '#1b0826'));
  rect(0, camera.g, view.width, Math.max(3, camera.ps * 0.16), tint('#a23a5f', '#5a2350'));
}

function paint(t = performance.now()) {
  if (moveFrom) {
    const k = Math.max(0, Math.min(1, (t - moveStart) / moveTime)),
      e = 1 - (1 - k) ** 4 * (1 + 4 * k);
    for (const i in moveTo) camera[i] = mix(moveFrom[i], moveTo[i], e);
    if (k >= 1) moveFrom = null;
  }
  const d = Math.min(devicePixelRatio || 1, 2);
  ctx.setTransform(d, 0, 0, d, 0, 0);
  ctx.save();
  if (scene.burstAt != null) {
    const age = Math.max(0, t - scene.burstAt);
    const recoil = Math.max(0, 1 - age / 360) ** 2;
    ctx.translate(6 * Math.sin(age / 12) * recoil, 4 * Math.cos(age / 17) * recoil);
  }
  ctx.translate(camera.ax, camera.g);
  ctx.scale(camera.z, camera.z);
  ctx.translate(-camera.ax, -camera.g);
  drawSky();
  Crowd.begin(t, scene.walk && !scene.ambient && scene.step < 1);
  drawVenue(t);
  if (scene.tumbleweed != null) {
    const x = scene.tumbleweed,
      y = camera.g + camera.ps * 0.7 - 14 - Math.abs(Math.sin(t / 160)) * 14;
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(t / 130);
    for (let i = 0; i < 7; i++) {
      ctx.strokeStyle = '#d99f5c';
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.ellipse(0, 0, 14, 5 + i * 1.3, i * 0.52, 0, 7);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
  World.onpaint?.();
}

function loop(t) {
  paint(t);
  raf = live || moveFrom ? requestAnimationFrame(loop) : 0;
}

const wake = () => {
  if (!raf) raf = requestAnimationFrame(loop);
};

export const World = {
  venue: () => venueBox,
  size() {
    const d = Math.min(devicePixelRatio || 1, 2);
    canvas.width = view.width * d;
    canvas.height = view.height * d;
    sheets.clear();
    Effects.size();
    Crowd.size();
  },
  go(o, ms) {
    if (ms) {
      moveFrom = {};
      moveTo = o;
      for (const i in o) moveFrom[i] = camera[i];
      moveStart = performance.now();
      moveTime = ms;
    } else {
      moveFrom = null;
      Object.assign(camera, o);
    }
    wake();
  },
  live(v) {
    live = v;
    wake();
  },
  paint: wake,
};
