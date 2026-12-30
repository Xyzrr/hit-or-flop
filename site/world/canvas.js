import { $ } from '../dom.js';

// The canvas the world is drawn on, what the camera sees, and a few ways to draw.
export const canvas = $('world');

export const ctx = canvas.getContext('2d');

// Camera: g ground line, lx/lw the slider, vx/vw/vh the middle and biggest size of the venue, ps size of a person on the street, n night 0..1, up lift-off in px.
// venueScale expands the forecast miniature to full size. Launch and result share that scale.
export const camera = { g: 500, lx: 0, lw: 300, ps: 14, n: 0, up: 0, vx: 0, venueScale: 1, vw: 300, vh: 150 };

// What's happening. seats is the forecast, so null until there is one, and count is how many have come.
// walk is the group walking in, { from, n, dur, travel }, and step how far along it is: below 0 to 1, when the last one is in.
// last is 1 in the last beat and 2 once it has landed. size is one person's width, the same for everyone in a launch.
// pct is the share who liked it, art the picture on the screen, lit how bright that is, and tumbleweed where it has rolled to.
export const scene = {
  seats: null,
  count: 0,
  flame: false,
  party: false,
  moving: false,
  burst: false,
  balloon: false,
  dim: 0,
  burstAt: null,
  walk: null,
  step: 0,
  last: 0,
  size: 20,
};

// Mirror the overflow threshold. The fraction of empty seats determines
// how far the house lights recede on an overshoot.
export const houseDim = ({ guess, count, tier }) => guess > count && tier < 3 ? 1 - count / guess : 0;

export const mix = (a, b, t) => a + (b - a) * t;

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));

const memo = {};

export const tint = (d, n) => {
  const k = d + n + camera.n.toFixed(2);
  if (memo[k]) return memo[k];
  const a = hex(d),
    b = hex(n);
  return (memo[k] = `rgb(${a.map((v, i) => Math.round(mix(v, b[i], camera.n)))})`);
};

export const rect = (x, y, w, h, f, r = 0) => {
  ctx.fillStyle = f;
  if (r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
  } else ctx.fillRect(x, y, w, h);
};

export const disc = (x, y, r, f) => {
  ctx.fillStyle = f;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, 7);
  ctx.fill();
};

export const line = (p, s, w) => {
  ctx.strokeStyle = s;
  ctx.lineWidth = w;
  ctx.lineCap = 'round';
  ctx.beginPath();
  p.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.stroke();
};

export const noise = i => {
  const x = Math.sin(i * 127.1 + 311.7) * 43758.5;
  return x - Math.floor(x);
};
