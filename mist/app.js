// The Steam extension's guessing game as a page of its own.
// Games and answers live in Convex. A game's answer comes with its page and shows once you've guessed.
const $ = id => document.getElementById(id);
// Guesses saved before the slider hold one of these ranges: lowest value, label.
const RANGES = [[0, '<10'], [10, '10–29'], [30, '30–99'], [100, '100–299'], [300, '300–999'], [1000, '1k–3k'], [3000, '3k+']];
const FILTERS = { all: ['All', () => true], solo: ['Single-player', g => g.solo], coop: ['Co-op', g => g.coop] };
const NO_FILTERS = { free: false, mac: false, filter: 'all' };
const OS = /Mac/.test(navigator.platform) ? 'mac' : /Linux/.test(navigator.platform) ? 'linux' : 'windows';
const OS_NAME = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };
const num = n => n.toLocaleString('en-US');
const short = n => { const v = +n.toPrecision(2); return v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'k' : num(v); };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// Where the slider stops: 0, 5, then round numbers in even ratios up to just above the biggest game.
const STOPS = [0, 5];
for (let ten = 10; ten <= 1e5; ten *= 10) for (const x of [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8]) if (ten * x % 5 === 0 && ten * x <= 250000) STOPS.push(ten * x);
// How far along the slider a number sits, from 0 to 1.
const along = n => {
  const i = Math.min(STOPS.findLastIndex(x => n >= x), STOPS.length - 2), [a, b] = [STOPS[i], STOPS[i + 1]];
  return Math.min(1, (i + (a < 10 ? (n - a) / (b - a) : Math.log(n / a) / Math.log(b / a))) / (STOPS.length - 1));
};

// guesses[id] = { n, done, when, unsent }
// n: reviews guessed, and until it's submitted (done), where the slider was left.
// Older saves have count, a range, instead of n, and may have a second guess (played). Anything else in them is ignored.
// when: the time it was submitted, for the streak. Older saves don't have it.
// unsent: submitted, but not stored in Convex yet.
const KEY = 'hit-or-flop-site';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
// answers[id] = the answers revealed so far, which the score needs for every game.
const S = { filter: 'all', free: true, mac: false, guesses: {}, answers: {}, ...load() };
S.player ??= crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const server = new convex.ConvexHttpClient(CONVEX_URL), api = convex.anyApi;
if (!FILTERS[S.filter]) S.filter = 'all';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private window: guesses last until it closes */ } };

let LIST = [];
const PAGES = {};
const picked = x => x?.n != null || x?.count != null;
const hasDemo = g => !!g.demo;
// With both switches on, the demo itself has to run on Mac.
const fits = (g, s = S) => FILTERS[s.filter][1](g) && (!s.free || hasDemo(g))
  && (!s.mac || (s.free ? !!g.demo?.includes('mac') : g.mac));
const games = () => LIST.filter(g => fits(g));

let g, hls;
const all = () => S.guesses[g.id] ?? {};
function unguessed() {
  const i = LIST.indexOf(g);
  return [...LIST.slice(i + 1), ...LIST.slice(0, Math.max(i, 0))].find(x => fits(x) && !S.guesses[x.id]?.done);
}
// Where Next game leads after an answer: the next unguessed game, or simply the next one once all are guessed.
const nextGame = () => unguessed() ?? LIST.slice(LIST.indexOf(g) + 1).find(x => fits(x));

// Until you press Play there's only a poster and our own button. A video that is attached but
// not loading makes Chrome's controls show a spinner that never ends.
function trailer(p) {
  const v = $('v');
  v.pause(); hls?.destroy(); hls = null; v.onerror = v.onwaiting = null;
  v.removeAttribute('src'); v.load();
  v.controls = false;
  $('verr').hidden = true;
  if (p.video) v.poster = p.poster; else v.removeAttribute('poster');
  $('play').hidden = !p.video;
  // Chrome doesn't bring a video's own poster back after a failed start.
  $('play').style.backgroundImage = p.poster ? `url("${p.poster}")` : '';
  $('play').onclick = () => startTrailer(p);
}
function startTrailer(p, at = 0) {
  const v = $('v');
  // Back to the poster, so Play can try again from the same place.
  const bad = () => {
    const from = v.currentTime || at;
    trailer(p);
    $('play').onclick = () => startTrailer(p, from);
    $('verr').hidden = false;
    $('play').hidden = !$('still').hidden;
  };
  const buffered = () => {
    for (let i = 0; i < v.buffered.length; i++) if (v.buffered.start(i) <= v.currentTime && v.currentTime < v.buffered.end(i) - .5) return true;
    return false;
  };
  // If loading fails partway through, play what has already arrived first. Seeking can also fire "waiting".
  const failed = () => { if (v.error || !buffered()) bad(); else v.onwaiting = failed; };
  $('verr').hidden = $('play').hidden = true;
  // From here the browser's own controls show buffering.
  v.controls = true;
  if (self.Hls?.isSupported()) {
    hls = new Hls({ startPosition: at || -1 });
    hls.on(Hls.Events.ERROR, (e, d) => { if (d.fatal) failed(); });
    hls.loadSource(p.video); hls.attachMedia(v);
  } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
    v.onerror = () => { if (v.getAttribute('src')) bad(); };
    v.src = p.video;
    if (at) v.currentTime = at;
  } else return bad();
  v.play().catch(() => { /* paused or closed before it could start */ });
  v.focus({ preventScroll: true });
}

const fetchPage = async id => PAGES[id] ??= await server.query(api.games.page, { app: id });
async function open(game) {
  g = game;
  let p;
  try { p = await fetchPage(game.id); } catch { p = null; }
  // Another game was opened while this one loaded.
  if (g !== game) return;
  if (!p) return fail();
  S.at = g.id;
  save();
  history.replaceState(null, '', '#' + g.id);
  document.title = g.name + ' · Hit or flop';
  browse(false);
  view = null;
  $('said').textContent = '';
  $('oops').hidden = true;
  trailer(p);
  $('name').textContent = g.name;
  for (const id of ['steam', 'steam2']) {
    $(id).href = `https://store.steampowered.com/app/${g.id}/`;
    $(id).ariaLabel = `View on Steam: ${g.name} (opens in a new tab)`;
  }
  $('pitch').textContent = p.pitch;
  $('about').textContent = p.about;
  $('more').hidden = !p.about;
  $('art').src = g.art;
  $('box').style.setProperty('--art', p.bg ? `url("${p.bg}")` : 'none');
  const views = [...p.video ? [[p.poster, null]] : [], ...p.shots];
  $('strip').replaceChildren(...views.map(([small, full], i) => el('button', {
    className: full ? '' : 'film', ariaLabel: full ? `Screenshot ${i + !p.video}` : 'Trailer', onclick: () => show(i, full)
  }, el('img', { src: small, alt: '' }))));
  if (views.length) show(0, views[0][1]);
  $('teaser').textContent = $('marketing').textContent = p.marketing;
  $('notes').open = false;
  $('earlier').textContent = p.earlier && 'Earlier games: ' + p.earlier;
  $('notes').hidden = !p.marketing && !p.earlier;
  $('facts').replaceChildren(...[['Release date', p.out], ['Developer', p.dev], ['Publisher', p.pub]]
    .filter(x => x[1]).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  $('tags').replaceChildren(...p.genres.map(x => el('span', {}, x)));
  $('features').replaceChildren(...p.features.map(x => el('li', {}, x)));
  $('features').hidden = !p.features.length;
  // Steam opens its own install window, so the store page and its reviews never appear.
  $('demobox').hidden = !p.demo;
  $('demo').href = 'steam://install/' + p.demo;
  $('demo').ariaLabel = `Download ${g.name} Demo`;
  $('demoname').textContent = `Download ${g.name} Demo`;
  $('demonote').replaceChildren(...demoNote(g.demo ?? ['windows']));
  icons('demoos', g.demo ?? ['windows']);
  // A price of 0 means free only if Steam also lists the game as Free To Play. Otherwise the price is unknown.
  const cost = g.price ? '$' + g.price.toFixed(2) : p.genres.includes('Free To Play') ? 'Free to Play' : '', verb = g.price ? 'Buy' : 'Play';
  $('buyname').textContent = `${verb} ${g.name}`;
  $('cost').textContent = cost;
  $('cost').hidden = !cost;
  $('buy').textContent = `${verb} on Steam`;
  $('buy').href = $('steam').href;
  $('buy').ariaLabel = `${verb} on Steam: ${g.name} (opens in a new tab)`;
  icons('buyos', p.os);
  draw();
  scrollTo(0, 0);
  // Have the next game ready.
  const next = nextGame();
  if (next) fetchPage(next.id).then(p => { if (p) new Image().src = p.poster ?? ''; }).catch(() => {});
}

// Steam shows its own logo for Linux.
function icons(id, systems) {
  $(id).ariaLabel = 'Runs on ' + systems.map(x => OS_NAME[x]).join(', ');
  $(id).innerHTML = systems.map(x => `<svg><use href="#${OS_NAME[x] ? x : 'windows'}"/></svg>`).join('');
}
function demoNote(runs) {
  if (/Android|iPhone|iPad/.test(navigator.userAgent)) return ['Open this page on a computer with Steam to get the demo.'];
  return [runs.includes(OS) ? '' : `Runs on ${runs.map(x => OS_NAME[x]).join(' and ')} only. `, 'Don\'t have Steam? ',
    el('a', { href: 'https://store.steampowered.com/about/', target: '_blank', rel: 'noreferrer' }, 'Get it here')];
}

function show(i, full) {
  [...$('strip').children].forEach((b, n) => { b.ariaCurrent = n === i ? 'true' : null; });
  $('v').hidden = !!full;
  $('still').hidden = !full;
  $('play').hidden = !!full || $('v').controls;
  if (!full) return;
  $('v').pause();
  $('still').href = $('still').firstChild.src = full;
  $('still').firstChild.alt = $('strip').children[i].ariaLabel;
}
function filters(on) { $('filters').hidden = !on; $('change').ariaExpanded = String(on); }
function browse(on) {
  if (on) filters(false);
  $('side').hidden = !on;
  $('menu').ariaExpanded = String(on);
  if (on) { $('list').querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }); $('find').focus({ preventScroll: true }); }
}
// The lowest and highest number a guess covers. They differ only for an old range.
const span = x => x.n != null ? [x.n, x.n] : [RANGES[x.count][0], (RANGES[x.count + 1]?.[0] ?? Infinity) - 1];
const amount = x => x.n != null ? num(x.n) : RANGES[x.count][1];
// How many times too high (above 1) or too low (below 1). Everything under 10 reviews counts the same.
function off(x, n) {
  const [low, high] = span(x).map(y => Math.max(y, 10)), real = Math.max(n, 10);
  return low > real ? low / real : high < real ? high / real : 1;
}
const times = x => Math.max(x, 1 / x);
// How good a guess was, best first. limit: at most this many times off. points: the damage it does.
// share: for a daily result copied as text. The page never shows it.
const TIERS = [
  { name: 'Direct hit', points: 100, limit: 1.15, share: '🟩' },
  { name: 'Crushing hit', points: 75, limit: 1.5, share: '🟨' },
  { name: 'Heavy hit', points: 50, limit: 2.5, share: '🟧' },
  { name: 'Solid hit', points: 30, limit: 5, share: '🟥' },
  { name: 'Graze', points: 15, limit: 15, share: '🟦' },
  { name: 'Tremor', points: 5, limit: Infinity, share: '⬛' },
];
// x is a saved guess, an old range included. n is the real count.
const tier = (x, n) => TIERS.find(t => times(off(x, n)) <= t.limit + 1e-9);
const points = (x, n) => tier(x, n).points;
// A heavy hit or better. These make a streak.
const good = (x, n) => points(x, n) >= 50;
function verdict(x, n) {
  if (x.n === n) return 'Spot on!';
  const by = off(x, n), way = by > 1 ? 'too high' : 'too low', t = times(by);
  if (tier(x, n) === TIERS[0]) return x.n == null ? 'In the right range.' : t === 1 ? 'Close enough!' : 'Within 15%!';
  // "Times" says little next to a handful of reviews, and an old range has no exact number to compare.
  if (x.n == null) return `That's ${way}.`;
  return `That's ${Math.min(x.n, n) < 10 ? num(Math.abs(x.n - n)) : (t < 10 ? +t.toFixed(1) : num(Math.round(t))) + 'x'} ${way}.`;
}

// The slider and its number, which rides above it, clear of a thumb. Redrawn on every move, so the rest of the page stays put.
function drawSlider() {
  const { n, count } = all(), has = n != null;
  // An old range starts from its middle, but isn't a guess until the slider moves.
  const at = STOPS.indexOf(n ?? [5, 20, 60, 200, 600, 2000, 10000, 1200][count ?? 7]);
  $('slider').value = at;
  $('slider').ariaValueText = has ? `about ${num(n)} reviews` : 'no guess yet';
  $('deck').dataset.picked = has;
  $('now').replaceChildren(...has ? [el('b', {}, num(n)), ' reviews'] : [count == null ? 'Drag to aim · closer hits harder' : `Drag from ${RANGES[count][1]}`]);
  $('fire').disabled = !has;
  ridePill();
}
function ridePill() {
  const w = $('now').offsetWidth / 2, { left, width } = $('slider').getBoundingClientRect(), x = left + 22 + $('slider').value / (STOPS.length - 1) * (width - 44);
  $('now').style.transform = `translateX(${Math.max(8, Math.min(innerWidth - 8 - 2 * w, x - w))}px)`;
}
function aim(i) {
  const n = STOPS[i];
  if (view !== 'aim' || all().n === n) return;
  S.guesses[g.id] = { ...all(), n };
  drawSlider();
  Strike.aim(n);
  Strike.tick(n);
}
const settle = () => { save(); drawList(); };
$('slider').max = STOPS.length - 1;
$('slider').oninput = () => { Strike.wake(); aim($('slider').value); };
// Pressing the track right where the slider already is counts as a guess too.
$('slider').onpointerup = $('slider').onchange = () => { aim($('slider').value); settle(); };
// The fog above the slider can be aimed at as well.
const point = e => { const { left, width } = $('slider').getBoundingClientRect(); aim(Math.round(Math.max(0, Math.min(1, (e.clientX - left - 22) / (width - 44))) * (STOPS.length - 1))); };
$('zone').onpointerdown = e => { if (e.button) return; Strike.wake(); $('zone').setPointerCapture(e.pointerId); point(e); };
$('zone').onpointermove = e => { if ($('zone').hasPointerCapture(e.pointerId)) point(e); };
$('zone').onpointerup = settle;

// Where each histogram bar starts: every third stop of the slider. Keep in step with BARS in convex/guesses.ts.
const BARS = STOPS.filter((_, i) => i % 3 === 0 && i < STOPS.length - 1);
// Every guess for this game, as dots where they landed. They load in the background. Without them the result still stands.
async function histogram() {
  const game = g;
  let got;
  try { got = await server.query(api.guesses.histogram, { app: game.id, player: S.player }); } catch { return; }
  if (g !== game || !all().done || !got.bars.some(x => x)) return;
  // A tall stack is thinned out, so a dot can stand for several guesses.
  const each = Math.ceil(Math.max(...got.bars) / 12), total = got.bars.reduce((a, b) => a + b);
  Strike.marks(got.bars.flatMap((x, i) => Array(Math.ceil(x / each)).fill((i * 3 + 1) / (STOPS.length - 1))));
  $('barsSaid').textContent = `Dots: ${num(total)} other ${total === 1 ? 'guess' : 'guesses'}. The red one is yours.`;
}

// Everything the result says. It's filled in before the missile flies, so its height is known, and shown when it lands.
function drawResult(r) {
  const x = all(), next = nextGame();
  $('count').replaceChildren(el('b', {}, num(r.n)), r.n === 1 ? ' review' : ' reviews', el('span', {}, r.pct == null ? 'Too few for a rating' : r.pct + '% positive'));
  $('verdict').textContent = `You guessed ${amount(x)}. ${verdict(x, r.n)}`;
  $('second').hidden = !picked(x.played);
  if (picked(x.played)) $('second').textContent = `Second guess: ${amount(x.played)}. ${verdict(x.played, r.n)}`;
  // The second click of a double-click lands here, and mustn't skip the answer.
  $('onward').replaceChildren(next ? el('button', { className: 'btn go', onclick: e => { if (e.detail < 2) open(next); } }, 'Next game') : el('p', {}, 'That was the last game in this list.'));
  answer(r);
}
const damage = r => { const t = tier(all(), r.n); shout(t.points, t.name); };
// The damage and its name, over the battlefield.
function shout(n, name, slam) {
  $('dmg').textContent = n;
  $('tier').textContent = name || 'damage';
  $('ladder').replaceChildren(...TIERS.slice().reverse().map(t => el('span', { className: t.points === n ? 'current' : t.points < n ? 'lit' : '' }, String(t.points))));
  $('big').className = '';
  void $('big').offsetWidth;
  $('big').className = slam ? 'slam' : 'pop';
}

// What's on screen. aim: the Steam page, and the strip to aim with. strike: the missile is on its way.
// result: the battlefield after it. look: the Steam page again, with the result in the strip.
let view = null;
function stage(to) {
  const open = to === 'strike' || to === 'result';
  view = to;
  $('health').textContent = to === 'strike' ? 'Closer ring · more damage' : '';
  if (to === 'strike') $('ladder').replaceChildren();
  document.body.dataset.view = to;
  $('page').inert = open;
  $('aim').inert = to !== 'aim';
  $('result').inert = to !== 'result';
  $('now').inert = to !== 'look';
}
function measure() {
  if (!view) return;
  const { left, right } = $('slider').getBoundingClientRect(), W = innerWidth, edge = Math.max(W < 700 ? 34 : 60, (W - 1200) / 2);
  $('deck').style.setProperty('--band', $('aim').offsetHeight + 'px');
  document.documentElement.style.setProperty('--strip', $('aim').offsetHeight + 56 + 'px');
  const ground = Math.max($('result').offsetHeight, $('aim').offsetHeight);
  $('deck').style.height = ground + 'px';
  document.documentElement.style.setProperty('--bar', $('bar').offsetHeight + 'px');
  Strike.place({ left: left + 22, right: right - 22, wide: [edge, W - edge], band: $('aim').offsetHeight, ground, top: $('bar').offsetHeight, hidden: $('game').hidden });
  if (view === 'aim') ridePill();
}
addEventListener('resize', () => { if (g) { Strike.size(); measure(); } });
document.fonts?.ready.then(() => measure());

// The game whose histogram is up, so changing a filter doesn't load it again.
let shown;
function drawGame() {
  const r = all().done ? S.answers[g.id] : null, was = document.body.dataset.view;
  if (r) drawResult(r); else drawSlider();
  // Nothing opens the store page before the answer is out: its reviews are on it.
  $('steam').hidden = $('buy').hidden = !r;
  $('buybox').querySelector('.price').hidden = !r && $('cost').hidden;
  if (!view) {
    stage(r ? 'result' : 'aim');
    shown = '';
    measure();
    if (r) { const [from, to] = span(all()); Strike.done({ from, to: Math.min(to, STOPS.at(-1)), count: r.n, level: TIERS.length - 1 - TIERS.indexOf(tier(all(), r.n)) }); Strike.view(true); damage(r); }
    else Strike.aiming(all().n ?? null, was === 'result');
  } else measure();
  if (r && shown !== g.id + S.player) { shown = g.id + S.player; $('barsSaid').textContent = ''; histogram(); }

  const i = LIST.indexOf(g);
  const link = (id, to) => { $(id).disabled = !to; $(id).onclick = () => open(to); };
  link('prev', LIST.slice(0, i).findLast(x => fits(x)));
  link('next', LIST.slice(i + 1).find(x => fits(x)));
  const skip = unguessed();
  $('skip').hidden = !skip;
  $('skip').onclick = () => open(skip);
}
function answer(r) {
  $('after').textContent = r.after;
  $('after').hidden = !r.after;
  // Rough rules of thumb: 30 to 50 copies per review, sold at 60% of full price on average. Before Steam's cut.
  const copies = [r.n * 30, r.n * 50], money = copies.map(c => c * g.price * .6);
  const range = ([a, b], unit = '') => r.n ? `${unit}${short(a)}–${unit}${short(b)}` : unit + '0';
  const stats = [['Copies sold', '~' + range(copies)], ...g.price ? [['Revenue', '~' + range(money, '$')]] : []];
  if (r.play != null) stats.push(['Typical playtime', r.play < 1 ? `${Math.round(r.play * 60)} min` : `${r.play < 10 ? r.play : Math.round(r.play)} hours`]);
  if (r.week != null) stats.push(['Reviews in week one', r.week + '%']);
  if (r.now != null) stats.push(['Playing on Dec 29', num(r.now)]);
  $('stats').replaceChildren(...stats.map(([label, value]) => el('div', {}, el('dt', {}, label), el('dd', {}, value))));
  $('langs').hidden = !r.langs.length;
  $('langBar').replaceChildren(...r.langs.map(({ share }) => { const part = el('i'); part.style.width = share + '%'; return part; }));
  $('langKey').textContent = 'Reviews by language: ' + r.langs.map(({ name, share }) => `${name} ${share}%`).join(', ');
}

// The damage from every game guessed. The streak is good hits in a row.
function score() {
  const all = Object.entries(S.guesses).filter(([id, x]) => x.done && picked(x) && S.answers[id]).map(([id, x]) => ({ when: x.when, got: points(x, S.answers[id].n), good: good(x, S.answers[id].n) }));
  const timed = all.filter(x => x.when).sort((a, b) => b.when - a.when), miss = timed.findIndex(x => !x.good);
  return { total: all.reduce((sum, x) => sum + x.got, 0), streak: miss < 0 ? timed.length : miss };
}

// "3 of 8 within 2.5x", plus which way you lean once there are a few misses.
function tally(pairs) {
  if (!pairs.length) return '';
  const misses = pairs.filter(([x, n]) => !good(x, n)).map(([x, n]) => off(x, n)), high = misses.filter(x => x > 1).length, low = misses.length - high;
  return `${pairs.length - misses.length} of ${pairs.length} within 2.5x` + (misses.length >= 3 && high !== low ? `, often too ${high > low ? 'high' : 'low'}` : '');
}
$('rules').textContent = `Damage by how far off you are: ${TIERS.map(t => t.limit < 2 ? `within ${Math.round(t.limit * 100 - 100)}% ${t.points}` : t.limit < Infinity ? `${t.limit}x ${t.points}` : `farther ${t.points}`).join(', ')}.`;
function row(x) {
  const kind = hasDemo(x) ? (OS !== 'windows' && x.demo?.includes(OS) ? OS_NAME[OS] : 'Windows') + ' demo' : x.price ? '$' + x.price.toFixed(2) : '';
  const b = el('button', { onclick: () => open(x) }, el('img', { src: x.art, alt: '', loading: 'lazy' }),
    el('span', {}, el('b', {}, x.name), el('small', {}, S.guesses[x.id]?.done ? 'Guessed' : kind)));
  if (x === g) b.ariaCurrent = 'true';
  return b;
}
function drawList() {
  const words = $('find').value.trim().toLowerCase(), found = games().filter(x => x.name.toLowerCase().includes(words)), top = $('list').scrollTop;
  $('list').replaceChildren(...found.map(row));
  if (!found.length) $('list').append(el('p', { className: 'soft' }, 'No games match.'));
  $('list').scrollTop = top;
}
// Every active filter, always in the same order.
function drawFilters() {
  const on = [S.free && 'Free demos', S.mac && 'Mac', S.filter !== 'all' && FILTERS[S.filter][0]].filter(Boolean);
  $('active').textContent = on.join(', ') || 'All games';
  $('change').ariaLabel = `Change filters. Now showing: ${$('active').textContent}`;
  $('free').checked = S.free;
  $('mac').checked = S.mac;
  $('filter').replaceChildren(...Object.entries(FILTERS).map(([key, [label]]) => el('button', {
    ariaPressed: String(key === S.filter),
    onclick: () => { set({ filter: key }); $('filter').querySelector('[aria-pressed=true]').focus(); }
  }, `${label} ${LIST.filter(x => fits(x, { ...S, filter: key })).length}`)));
}
function empty(text, clear) {
  $('empty').hidden = false;
  $('empty').firstChild.textContent = text;
  $('clear').hidden = !clear;
}
function draw() {
  const now = games();
  drawFilters();
  if (now.length) $('empty').hidden = true;
  else empty('No games match these filters.', true);
  $('game').hidden = $('deck').hidden = !now.length;
  if (now.length && PAGES[g.id]) drawGame();
  else { view = null; stage(null); delete document.body.dataset.view; Strike.place({ hidden: true }); }
  drawList();
  drawBar(now);
}
// Progress, damage and streak.
function drawBar(now) {
  const challenge = new URLSearchParams(location.search).has('challenge');
  document.body.classList.toggle('challenge', challenge);
  $('boss').hidden = !challenge;
  if (challenge) {
    const hp = Math.max(0, 400 - score().total);
    const used = LIST.filter(x => S.guesses[x.id]?.done).length;
    $('hpText').textContent = (hp ? (used === LIST.length ? 'Kaiju survived' : 'Kaiju') + ' · ' + hp + ' HP' : 'Kaiju defeated') + ' · ' + used + '/6 shots';
    $('hpFill').style.width = hp / 4 + '%';
    Strike.kaiju({ health: hp / 400 });
  }
  const G = S.guesses;
  const done = now.filter(x => G[x.id]?.done);
  $('progress').textContent = `Game ${now.indexOf(g) + 1} of ${now.length}, ${done.length} guessed`;
  $('tally').textContent = tally(done.map(x => [G[x.id], S.answers[x.id].n]));
  $('reset').hidden = !Object.keys(G).length;
  const { total, streak } = score();
  $('points').textContent = num(total) + ' damage';
  $('streak').textContent = streak > 1 ? `${streak} good hits in a row` : '';
}
function set(part) {
  Object.assign(S, part);
  save();
  drawFilters();
  // A filter can hide the game you're on. Move to one that fits.
  const now = games();
  if (now.length && !fits(g)) open(now.find(x => !S.guesses[x.id]?.done) ?? now[0]);
  else draw();
}

$('free').onchange = e => set({ free: e.target.checked });
$('mac').onchange = e => set({ mac: e.target.checked });
// Enter opens the first match.
$('find').onkeydown = e => { if (e.key === 'Enter' && $('find').value.trim()) $('list').querySelector('button')?.click(); };
$('find').oninput = () => { drawList(); $('list').scrollTop = 0; };
// Phones have no room for these in the bar, so they sit at the top of the games panel.
const phone = matchMedia('(max-width: 560px)'), nav = document.querySelector('nav');
const placeNav = () => phone.matches ? $('side').prepend(nav) : $('score').before(nav);
phone.addEventListener('change', placeNav);
placeNav();
$('menu').onclick = () => browse($('side').hidden);
$('change').onclick = () => { browse(false); filters($('filters').hidden); };
$('clear').onclick = () => { set(NO_FILTERS); $('change').focus(); };
document.addEventListener('click', e => { if (!e.composedPath().some(x => x.className === 'menu')) { browse(false); filters(false); } });
$('bar').onkeydown = e => {
  if (e.key !== 'Escape') return;
  if (!$('side').hidden) { browse(false); $('menu').focus(); }
  if (!$('filters').hidden) { filters(false); $('change').focus(); }
};
// One guess per game: firing it shows the answer, which came with the page.
function submit() {
  const { answer } = PAGES[g.id], { n } = all(), game = g;
  if (n == null || view !== 'aim') return;
  if (!answer) {
    $('oops').textContent = 'This game\'s answer isn\'t available. Your guess is saved in this browser.';
    $('oops').hidden = false;
    return;
  }
  const before = score().total;
  S.answers[g.id] = answer;
  S.guesses[g.id] = { n, done: true, when: Date.now(), unsent: true };
  save();
  send(g.id);
  $('v').pause();
  drawResult(answer);
  $('barsSaid').textContent = '';
  $('dmg').textContent = $('tier').textContent = '';
  stage('strike');
  measure();
  const t = tier(all(), answer.n);
  fired = performance.now();
  Strike.wake();
  Strike.fire({
    guess: n, count: answer.n, off: times(off({ n }, answer.n)), level: TIERS.length - 1 - TIERS.indexOf(t),
    say: points => shout(points, ''),
    hit() {
      if (g !== game) return;
      stage('result');
      shout(t.points, t.name, true);
      draw();
      countUp(before, score().total);
      // The result is read out once, and the next game is one press away.
      $('said').textContent = `${t.name}, ${t.points} damage. ${num(answer.n)} ${answer.n === 1 ? 'review' : 'reviews'}. ${$('verdict').textContent}`;
      ($('onward').querySelector('button') ?? $('count')).focus({ preventScroll: true });
    },
  });
}
$('fire').onclick = submit;
let fired = 0;
// Any click or key brings the missile down at once. The second click of a double-click on Fire doesn't count.
addEventListener('pointerdown', e => { if (view === 'strike') { e.preventDefault(); if (performance.now() - fired > 400) Strike.skip(); } }, true);
addEventListener('click', e => { if (view === 'strike') { e.preventDefault(); e.stopPropagation(); } }, true);
addEventListener('keydown', e => {
  if (view !== 'strike' || e.metaKey || e.ctrlKey || e.altKey) return;
  if (e.key !== 'Tab') e.preventDefault();
  if (!e.repeat && ['Enter', ' ', 'Escape'].includes(e.key)) Strike.skip();
}, true);
function countUp(from, to) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const start = performance.now(), game = g, step = now => {
    const k = g === game ? Math.min(1, Math.max(0, now - start) / 450) : 1;
    $('points').textContent = num(k < 1 ? Math.round(from + (to - from) * k) : score().total) + ' damage';
    if (k < 1) requestAnimationFrame(step);
  };
  step(start);
  $('score').classList.remove('pop');
  void $('score').offsetWidth;
  $('score').classList.add('pop');
}
// Back to the Steam page for another look, and back again.
$('look').onclick = () => {
  stage('look');
  $('now').replaceChildren(el('button', { className: 'btn go', onclick: () => { stage('result'); Strike.view(true, true); $('look').focus({ preventScroll: true }); } }, 'Back to the result'));
  $('now').style.transform = '';
  Strike.view(false, true);
  $('now').firstChild.focus({ preventScroll: true });
};
function drawMute() { $('mute').textContent = S.muted ? 'Sound off' : 'Sound on'; }
$('mute').onclick = () => { S.muted = !S.muted; save(); Strike.mute(S.muted); drawMute(); };
drawMute();
Strike.setup({ tiers: TIERS, along, muted: !!S.muted });
Strike.size();
// Holding Enter mustn't race on to the next game.
$('deck').onkeydown = e => { if (e.repeat) e.preventDefault(); };
// Stores a finished guess in Convex, out of the way. If that fails, the next visit tries again.
async function send(id) {
  const x = S.guesses[id];
  try {
    await server.mutation(api.guesses.save, { player: S.player, app: id, reviews: x.n });
  } catch { return; }
  delete x.unsent;
  save();
}
let armed;
$('reset').onclick = () => {
  if (!armed) {
    $('reset').textContent = 'Click again to clear';
    armed = setTimeout(() => { armed = 0; $('reset').textContent = 'Clear guesses'; }, 4000);
    return;
  }
  clearTimeout(armed); armed = 0;
  $('reset').textContent = 'Clear guesses';
  S.guesses = {};
  S.answers = {};
  // A new player id, so the same games can be guessed afresh.
  S.player = crypto.randomUUID?.() ?? S.player;
  save();
  open(g);
};
addEventListener('hashchange', () => { const x = LIST.find(y => y.id === location.hash.slice(1)); if (x && x !== g) visit(x); });
// A link to a game always opens it, even if it means showing games without demos.
function visit(x) { if (!fits(x)) Object.assign(S, NO_FILTERS); open(x); }

function fail() {
  $('game').hidden = true;
  empty('Couldn\'t load the games. Refresh to try again.', false);
}
(async () => {
  try {
    for (let cursor = null, done = false; !done;) {
      const got = await server.query(api.games.list, { paginationOpts: { numItems: 1000, cursor } });
      LIST.push(...got.page.map(({ app, ...x }) => ({ id: app, ...x })));
      cursor = got.continueCursor;
      done = got.isDone;
    }
  } catch { return fail(); }
  if (!LIST.length) return fail();
  // A save from an older version can lack an answer. The game can be guessed again.
  for (const [id, x] of Object.entries(S.guesses)) if (x.done && !S.answers[id]) delete x.done;
  for (const [id, x] of Object.entries(S.guesses)) if (x.done && x.unsent && x.n != null) send(id);
  const linked = LIST.find(x => x.id === location.hash.slice(1));
  if (linked) visit(linked);
  else open(games().find(x => x.id === S.at) ?? games().find(x => !S.guesses[x.id]?.done) ?? games()[0] ?? LIST[0]);
})();
