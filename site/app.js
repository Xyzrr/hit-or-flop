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
// Today's six, the same for everyone: { day, number, games }. They're kept out of LIST until the day is over everywhere.
let DAY;
let daily = true; // the daily, or free play
const PAGES = {};
const picked = x => x?.n != null || x?.count != null;
const hasDemo = g => !!g.demo;
// With both switches on, the demo itself has to run on Mac.
const fits = (g, s = S) => daily || FILTERS[s.filter][1](g) && (!s.free || hasDemo(g))
  && (!s.mac || (s.free ? !!g.demo?.includes('mac') : g.mac));
const pool = () => daily ? DAY.games : LIST;
const games = () => pool().filter(g => fits(g));

let g, hls;
const all = () => S.guesses[g.id] ?? {};
function unguessed() {
  const from = pool(), i = from.indexOf(g);
  return [...from.slice(i + 1), ...from.slice(0, Math.max(i, 0))].find(x => fits(x) && !S.guesses[x.id]?.done);
}
// Where Next game leads after an answer: the next unguessed game, or simply the next one once all are guessed.
// The daily ends with the score instead.
const nextGame = () => unguessed() ?? (daily ? undefined : LIST.slice(LIST.indexOf(g) + 1).find(x => fits(x)));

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
  const was = daily;
  let p;
  try { p = await fetchPage(game.id); } catch { p = null; }
  // Another game was opened while this one loaded, or the daily was left.
  if (g !== game || daily !== was) return;
  if (!p) return fail();
  $('results').hidden = true;
  if (!daily) S.at = g.id;
  save();
  // The daily has no address per game, so a copied link doesn't skip ahead or give a game away.
  history.replaceState(null, '', daily ? location.pathname + location.search : '#' + g.id);
  document.title = g.name + ' · Hit or flop';
  browse(false);
  $('said').textContent = '';
  $('oops').hidden = true;
  trailer(p);
  $('name').textContent = g.name;
  $('steam').href = `https://store.steampowered.com/app/${g.id}/`;
  $('steam').ariaLabel = `View on Steam: ${g.name} (opens in a new tab)`;
  $('pitch').textContent = p.pitch;
  $('about').textContent = p.about;
  $('more').hidden = !p.about;
  $('art').src = g.art;
  $('page').style.setProperty('--art', p.bg ? `url("${p.bg}")` : 'none');
  const views = [...p.video ? [[p.poster, null]] : [], ...p.shots];
  $('strip').replaceChildren(...views.map(([small, full], i) => el('button', {
    className: full ? '' : 'film', ariaLabel: full ? `Screenshot ${i + !p.video}` : 'Trailer', onclick: () => show(i, full)
  }, el('img', { src: small, alt: '' }))));
  if (views.length) show(0, views[0][1]);
  $('marketing').textContent = p.marketing;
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
const correct = (x, n) => times(off(x, n)) <= 1.25;
const points = (x, n) => correct(x, n) ? 100 : Math.round(100 / times(off(x, n)));
function verdict(x, n) {
  if (correct(x, n)) return 'Correct';
  const by = off(x, n), way = by > 1 ? 'too high' : 'too low', t = times(by);
  // "Times" says little next to a handful of reviews, and an old range has no exact number to compare.
  if (x.n == null) return way[0].toUpperCase() + way.slice(1);
  return Math.min(x.n, n) < 10 ? `${num(Math.abs(x.n - n))} ${way}` : `${t < 10 ? +t.toFixed(1) : num(Math.round(t))}x ${way}`;
}

// The slider and its number. Redrawn on every move, so the rest of the page stays put.
function drawSlider() {
  const { n, count } = all(), has = n != null;
  // An old range starts from its middle, but isn't a guess until the slider moves.
  const at = STOPS.indexOf(n ?? [5, 20, 60, 200, 600, 2000, 10000, 1200][count ?? 7]);
  $('slider').value = at;
  $('slider').ariaValueText = has ? `about ${num(n)} reviews` : 'no guess yet';
  $('slide').dataset.picked = has;
  $('slide').style.setProperty('--at', at / (STOPS.length - 1));
  $('now').replaceChildren(...has ? [el('b', {}, num(n)), ' reviews'] : [count == null ? 'Drag to guess' : `Drag from ${RANGES[count][1]}`]);
  $('acts').firstChild.disabled = !has;
}
function slide() {
  const n = STOPS[$('slider').value];
  if (all().n === n) return;
  S.guesses[g.id] = { ...all(), n };
  drawSlider();
  if (!matchMedia('(prefers-reduced-motion: reduce)').matches) $('now').firstChild.animate([{ transform: 'scale(1.07)' }, {}], 110);
}
$('slider').max = STOPS.length - 1;
$('slider').oninput = slide;
// Pressing the track right where the slider already is counts as a guess too.
$('slider').onpointerup = $('slider').onchange = () => { slide(); save(); drawList(); };
for (const x of document.querySelectorAll('.ticks')) x.append(...[0, 100, 1000, 10000, 250000].map(n => {
  const t = el('span', {}, short(n));
  t.style.setProperty('--at', along(n));
  return t;
}));

// The answer and the guess on the slider's own scale.
function drawScale(n, x) {
  const mark = (className, from, to = from) => {
    const m = el('i', { className });
    m.style.setProperty('--at', along(from));
    m.style.setProperty('--to', along(to));
    return m;
  };
  $('track').replaceChildren(mark(x.n == null ? 'mine range' : 'mine', ...span(x).map(y => Math.min(y, STOPS.at(-1)))), mark('right', n));
}

// Where each histogram bar starts: every third stop of the slider. Keep in step with BARS in convex/guesses.ts.
const BARS = STOPS.filter((_, i) => i % 3 === 0 && i < STOPS.length - 1);
// Every guess for this game, on the same scale. It loads in the background. Without it the scale still stands.
async function histogram() {
  const game = g, { n } = all();
  $('scale').dataset.guesses = 'none';
  let got;
  try { got = await server.query(api.guesses.histogram, { app: game.id, player: S.player }); } catch { return; }
  if (g !== game || !all().done) return;
  const bars = [...got.bars];
  if (!bars.some(x => x)) { $('scale').dataset.guesses = 'mine'; return; }
  // The server leaves this player out, so their guess counts once whether or not it has been saved yet.
  if (n != null) bars[BARS.findLastIndex(x => n >= x)]++;
  // A handful of guesses shouldn't fill the chart.
  const most = Math.max(...bars), top = Math.max(most, 4), total = bars.reduce((a, b) => a + b), i = bars.indexOf(most);
  $('bars').replaceChildren(...bars.map(x => { const b = el('i'); b.style.setProperty('--tall', x / top); return b; }));
  $('barsSaid').textContent = `${num(total)} guesses in all. The most common ${i < BARS.length - 1 ? `were from ${num(BARS[i])} to ${num(BARS[i + 1] - 1)}` : `were ${num(BARS[i])} or more`} reviews.`;
  $('scale').dataset.guesses = 'some';
}

function drawPanel(r) {
  const x = all(), done = !!r;
  $('panel').dataset.at = done ? 'done' : 'guess';
  for (const id of ['verdict', 'scale', 'ans']) $(id).hidden = !done;
  $('slide').hidden = done;
  if (!done) {
    $('ask').textContent = 'How many Steam reviews?';
    $('acts').replaceChildren(el('button', { className: 'btn', onclick: submit }, 'Submit'));
    return drawSlider();
  }
  const hit = correct(x, r.n), how = verdict(x, r.n), unit = r.n === 1 ? 'review' : 'reviews';
  const rating = r.pct == null ? 'Too few for a rating' : r.pct + '% positive';
  const said = `You guessed ${amount(x)}. ` + (x.n === r.n ? 'Spot on!' : hit ? x.n == null ? 'Correct!' : Math.max(x.n, r.n) <= Math.min(x.n, r.n) * 1.25 ? 'Correct, within 25%!' : 'Correct, close enough!' : `That's ${how[0].toLowerCase() + how.slice(1)}.`);
  const worth = `${points(x, r.n)} of 100 points`;
  $('panel').dataset.hit = hit;
  // Screen readers get the result once. The parts that move are for the eyes only.
  $('ask').replaceChildren(el('span', { className: 'sr' }, `${num(r.n)} ${unit}. ${rating}. ${said} ${worth}.`),
    el('span', { id: 'big', ariaHidden: 'true' }, num(r.n)), el('span', { id: 'unit', ariaHidden: 'true' }, unit), el('span', { id: 'pct', ariaHidden: 'true' }, rating));
  $('verdict').firstChild.textContent = said;
  $('worth').textContent = worth;
  drawScale(r.n, x);
  $('second').hidden = !picked(x.played);
  if (picked(x.played)) $('second').textContent = `Second guess: ${amount(x.played)}. ${verdict(x.played, r.n)}.`;
  const next = nextGame();
  // The second click of a double-click on Submit lands here, and mustn't skip the answer.
  $('acts').replaceChildren(next ? el('button', { className: 'btn', onclick: e => { if (e.detail < 2) open(next); } }, 'Next game')
    : daily ? el('button', { className: 'btn', onclick: e => { if (e.detail < 2) results(); } }, 'See your score')
    : el('p', {}, 'That was the last game in this list.'));
  answer(r);
}
function atPanel() {
  $('ask').focus({ preventScroll: true });
  const { top } = $('panel').getBoundingClientRect();
  if (top < 0 || top > innerHeight / 2) $('panel').scrollIntoView({ block: 'start' });
}

// The game whose histogram is up, so changing a filter doesn't load it again.
let shown;
function drawGame() {
  drawPanel(all().done ? S.answers[g.id] : null);
  if (all().done && shown !== g.id + S.player) { shown = g.id + S.player; histogram(); }
  jump();

  const i = LIST.indexOf(g);
  const link = (id, to) => { $(id).disabled = !to; $(id).onclick = () => open(to); };
  link('prev', LIST.slice(0, i).findLast(x => fits(x)));
  link('next', LIST.slice(i + 1).find(x => fits(x)));
  const skip = unguessed();
  $('skip').hidden = !skip;
  $('skip').onclick = () => open(skip);
}
// On a phone the guess can start below the first screen, so a button leads to it until it's in view.
let seen = true;
function jump() {
  $('jump').hidden = seen || !!all().done || $('game').hidden;
}
new IntersectionObserver(([e]) => { seen = e.isIntersecting; if (g) jump(); }, { rootMargin: '0px 0px -120px' }).observe($('panel'));
$('jump').onclick = () => { $('panel').scrollIntoView({ block: 'start' }); $('ask').focus({ preventScroll: true }); };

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
  $('stats').replaceChildren(...stats.flatMap(([label, value]) => [el('dt', {}, label), el('dd', {}, value)]));
  $('langs').hidden = !r.langs.length;
  $('langBar').replaceChildren(...r.langs.map(({ share }) => { const part = el('i'); part.style.width = share + '%'; return part; }));
  $('langKey').replaceChildren(...r.langs.map(({ name, share }) => el('span', {}, el('i'), `${name} ${share}%`)));
}

// Up to 100 points a game: the points are 100 divided by how many times off the guess was, and within 25% gets them all.
// Worked out from every game guessed. The streak is correct games in a row.
function score() {
  const all = Object.entries(S.guesses).filter(([id, x]) => (!daily || DAY.games.some(y => y.id === id)) && x.done && picked(x) && S.answers[id]).map(([id, x]) => ({ when: x.when, got: points(x, S.answers[id].n) }));
  const timed = all.filter(x => x.when).sort((a, b) => b.when - a.when), miss = timed.findIndex(x => x.got < 100);
  return { total: all.reduce((sum, x) => sum + x.got, 0), streak: miss < 0 ? timed.length : miss };
}

// "3 of 8 correct", plus which way you lean once there are a few misses.
function tally(pairs) {
  if (!pairs.length) return '';
  const misses = pairs.filter(([x, n]) => !correct(x, n)).map(([x, n]) => off(x, n)), high = misses.filter(x => x > 1).length, low = misses.length - high;
  return `${pairs.length - misses.length} of ${pairs.length} correct` + (misses.length >= 3 && high !== low ? `, often too ${high > low ? 'high' : 'low'}` : '');
}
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
  if (daily) return drawDaily();
  const now = games();
  drawFilters();
  if (now.length) $('empty').hidden = true;
  else empty('No games match these filters.', true);
  $('game').hidden = !now.length;
  if (now.length && PAGES[g.id]) drawGame();
  drawList();
  drawBar(now);
}
// Progress, points and streak.
function drawBar(now) {
  const G = S.guesses;
  const done = now.filter(x => G[x.id]?.done);
  $('progress').textContent = `Game ${now.indexOf(g) + 1} of ${now.length}, ${done.length} guessed`;
  $('tally').textContent = tally(done.map(x => [G[x.id], S.answers[x.id].n]));
  $('reset').hidden = !Object.keys(G).length;
  const { total, streak } = score();
  $('points').textContent = num(total) + ' points';
  $('streak').textContent = streak > 1 ? `${streak} in a row` : '';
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
// One guess per game: submitting it shows the answer, which came with the page.
function submit() {
  const { answer } = PAGES[g.id], { n } = all();
  if (n == null) return;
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
  draw();
  atPanel();
  // The result is read out once, and the next game is one press away.
  $('said').textContent = $('ask').querySelector('.sr').textContent;
  $('acts').querySelector('button')?.focus({ preventScroll: true });
  celebrate(answer.n, before);
}
// A beat, the count rolls up while its marker runs along the scale, the rating lands, then the verdict and the points.
// About 1.5 seconds, 2 for a correct guess. Any click or key ends it.
function celebrate(n, before) {
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const big = $('big'), total = $('points').textContent, start = performance.now(), panel = $('panel');
  let frame, landed;
  const land = () => { if (landed) return; landed = true; $('points').textContent = total; if (score().total > before) $('score').classList.add('pop'); };
  const roll = now => {
    const t = Math.min(1, Math.max(0, now - start - 150) / 650);
    big.textContent = num(Math.round(n * (1 - (1 - t) ** 4)));
    if (now - start > 1100) land();
    if (!landed) frame = requestAnimationFrame(roll);
  };
  const end = () => {
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    big.textContent = num(n);
    land();
    panel.classList.remove('reveal');
    for (const x of ['pointerdown', 'keydown']) removeEventListener(x, end, true);
  };
  const timer = setTimeout(end, panel.dataset.hit === 'true' ? 1950 : 1450);
  for (const x of ['pointerdown', 'keydown']) addEventListener(x, end, true);
  $('points').textContent = num(before) + ' points';
  $('score').classList.remove('pop');
  panel.classList.add('reveal');
  roll(start);
}
// Holding Enter mustn't race on to the next game.
$('acts').onkeydown = e => { if (e.repeat) e.preventDefault(); };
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
  // Today's daily stays, so it can't be cleared by accident and played twice.
  const keep = x => Object.fromEntries(Object.entries(x).filter(([id]) => DAY?.games.some(y => y.id === id)));
  S.guesses = keep(S.guesses);
  S.answers = keep(S.answers);
  // A new player id, so the same games can be guessed afresh.
  S.player = crypto.randomUUID?.() ?? S.player;
  save();
  open(g);
};
// The daily. Everyone's day starts at their own midnight, so a set never changes in the middle of an evening.
const today = () => { const d = new Date(); return [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-'); };
const played = x => !!S.guesses[x.id]?.done;
const earned = x => points(S.guesses[x.id], S.answers[x.id].n);
function drawDaily() {
  const next = DAY.games.find(x => !played(x)), left = DAY.games.filter(x => !played(x)).length, open6 = $('results').hidden;
  $('empty').hidden = true;
  $('game').hidden = !open6;
  if (open6 && PAGES[g.id]) drawGame();
  // Played games can be looked at again. The rest come in order.
  $('six').replaceChildren(...DAY.games.map((x, i) => {
    const done = played(x), b = el('button', { disabled: !done && x !== next, onclick: () => open(x) }, done ? String(earned(x)) : String(i + 1));
    b.className = done ? 'played' : '';
    b.ariaLabel = `Game ${i + 1} of ${DAY.games.length}` + (done ? `, ${x.name}, ${earned(x)} points` : x === next ? ', next' : ', not open yet');
    if (open6 && x === g) b.ariaCurrent = 'step';
    return el('li', {}, b);
  }), ...left ? [] : [el('li', {}, el('button', { className: 'end', ariaCurrent: open6 ? null : 'step', onclick: results }, 'Score'))]);
  $('points').textContent = num(score().total) + ' points';
  $('streak').textContent = '';
}
let midnight;
function results() {
  const total = score().total, hits = DAY.games.filter(x => earned(x) === 100).length, stale = DAY.day !== today();
  $('v').pause();
  browse(false); filters(false);
  $('results').hidden = false;
  drawDaily();
  jump();
  document.title = `Daily ${DAY.number} · Hit or flop`;
  $('day').textContent = `Daily ${DAY.number}`;
  $('total').firstChild.textContent = num(total);
  $('total').lastElementChild.textContent = `of ${DAY.games.length * 100} points`;
  $('close').textContent = `${hits || 'None'} of ${DAY.games.length} correct`;
  $('recap').replaceChildren(...DAY.games.map(x => {
    const n = S.answers[x.id].n;
    return el('li', {}, el('button', { onclick: () => open(x) }, el('img', { src: x.art, alt: '' }),
      el('span', {}, el('b', {}, x.name), el('small', {}, `${num(n)} ${n === 1 ? 'review' : 'reviews'}. You guessed ${amount(S.guesses[x.id])}.`)), el('strong', {}, String(earned(x)))));
  }));
  $('shared').textContent = '';
  $('soon').textContent = stale ? '' : 'Six new games at midnight.';
  $('more6').textContent = stale ? 'Play today\'s six' : 'Keep going in free play';
  $('more6').onclick = stale ? startDaily : () => startFree();
  $('day').focus({ preventScroll: true });
  scrollTo(0, 0);
  clearTimeout(midnight);
  if (!stale) midnight = setTimeout(() => { if (daily && !$('results').hidden) results(); }, new Date().setHours(24, 0, 1, 0) - Date.now());
}
// One square per game, for how close each guess was. No names or numbers, so it spoils nothing.
function shareText() {
  const squares = DAY.games.map(earned).map(p => p === 100 ? '🟩' : p >= 50 ? '🟨' : p >= 25 ? '🟧' : '⬛').join('');
  const here = /^(localhost|127\.|\[::1)/.test(location.host) ? '' : '\n' + location.origin + location.pathname;
  return `Hit or flop #${DAY.number}: ${score().total}/${DAY.games.length * 100}\n${squares}${here}`;
}
$('share').onclick = async () => {
  const text = shareText();
  // Phones have a share sheet worth using. Elsewhere, copying is quicker.
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { return void await navigator.share({ text }); } catch (e) { if (e.name === 'AbortError') return; }
  }
  try { await navigator.clipboard.writeText(text); $('shared').textContent = 'Copied. Paste it anywhere.'; } catch { $('shared').textContent = text; }
};
function mode(on) {
  daily = on;
  document.body.dataset.mode = on ? 'daily' : 'free';
  $('daily').ariaPressed = String(on);
  $('freeplay').ariaPressed = String(!on);
  $('results').hidden = $('game').hidden = true;
  browse(false); filters(false);
}
async function loadDay() {
  const day = today();
  if (DAY?.day === day) return;
  const got = await server.query(api.daily.get, { day });
  DAY = got?.games.length ? { ...got, games: got.games.map(({ app, ...x }) => ({ id: app, ...x })) } : null;
}
async function startDaily() {
  mode(true);
  empty('Loading today\'s games.', false);
  try { await loadDay(); } catch { if (daily) fail(); return; }
  if (!daily) return;
  if (!DAY) { $('six').replaceChildren(); $('points').textContent = ''; empty('There\'s no daily today. Free play is open.', false); return; }
  const next = DAY.games.find(x => !played(x));
  if (next) { $('empty').hidden = true; return open(next); }
  history.replaceState(null, '', location.pathname + location.search);
  g = DAY.games.at(-1);
  results();
}
let loading;
async function loadList() {
  for (let cursor = null, done = false, got; !done; cursor = got.continueCursor, done = got.isDone) {
    got = await server.query(api.games.list, { paginationOpts: { numItems: 1000, cursor } });
    LIST.push(...got.page.map(({ app, ...x }) => ({ id: app, ...x })));
  }
  if (!LIST.length) throw new Error('No games');
}
// The full list is long, so it only loads for free play.
async function startFree(id) {
  mode(false);
  $('points').textContent = $('streak').textContent = '';
  empty('Loading games.', false);
  try { await (loading ??= loadList()); } catch { loading = null; LIST = []; if (!daily) fail(); return; }
  if (daily) return;
  const linked = LIST.find(x => x.id === id);
  // A link to a game that isn't in free play may be one of today's six.
  if (id && !linked) return startDaily();
  $('empty').hidden = true;
  if (linked) visit(linked);
  else open(games().find(x => x.id === S.at) ?? games().find(x => !played(x)) ?? games()[0] ?? LIST[0]);
}
$('daily').onclick = () => { if (!daily) startDaily(); };
$('freeplay').onclick = () => { if (daily) startFree(); };
// A tab left open overnight moves on to the new day, unless a daily is half played.
document.addEventListener('visibilitychange', () => {
  if (document.hidden || !daily || !DAY || DAY.day === today()) return;
  const n = DAY.games.filter(played).length;
  if (n === 0 || n === DAY.games.length) startDaily();
});
addEventListener('hashchange', () => { const id = location.hash.slice(1); if (id && (daily || id !== g?.id)) startFree(id); });
// A link to a game always opens it, even if it means showing games without demos.
function visit(x) { if (!fits(x)) Object.assign(S, NO_FILTERS); open(x); }

function fail() {
  $('game').hidden = true;
  empty('Couldn\'t load the games. Refresh to try again.', false);
}
// A save from an older version can lack an answer. The game can be guessed again.
for (const [id, x] of Object.entries(S.guesses)) if (x.done && !S.answers[id]) delete x.done;
for (const [id, x] of Object.entries(S.guesses)) if (x.done && x.unsent && x.n != null) send(id);
if (location.hash.length > 1) startFree(location.hash.slice(1)); else startDaily();
