import { clamp, view } from '../dom.js';
import { camera, ctx, noise, scene } from './canvas.js';
import { Crowd } from './crowd.js';
import { groupOf, look, peopleSprites } from './people.js';
import { height } from '../rules.js';

// The street grid stays attached to the door as the camera pans to the score.
// Fill outwards from the entrance. A slot belongs to one guest for the whole launch.
function floor(door, w, chairs) {
  const key = [view.width, view.height, w].join('/');
  if (scene.street?.key === key) return scene.street.slots;
  const pitch = w * 0.64, depth = w * 0.5;
  // With no seats, the first guest stands alone under the billboard.
  const slots = chairs?.length === 0 ? [{ x: 0, y: 0, order: -1 }] : [];
  const clearance = chairs ? (chairs[0] ?? 0) + w : 0;
  const rows = Math.max(1, Math.ceil((view.height - camera.g) / depth));
  for (let r = 0; r < rows; r++) {
    const y = r * depth;
    for (let c = -Math.ceil(door / pitch); c <= Math.ceil((view.width - door) / pitch); c++) {
      const x = (c + (r % 2) * 0.5) * pitch;
      if (r < 3 && Math.abs(x) < clearance) continue;
      const jitter = noise(slots.length + 3);
      slots.push({ x: x + (jitter - 0.5) * pitch * 0.3, y: y + jitter * w * 0.08,
        order: Math.hypot(x, y * 2.6) + jitter * w * 0.8 });
    }
  }
  slots.sort((a, b) => a.order - b.order);
  // Paint back to front without changing anyone's arrival order.
  slots.forEach((slot, rank) => slot.rank = rank);
  slots.sort((a, b) => a.y - b.y);
  scene.street = { key, slots };
  return slots;
}

const shortNames = {
  'Simplified Chinese': '简中', 'Traditional Chinese': '繁中', Japanese: '日本語', Korean: '한국어',
  'Brazilian Portuguese': 'PT-BR', 'Latin American Spanish': 'ES-LAT', English: 'EN', German: 'DE',
  Russian: 'RU', French: 'FR', Spanish: 'ES', Italian: 'IT', Portuguese: 'PT', Other: 'Other',
};

// Pin each pennant to the leader's hand, with a small flutter at its free edge.
function flag(t, x, y, w, group, lane) {
  const label = shortNames[group.name] || group.name;
  const lift = Math.max(36, w * 1.8) + lane * 25, flutter = 2 * Math.sin(t / 100);
  ctx.save();
  ctx.translate(x + w * 0.23, y - w * 0.74);
  ctx.font = 'bold 12px system-ui, sans-serif';
  const length = Math.ceil(ctx.measureText(label).width) + 17;
  ctx.fillStyle = '#fff2df';
  ctx.fillRect(-1, -lift - 2, 2, lift + 3);
  ctx.translate(0, -lift);
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(-length, flutter);
  ctx.lineTo(5 - length, 10 + flutter);
  ctx.lineTo(-length, 20 + flutter);
  ctx.lineTo(0, 20);
  ctx.closePath();
  ctx.fillStyle = group.color;
  ctx.fill();
  ctx.strokeStyle = '#fff2df';
  ctx.stroke();
  ctx.fillStyle = ['#e49c30', '#948796'].includes(group.color) ? '#32102a' : '#fff';
  ctx.textAlign = 'center';
  ctx.fillText(label, 1 - length / 2, 14 + flutter / 2);
  ctx.restore();
}

export function walkers(t, door, over, chairs) {
  const w = scene.size * camera.venueScale, k = scene.walk;
  const gpu = w < 10 && Crowd.on;
  const flags = [], sheets = new Map();
  const person = (id, x, y, bounce, carrying = false) => {
    const group = groupOf(id), color = group?.color;
    y += camera.g + w * 0.25 - bounce * w * Math.abs(Math.sin(t / 92 + id * 1.9));
    if (gpu) Crowd.add(x, y, look(id, group), color);
    else {
      if (!sheets.has(color)) sheets.set(color, peopleSprites(w, false, color));
      ctx.drawImage(sheets.get(color)[look(id, group)], x - w / 2, y - 1.5 * w, w, w * 1.5);
    }
    if (carrying && group?.start === id) flags.push({ x, y, group });
  };

  if (k && scene.step < 1) {
    const path = Math.max(1, door) + w, span = path * k.dur / k.travel;
    const h0 = height(k.from), rise = height(k.from + k.n) - h0;
    const band = clamp(w * w * k.n * 0.28 / path, w * 0.48, Math.max(w, Math.min(path * 0.6, view.height - camera.g - w * 0.5)));
    // Limit overlapping walkers, but keep group leaders and their original timing.
    const stride = Math.max(1, Math.ceil(k.n / Math.max(120, path * band / (w * w * 0.18))));
    if (k.stride !== stride) {
      k.stride = stride;
      k.line = [];
      const add = i => {
        const id = k.from + i, leader = groupOf(id)?.start === id;
        const u = scene.ambient ? (i + 1) / k.n : k.n > 40 ? Math.sqrt((i + 1) / k.n) : (height(id + 1) - h0) / rise;
        k.line.push({ id, u, leader, lane: leader ? 0 : noise(id + 47) });
      };
      for (let i = 0; i < k.n; i += stride) add(i);
      for (const group of scene.groups ?? []) {
        const i = group.start - k.from;
        if (i >= 0 && i < k.n && i % stride && group.end > group.start) add(i);
      }
      k.line.sort((a, b) => a.lane - b.lane);
    }
    for (const { id, u, leader, lane } of k.line) {
      const d = (u - scene.step) * span;
      if (d <= 0 || d > path) continue;
      const taper = Math.min(1, d / (path * 0.55));
      const offset = chairs?.[id] ?? 0;
      person(id, door - d + offset * (1 - d / path), lane * band * taper * (2 - taper), 0.15, leader);
    }
  }

  if (over) {
    const slots = floor(door, w, chairs), first = scene.count - over;
    const ratio = Math.max(1, ((scene.arrivals?.length ?? scene.count) - first) / slots.length);
    const hop = scene.moving || scene.party ? 0.13 : 0;
    for (const slot of slots) {
      const id = first + Math.floor(slot.rank * ratio);
      if (id >= scene.count) continue;
      const elapsed = t - (scene.arrivals?.[id] ?? 0);
      const u = scene.last === 2 ? 1 : clamp(elapsed / (240 + Math.min(510, slot.order * 0.75)), 0, 1);
      const progress = u * (2 - u);
      person(id, door + slot.x * progress, slot.y * progress, u < 1 ? 0.15 : hop);
    }
  }
  if (gpu) Crowd.flush(w, ctx.getTransform());
  for (const f of flags) flag(t, f.x, f.y, w, f.group, f.group.lane ?? scene.groups.indexOf(f.group));
}

export function drawStreet(t, door, over) {
  if (camera.up >= 1) return;
  if (scene.ambient) {
    const k = scene.walk;
    scene.step = (((t / 1000) % (k.dur + k.travel * 1.05)) - k.travel) / k.dur;
  }
  if (scene.walk || over) walkers(t, door, over);
}
