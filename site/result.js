import { languageGroups } from './languages.js';
import { comparisonText, TOP, height, num, outcome } from './rules.js';
import { $, calm, clamp, el, view, wait } from './dom.js';
import { outcomes, play, points, resultMood, screenLight, setMode, total } from './state.js';
import { MONTHS, historyOf } from './history.js';
import { Sound } from './sound.js';
import { camera, houseDim, scene } from './world/canvas.js';
import { finishMarquee } from './marquee.js';
import { showCount, showLiked } from './launch.js';
import { boxes, cameraNow, showTotal } from './layout.js';
import { SteamPage } from './steam.js';
import { World } from './world/world.js';
import { Effects } from './world/effects.js';
import { readPage } from './forecast.js';
import { recap } from './recap.js';

// The result, on the same scale as the slider: where everyone's guesses fell, the real count, your handle where you left it, and the gap between.
// The bars are the ones guesses:histogram counts. It goes on past the top, so whatever is there joins the last bar.
const BARS = [0, 15, 30, 60, 120, 250, 500, 1000, 2000, 4000, 8000, 15000, 30000, 60000, TOP];

export function drawChart(o, rv, game = play.game, target = $) {
  const e = target('how'),
    pc = v => Math.min(1, height(v)) * 100,
    a = pc(o.guess),
    b = pc(o.count),
    G = play.facts[game.id]?.guesses,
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
  const rank = comparisonText(G?.tiers, o.tier);
  comparison.replaceChildren();
  if (rank) comparison.append(el('b', '', rank));
  if (rv && play.mode !== 'recap') {
    const lead = total() - points(outcomes(play.rival.guesses.slice(0, play.run.i + 1)));
    comparison.append(el('span', '', lead === 0 ? 'Tied overall' : `You ${lead > 0 ? 'lead' : 'trail'} by ${Math.abs(lead)}`));
  }
  comparison.hidden = !comparison.childElementCount;
  add('u', '', { left: Math.min(a, b) + '%', width: Math.abs(a - b) + '%' });
  add('i', o.count > TOP ? 'real beyond' : 'real', { left: b + '%' });
  const mark = (c, p, t) => {
    const m = add('i', c, { left: p + '%' }),
      l = el('span', '', t);
    l.style.translate = `-${clamp(p, 0, 100)}% 0`;
    m.append(l);
  };
  if (rv) mark('pal', pc(rv.guess), `${(play.rival.name || 'Friend').slice(0, 10)} ${num(rv.guess)}`);
  mark('mine', a, `You ${num(o.guess)}`);
  e.ariaLabel = `You said ${num(o.guess)}. ${o.how} ${comparison.innerText}`;
}

function showLanguages({ langs, languageSample, languageTotal }, chart) {
  chart.replaceChildren();
  if (!langs?.length) return;
  const title = el('div', 'ends');
  title.append(el('b', '', 'Review languages'));
  if (languageTotal) title.append(el('span', '', 'Lifetime'));
  else if (languageSample) title.append(el('span', '', languageSample === 1 ? 'Latest review' : `Latest ${languageSample} reviews`));
  chart.append(title);

  const rows = languageGroups(langs);
  const bar = el('div', 'language-bar'), key = el('div', 'language-key');
  bar.ariaHidden = 'true';
  chart.append(bar, key);
  // Round the boundaries so the displayed percentages add up to 100.
  let total = 0;
  for (const { name, share, color } of rows) {
    const percent = Math.round(total + share) - Math.round(total);
    total += share;
    const segment = el('i'), swatch = el('i'), row = el('div', 'language');
    segment.style.background = swatch.style.background = color;
    segment.style.flexGrow = share;
    segment.title = name + ' ' + percent + '%';
    bar.append(segment);
    row.append(swatch, el('span', '', name), el('b', '', percent + '%'));
    key.append(row);
  }
}

// The numbers behind the launch. Sales use the site's rule of thumb: 30 to 50 copies for each review, sold at 60% of full price on average, before Steam's cut.
export function showFacts(g, n, target = $) {
  const F = play.facts[g.id] || {},
    H = historyOf(g.id),
    e = target('stats'),
    price = g.priceUSD,
    short = v => (v >= 1e6 ? num(+(v / 1e6).toPrecision(2)) + 'M' : v >= 1e3 ? num(+(v / 1e3).toPrecision(2)) + 'k' : num(+v.toPrecision(2))),
    range = (a, b, u = '') => `~${u}${short(a)}–${u}${short(b)}`,
    estimates = n ? [[range(n * 30, n * 50), 'copies sold']] : [];
  if (price && n) estimates.push([range(n * 18 * price, n * 30 * price, '$'), 'revenue']);
  const wk =
    F.week ??
    (H?.by === 'week' && g.out && H.from === new Date(Date.parse(g.out + ' UTC') || 0).toISOString().slice(0, 10)
      ? Math.round((H.n[0] / H.sum) * 100)
      : null);
  const activity = [];
  if (wk != null) activity.push([wk + '%', 'in week one']);
  if (F.play != null) activity.push([F.play < 1 ? Math.round(F.play * 60) + ' min' : F.play + ' hrs', 'typical playtime']);
  if (F.now != null) activity.push([num(F.now), 'playing now']);
  e.replaceChildren();
  for (const [items, name] of [[estimates, 'estimates'], [activity, 'activity']]) {
    if (!items.length) continue;
    const row = el('div', name);
    for (const [value, label] of items) {
      const stat = el('div');
      stat.append(el('b', '', value), el('span', '', label));
      row.append(stat);
    }
    e.append(row);
  }
  showLanguages(F, target('languages'));
  const c = target('past');
  c.innerHTML = '';
  if (!H) return;
  const m = Math.max(...H.n),
    day = k => {
      const d = new Date(H.from),
        w = H.by === 'week';
      w ? d.setUTCDate(d.getUTCDate() + k * 7) : d.setUTCMonth(d.getUTCMonth() + k);
      return `${MONTHS[d.getUTCMonth()]} ${w ? d.getUTCDate() + ', ' : ''}${d.getUTCFullYear()}`;
    };
  const heading = el('div', 'ends review-heading');
  const legend = el('div', 'review-key');
  legend.append(el('span', 'up', 'Positive'), el('span', 'down', 'Negative'));
  heading.append(el('b', '', `Reviews per ${H.by}`), legend);
  const bars = el('div', 'bars');
  H.n.forEach((x, i) => {
    const b = el('i');
    b.style.height = x ? Math.max(2, (x / m) * 38) + 'px' : '0';
    b.style.setProperty('--up', x ? (H.up[i] / x) * 100 + '%' : '0%');
    bars.append(b);
  });
  const k = el('div', 'ends');
  k.append(el('span', '', day(0)), el('span', '', day(H.n.length - 1)));
  c.append(heading, bars, k);
  bars.ariaHidden = 'true';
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
  if (!history || count < 10) return;
  // The last bucket is still in progress at the time of the snapshot.
  const weeks = history.by === 'week', end = history.n.length - 1, start = end - (weeks ? 4 : 1);
  if (start < 0) return;
  const sum = values => values.slice(start, end).reduce((a, b) => a + b, 0);
  const n = sum(history.n);
  if (n < 10 || n > count) return;
  const pct = Math.floor(100 * sum(history.up) / n);
  const date = i => {
    const d = new Date(history.from);
    if (weeks) d.setUTCDate(d.getUTCDate() + 7 * i);
    else d.setUTCMonth(d.getUTCMonth() + i);
    return d;
  };
  const last = date(end);
  last.setUTCDate(last.getUTCDate() - 1);
  row.title = date(start).toISOString().slice(0, 10) + ' – ' + last.toISOString().slice(0, 10);
  const rating = el('div');
  setRating(rating, n, pct, true);
  row.replaceChildren(el('div', '', 'RECENT:'), rating, el('div', '', `(${pct}% of ${num(n)})`));
  row.hidden = false;
}

export function land({ emptyFinish = false, restored = false } = {}) {
  const my = ++play.token,
    o = play.outcome,
    first = !restored && play.mode !== 'result',
    i = play.run.i;
  Sound.motorOff();
  setMode('result');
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
  const pct = o.count ? play.facts[play.game.id]?.pct : null;
  $('unit').textContent = 'All Time:';
  showLiked(pct);
  setRating($('rating'), o.count, pct);
  showRecent(historyOf(play.game.id), o.count);
  showFacts(play.game, o.count);
  $('next').textContent = play.run.g.length >= 6 ? 'See your score' : 'Next game';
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

const onward = () => {
  play.run.i++;
  readPage();
};

$('next').onclick = () => {
  if (play.mode !== 'result') return;
  Sound.wake();
  play.run.g.length >= 6 ? recap(true) : onward();
};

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
