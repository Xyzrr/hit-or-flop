import { revealed } from './analytics.js';
import { showFacts } from './facts.js';
import { comparisonText, TOP, height, num, outcome } from './rules.js';
import { $, calm, clamp, el, view, wait } from './dom.js';
import { isDone, outcomes, play, points, resultMood, screenLight, setMode, total } from './state.js';
import { historyOf, recentReviews } from './history.js';
import { Sound } from './sound.js';
import { camera, houseDim, scene } from './world/canvas.js';
import { finishMarquee, showCount, showLiked } from './marquee.js';
import { boxes, cameraNow, showTotal } from './layout.js';
import { SteamPage } from './steam.js';
import { World } from './world/world.js';
import { Effects } from './world/effects.js';

function leadUpdate(lead, previous, name) {
  if (!lead) return 'You’re tied!';
  const ahead = lead > 0;
  const margin = Math.abs(lead);
  if (previous * lead <= 0)
    return ahead ? `You take the lead by ${margin}` : `${name} pulls ahead by ${margin}`;
  if (margin > Math.abs(previous))
    return ahead ? `You extend your lead to ${margin}` : `${name} extends the lead to ${margin}`;
  if (margin < Math.abs(previous))
    return ahead ? `${name} cuts your lead to ${margin}` : `You cut the gap to ${margin}`;
  return ahead ? `You still lead by ${margin}` : `${name} still leads by ${margin}`;
}

// The result, on the same scale as the slider: where everyone's guesses fell, the real count, your handle where you left it, and the gap between.
// The bars are the ones guesses:histogram counts. It goes on past the top, so whatever is there joins the last bar.
const BARS = [0, 15, 30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 15000, 30000, 60000, TOP];

export function drawChart(o, rv, game = play.game, target = $) {
  const e = target('how'),
    pc = v => Math.min(1, height(v)) * 100,
    a = pc(o.guess),
    b = pc(o.count),
    G = game.facts?.guesses,
    bars = BARS.slice(0, -1).map((_, i, a) => (G?.bars ?? []).slice(i, i < a.length - 1 ? i + 1 : undefined).reduce((x, y) => x + y, 0)),
    top = Math.max(4, ...bars),
    add = (tag, c, css, t) => {
      const x = el(tag, c, t);
      Object.assign(x.style, css);
      e.append(x);
      return x;
    };
  e.innerHTML = '';
  bars.forEach((n, i) => {
    if (n) add('s', '', { left: pc(BARS[i]) + '%', width: `calc(${pc(BARS[i + 1]) - pc(BARS[i])}% - 2px)`, height: (n / top) * 40 + 'px' });
  });
  const comparison = target('comparison');
  const duel = rv && play.mode !== 'recap';
  const name = play.rival?.name || 'Friend';
  comparison.replaceChildren();
  if (duel) {
    const lead = total() - points(outcomes(play.rival.guesses.slice(0, play.run.i + 1)));
    comparison.append(el('span', '', leadUpdate(lead, lead - o.pts + rv.pts, name)));
  } else {
    const rank = comparisonText(G?.tiers, o.tier);
    if (rank) comparison.append(el('b', '', rank));
  }
  comparison.hidden = !comparison.childElementCount;
  add('u', '', { left: Math.min(a, b) + '%', width: Math.abs(a - b) + '%' });
  add('i', o.count > TOP ? 'real beyond' : 'real', { left: b + '%' });
  const mark = (c, p, who, result) => {
    const m = add('i', c, { left: p + '%' }),
      l = el('span');
    l.append(el('b', '', who), ' ' + num(result.guess));
    if (duel) l.append(el('em', '', ' · +' + result.pts));
    l.style.translate = `-${clamp(p, 0, 100)}% 0`;
    m.append(l);
  };
  if (rv) mark('pal', pc(rv.guess), name, rv);
  mark('mine', a, 'You', o);
  const scores = duel ? ` You earned ${o.pts} points. ${name} guessed ${num(rv.guess)} and earned ${rv.pts} points.` : '';
  e.ariaLabel = `You said ${num(o.guess)}. ${o.how}${scores} ${comparison.innerText}`;
}

function reviewLabel(n, pct, recent) {
  if (!n) return 'No user reviews';
  if (n < 10) return `${n} user review${n === 1 ? '' : 's'} – Need more user reviews to generate a score`;
  if (pct == null) return `${num(n)} user reviews`;
  if (pct >= 95 && n >= 500) return 'Overwhelmingly Positive';
  if (pct >= 80) return recent || n >= 50 ? 'Very Positive' : 'Positive';
  if (pct >= 70) return 'Mostly Positive';
  if (pct >= 40) return 'Mixed';
  if (pct >= 20) return 'Mostly Negative';
  if (n >= 500) return 'Overwhelmingly Negative';
  return recent || n >= 50 ? 'Very Negative' : 'Negative';
}

function setRating(element, count, pct, recent = false) {
  element.textContent = reviewLabel(count, pct, recent);
  element.className = count < 10 || pct == null ? 'unrated' : pct >= 70 ? 'positive' : pct >= 40 ? 'mixed' : 'negative';
}

function showRecent(history, count) {
  const row = $('recent');
  row.hidden = true;
  const recent = recentReviews(history, count);
  if (!recent) return;
  const { n, pct, from, to } = recent;
  row.title = from + ' – ' + to;
  const rating = el('div');
  setRating(rating, n, pct, true);
  row.replaceChildren(el('div', '', 'RECENT:'), rating, el('div', '', `(${pct}% of ${num(n)})`));
  row.hidden = false;
}

export function land({ emptyFinish = false, restored = false, skipped = false } = {}) {
  const my = ++play.token,
    o = play.outcome,
    first = !restored && play.mode !== 'result',
    i = play.run.i;
  Sound.motorOff();
  setMode('result');
  if (first) revealed(skipped, calm);
  resultMood(o);
  $('jack').className = '';
  scene.flame = false;
  scene.tumbleweed = null;
  scene.moving = false;
  camera.up = 0;
  play.page.reveal();
  showCount(o.count);
  finishMarquee(o);
  scene.seats = o.guess;
  scene.last = 2;
  scene.marquee = o.tier === 5 && !calm ? 2 : o.tier >= 3 ? 1 : 0;
  if (o.low && o.tier < 3) scene.burst = true;
  $('signNum').textContent = num(o.guess);
  scene.dim = houseDim(o);
  scene.balloon = !o.low && o.tier === 0;
  scene.walk = null;
  $('tier').textContent = o.name;
  $('score').dataset.tier = o.tier;
  $('score').classList.toggle('win', o.tier >= 4);
  $('pay').textContent = `+${o.pts}`;
  const rv = play.rival ? outcome(play.rival.guesses[i], o.count) : null;
  drawChart(o, rv);
  const pct = o.count ? play.game.facts?.pct : null;
  $('unit').textContent = 'All Time:';
  showLiked(pct);
  setRating($('rating'), o.count, pct);
  const history = historyOf(play.game);
  showRecent(history, o.count);
  showFacts(play.game, history);
  $('next').textContent = isDone() ? 'See your score' : 'Next game';
  $('steam').href = SteamPage.url(play.game);
  scene.party = o.tier >= 4;
  scene.lit = screenLight(o);
  showTotal(restored ? total() : undefined);
  boxes();
  World.go(cameraNow(), calm || !first ? 0 : 450);
  World.live(!calm);
  $('sr').textContent = `${num(o.count)} reviews. You forecast ${num(o.guess)}. ${o.how} ${o.name}, ${o.pts} points. ${$('comparison').innerText}`;
  $('next').focus({ preventScroll: true });
  if (!first) return;
  if (!calm && scene.party && !scene.wave) scene.wave = performance.now();
  if (o.tier >= 3) tally(o.pts, my);
  else showTotal(total());
  if (calm) return;
  if (!o.jackpot) Sound.land[o.tier]();
  if (o.effect === 'chime') Sound.bell();
  if (o.tier === 0 && !o.low && !emptyFinish) {
    const go = t0 => {
      const t = performance.now() - t0;
      if (my !== play.token || t > 5200) {
        scene.tumbleweed = null;
        return;
      }
      scene.tumbleweed = view.width + 30 - ((view.width + 80) * t) / 5200;
      requestAnimationFrame(() => go(t0));
    };
    go(performance.now() + 700);
  }
  if (!scene.party) return;
  setTimeout(
    () => {
      if (my !== play.token) return;
      const b = World.venue(),
        n = [1, 3, 8, 18, 44, 130][o.tier];
      if (o.tier === 5) {
        Effects.fireworks(view.width / 2, 80);
        Effects.confetti(o.effect === 'chime' ? 190 : n, view.width / 2, -20, view.width);
      } else Effects.confetti(n, b.x + b.w / 2, Math.max(20, b.top - 60), b.w * 0.7);
    },
    o.jackpot ? 100 : 350,
  );
}

async function tally(d, my) {
  const a = total(1);
  if (calm) return showTotal(a + d);
  const ms = 300 + d * 6;
  await wait(220);
  if (my !== play.token) return;
  Effects.payout($('pay').getBoundingClientRect(), $('sum').getBoundingClientRect(), d, ms);
  await wait(280);
  if (my !== play.token) return;
  const t0 = performance.now();
  let last = a;
  $('total').className = 'pop';
  const go = () => {
    if (my !== play.token) return;
    const k = Math.min(1, (performance.now() - t0) / ms),
      v = Math.round(a + d * (1 - (1 - k) ** 2.2));
    if (v - last >= 5 || (k === 1 && v !== last)) {
      last = v;
      Sound.count(v / 600);
      showTotal(v);
    }
    if (k < 1) requestAnimationFrame(go);
    else {
      $('total').className = 'banked';
      Sound.ding();
    }
  };
  go();
}
