import { $, calm, el } from './dom.js';
import { play } from './state.js';
import { roundTitle } from './rules.js';
import { Sound } from './sound.js';
import { Effects } from './world/effects.js';

export function celebrate(results, total) {
  if (calm) return;
  const tier = Math.floor(total / 100), token = play.token;
  const allExact = results.every(r => r.exact);
  const stage = el('div', 'ceremony'), show = el('div', 'showcase');
  const skip = el('button', 'skipShow', 'Skip ›');
  stage.append(show, skip);
  show.setAttribute('aria-hidden', 'true');
  const brand = el('div', 'showBrand', play.free ? 'Flopcast · Free play' : 'Flopcast · Daily #' + play.day.number);
  const board = el('div', 'showBoard'), score = el('b', '', '0');
  board.append(score, el('small', '', ' / 600'));
  const award = el('div', 'showAward', (tier === 6 ? '★ ' : '') + roundTitle(total));
  const strip = el('div', 'showStrip');
  show.append(brand, board, award, strip);
  const cards = results.map((r, i) => {
    const game = play.games[i], card = el('div', 'showCard'), image = new Image();
    image.alt = game.name;
    image.src = game.cover ?? game.art;
    card.dataset.tier = r.tier;
    card.append(image, el('b', '', '+' + r.pts));
    strip.append(card);
    return card;
  });
  const recap = $('recap');
  recap.inert = true;
  document.body.append(stage);
  $('bar').inert = true;
  stage.tabIndex = -1;
  stage.focus({ preventScroll: true });
  Sound.wake();
  const start = performance.now(), stamp = tier === 6 ? 2200 : 1830;
  let frame, index = 0, sum = 0, stamped = false;
  function finish(skipped) {
    cancelAnimationFrame(frame);
    stage.remove();
    $('bar').inert = false;
    recap.inert = false;
    if (skipped) Effects.clear();
    else {
      recap.animate([{ opacity: 1, translate: '0 24px' }, { opacity: 1, translate: '0 0' }], 290);
      recap.querySelector('.distribution svg')?.animate([{ clipPath: 'inset(0 100% 0 0)' }, { clipPath: 'inset(0)' }], 520);
      recap.querySelector('.scoreMarker')?.animate([{ transform: 'translateY(-36px)', opacity: 0 }, { transform: 'none', opacity: 1 }],
        { duration: 260, delay: 400, fill: 'backwards' });
    }
    if (token === play.token) recap.querySelector('button')?.focus({ preventScroll: true });
  }
  stage.onclick = () => finish(true);
  stage.onkeydown = e => {
    if (['Enter', 'Escape', ' '].includes(e.key)) {
      e.preventDefault();
      finish(true);
    }
  };
  function run(now) {
    if (token !== play.token) return finish(true);
    const t = now - start;
    while (index < 6 && t >= 270 + index * 210) {
      const pts = results[index].pts;
      cards[index].classList.add('paid');
      sum += pts;
      score.textContent = sum;
      score.animate([{ scale: 1.11 }, { scale: 1 }], 180);
      Sound.tick(pts / 100);
      index++;
    }
    if (!stamped && t >= stamp) {
      stamped = true;
      stage.dataset.rank = tier;
      award.dataset.tier = Math.min(5, tier);
      Sound.stamp();
      Sound.ovation(tier);
      if (!tier) Sound.cricket();
      if (tier >= 3) Effects.cannons([0, 0, 0, 12, 36, 54, 80][tier]);
      if (tier >= 5) Effects.fireworks(innerWidth / 2, innerHeight * .1);
      if (tier === 6) Effects.fireworks(innerWidth / 2, innerHeight * .45);

    }
    if (allExact && t >= stamp + 1250 && !stage.classList.contains('suspicious')) {
      stage.classList.add('suspicious');
      $('sr').textContent = 'Six exact guesses. Okay, who gave you the answers?';
      Effects.clear();
      Sound.paper();
      brand.textContent = '6 exact guesses';
      show.append(el('div', 'showQuip', 'Okay, who gave you the answers?'));
    }
    const end = stamp + (allExact ? 3450 : tier >= 5 ? 1900 : 1500);
    if (t >= end) return finish(false);
    if (t > end - 220) show.style.opacity = (end - t) / 220;
    frame = requestAnimationFrame(run);
  }
  frame = requestAnimationFrame(run);
}
