import { ctx, rect } from './canvas.js';

export const SCREEN_RATIO = 460 / 215;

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

export function drawArt(m, name, x, y, sw, h) {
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
