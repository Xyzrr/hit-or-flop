import { play } from './state.js';
import { $, el } from './dom.js';
import { height, num, scoreBands, TOP } from './rules.js';
import { scene } from './world/canvas.js';

// The same track the player used to make the forecast.
const position = count => height(Math.min(TOP, count));
const bulbs = [];
let bands, target, last, filled;

function section(tier, left, right) {
  if (right <= left) return null;
  const group = el('span');
  group.dataset.tier = tier;
  group.style.left = left * 100 + '%';
  group.style.width = (right - left) * 100 + '%';
  const lamps = Math.max(1, Math.round((right - left) * 36));
  for (let j = 0; j < lamps; j++) {
    const bulb = el('i');
    group.append(bulb);
    bulbs.push({ bulb, at: left + (right - left) * (j + 0.5) / lamps });
  }
  $('lamps').append(group);
  return group;
}

export function setMarquee(guess) {
  $('verdict').before($('marquee'));
  target = guess;
  $('marquee').style.setProperty('--target', position(guess) * 100 + '%');
  bands = scoreBands(guess);
  $('forecast').textContent = num(guess);
  $('panel').classList.remove('sellout');
  $('lamps').replaceChildren();
  bulbs.length = filled = 0;
  last = null;
  // Put each division halfway between the two adjacent integer counts.
  for (const [i, band] of bands.entries()) {
    const left = position(Math.max(0, band.low - 0.5));
    const right = position(band.high + 0.5);
    if (i === 0) {
      band.before = band.after = section(band.tier, left, right);
    } else {
      const inner = bands[i - 1];
      band.before = section(band.tier, left, position(Math.max(0, inner.low - 0.5)));
      band.after = section(band.tier, position(inner.high + 0.5), right);
    }
  }
  bulbs.sort((a, b) => a.at - b.at);
}

export function lightMarquee(count, final) {
  const band = bands.find(b => count >= b.low && count <= b.high);
  const perfect = band === bands[0];
  const digits = $('count');
  if (digits.dataset.tier !== String(band.tier)) digits.dataset.tier = band.tier;
  const active = count > TOP ? null : count <= target ? band.before : band.after;
  if (active !== last) {
    last?.classList.remove('on');
    active?.classList.add('on');
    last = active;
  }
  $('lamps').classList.toggle('beyond', count > TOP);
  $('panel').classList.toggle('inRange', perfect);
  const at = position(count);
  while (filled < bulbs.length && bulbs[filled].at <= at) bulbs[filled++].bulb.classList.add('lit');
  $('lamps').style.setProperty('--at', at * 100 + '%');
  $('panel').classList.toggle('sellout', perfect && final);
  scene.marquee = perfect ? (final ? 2 : 1) : 0;
}

// Keep the live bulbs and marker when the scorecard takes over the panel.
export function finishMarquee(o) {
  // Reduced motion skips the entire launch.
  if (target !== o.guess || $('marquee').parentNode !== $('panel')) setMarquee(o.guess);
  lightMarquee(o.count, true);
  const sign = $('finalSign');
  sign.dataset.tier = o.tier;
  $('finalCount').textContent = num(o.count);
  sign.querySelector('span').textContent = o.count === 1 ? 'review' : 'reviews';
  sign.append($('marquee'));
}

export const showCount = v => {
  if (scene.arrivals && v > scene.count) scene.arrivals.fill(performance.now(), scene.count, v);
  scene.count = v;
  if (play.mode === 'launch') lightMarquee(v, false);
  const t = num(v);
  $('count').textContent = t;
  $('unit').textContent = v === 1 ? 'review' : 'reviews';
};

export const showLiked = p => {
  scene.pct = p == null ? 1 : p / 100;
  const e = $('mood');
  e.hidden = p == null;
  e.textContent = p == null ? '' : p + '% of';
};
