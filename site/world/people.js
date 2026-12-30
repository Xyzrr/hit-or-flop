import { noise, scene } from './canvas.js';

export const COATS = ['#d92b3a', '#1d6470', '#ffcf3f', '#f08da0', '#4a1140', '#fff1e6', '#8fe0ea', '#b9786f'];

export const SKIN = ['#f3c7a4', '#b9786f', '#7c4a38', '#e3a57e'];

export const HAIR = ['#2a0a20', '#7a3b22', '#e2a03a', '#4a1140'];

export let sheets = new Map();

export const groupOf = id => scene.groups?.find(group => id < group.end);
export const look = id => Math.floor(noise(id + 0.5) * 24);

export function peopleSprites(size, back, color) {
  const d = Math.min(devicePixelRatio || 1, 2),
    z = Math.max(3, Math.round(size * d * scene.res)),
    key = (back ? -z : z) + (color || '');
  let q = sheets.get(key);
  if (q) return q;
  if (sheets.size > 60) sheets.clear();
  q = [];
  for (let i = 0; i < 24; i++) {
    const m = document.createElement('canvas');
    m.width = z;
    m.height = Math.ceil(z * 1.5);
    const g = m.getContext('2d');
    g.scale(z / 20, z / 20);
    g.fillStyle = '#32102a';
    g.fillRect(6.5, 23, 2.8, 7);
    g.fillRect(10.7, 23, 2.8, 7);
    g.fillStyle = color || COATS[i % 8];
    g.beginPath();
    g.roundRect(4, 11, 12, 14, 5);
    g.fill();
    if (color) {
      g.fillStyle = i % 2 ? '#fff5' : '#32102a44';
      g.fillRect(4, 15 + i % 4, 12, 2);
      if (i % 3 === 0) g.fillRect(9, 12, 2, 12);
    }
    g.fillStyle = SKIN[(i * 7 + (i >> 3)) % 4];
    g.beginPath();
    g.arc(10, 7, 4.6, 0, 7);
    g.fill();
    g.fillStyle = HAIR[(i * 5 + (i >> 2)) % 4];
    g.beginPath();
    back ? g.arc(10, 6.4, 4.9, 0, 7) : g.arc(10, 6.2, 4.8, Math.PI, 0);
    g.fill();
    if (back) {
      g.fillStyle = SKIN[(i * 7 + (i >> 3)) % 4];
      g.fillRect(8.2, 10, 3.6, 2);
      g.fillStyle = HAIR[(i * 5 + (i >> 2)) % 4];
    }
    if (i % 5 === 0) {
      g.fillRect(4, 5, 14, 2);
    }
    q.push(m);
  }
  sheets.set(key, q);
  return q;
}

// Guests who didn't like the game sit there, dimmed and still: as many as gave it a thumbs down.
export function drawSeated(g, x, y, a, k, hop) {
  const sad = noise(k * 2.3 + 11) > (scene.pct ?? 1);
  if (sad) {
    hop = 0;
    g.globalAlpha = 0.42;
  }
  const q = peopleSprites(a, true, groupOf(k)?.color), m = q[look(k)];
  g.drawImage(m, 0, 0, m.width, m.height * 0.78, x - a / 2, y - a * 1.13 - hop, a, a * 1.17);
  g.globalAlpha = 1;
}
