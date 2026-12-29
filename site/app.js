// The Steam extension's guessing game as a page of its own.
// Games and answers live in Convex. An answer only arrives once a guess has been handed in.
const $ = id => document.getElementById(id);
// Each step: lowest value, label.
const COUNT_STEPS = [[0, '<10'], [10, '10–29'], [30, '30–99'], [100, '100–299'], [300, '300–999'], [1000, '1k–3k'], [3000, '3k+']];
const RATE_STEPS = [[0, '<70%'], [70, '70–79%'], [80, '80–89%'], [90, '90–94%'], [95, '95%+']];
const FILTERS = { all: ['All', () => true], solo: ['Single-player', g => g.solo], coop: ['Co-op', g => g.coop] };
const OS = /Mac/.test(navigator.platform) ? 'mac' : /Linux/.test(navigator.platform) ? 'linux' : 'windows';
const OS_NAME = { windows: 'Windows', mac: 'Mac', linux: 'Linux' };
const step = (table, value) => table.findLastIndex(([min]) => value >= min);
const num = n => n.toLocaleString('en-US');
const short = n => { const v = +n.toPrecision(2); return v >= 1e6 ? v / 1e6 + 'M' : v >= 1e3 ? v / 1e3 + 'k' : num(v); };
const el = (tag, props = {}, ...kids) => { const e = Object.assign(document.createElement(tag), props); e.append(...kids); return e; };

// guesses[id] = { count, rate, why, played: { count, rate, why }, done }
const KEY = 'hit-or-flop-site';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) ?? {}; } catch { return {}; } };
// answers[id] = what the server said when that game was revealed.
const S = { filter: 'all', free: true, mac: false, guesses: {}, answers: {}, ...load() };
S.player ??= crypto.randomUUID?.() ?? '10000000-1000-4000-8000-100000000000'.replace(/[018]/g, c => (c ^ crypto.getRandomValues(new Uint8Array(1))[0] & 15 >> c / 4).toString(16));
const server = new convex.ConvexHttpClient(CONVEX_URL), api = convex.anyApi;
if (!FILTERS[S.filter]) S.filter = 'all';
const save = () => { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* private window: guesses last until it closes */ } };

let LIST = [];
const PAGES = {};
const started = x => x?.count != null || x?.rate != null;
// Steam gives no rating below 10 reviews, so guessing "<10" needs no rating.
const missing = x => x?.count == null ? (x?.rate == null ? 2 : 1) : x.count > 0 && x.rate == null ? 1 : 0;
const hasDemo = g => !!g.demo;
// With both switches on, the demo itself has to run on Mac.
const fits = (g, s = S) => FILTERS[s.filter][1](g) && (!s.free || hasDemo(g))
  && (!s.mac || (s.free ? !!g.demo?.includes('mac') : g.mac));
const games = () => LIST.filter(g => fits(g));

let g, stage, hls, busy;
const all = () => S.guesses[g.id] ?? {};
const guess = () => (stage === 'played' ? all().played : all()) ?? {};
const change = part => {
  S.guesses[g.id] = stage === 'played' ? { ...all(), played: { ...all().played, ...part } } : { ...all(), ...part };
  save();
};
function unguessed() {
  const i = LIST.indexOf(g);
  return [...LIST.slice(i + 1), ...LIST.slice(0, Math.max(i, 0))].find(x => fits(x) && missing(S.guesses[x.id]));
}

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
  // Start on the second guess once the first is made: you've probably been off playing.
  stage = !missing(all()) && (!all().done || started(all().played)) ? 'played' : 'before';
  history.replaceState(null, '', '#' + g.id);
  document.title = g.name + ' · Hit or flop';
  browse(false);
  $('panel').classList.remove('fresh');
  $('oops').hidden = true;
  $('why').value = guess().why ?? '';
  trailer(p);
  $('name').textContent = g.name;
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
  $('facts').replaceChildren(...[['Release date', p.out], ['Developer', p.dev], ['Publisher', p.pub]]
    .filter(x => x[1]).flatMap(([k, v]) => [el('dt', {}, k), el('dd', {}, v)]));
  $('tags').replaceChildren(...p.genres.map(x => el('span', {}, x)));
  $('features').replaceChildren(...p.features.map(x => el('li', {}, x)));
  $('features').hidden = !p.features.length;
  // Steam opens its own install window, so the store page and its reviews never appear.
  $('demobox').hidden = !p.demo;
  $('demo').href = 'steam://install/' + p.demo;
  $('demoname').textContent = `Download ${g.name} Demo`;
  $('buyname').textContent = `Buy ${g.name}`;
  $('cost').textContent = g.price ? '$' + g.price : 'Free';
  $('buy').href = `https://store.steampowered.com/app/${g.id}/`;
  draw();
  scrollTo(0, 0);
  // Have the next game ready.
  const next = unguessed();
  if (next) fetchPage(next.id).catch(() => {});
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
function settings(on) { $('settings').hidden = !on; $('gear').ariaExpanded = String(on); }
function browse(on) {
  if (on) settings(false);
  $('side').hidden = !on;
  $('menu').ariaExpanded = String(on);
  if (on) { $('list').querySelector('[aria-current]')?.scrollIntoView({ block: 'center' }); $('find').focus({ preventScroll: true }); }
}
function getting() {
  const runs = g.demo ?? ['windows'];
  if (/Android|iPhone|iPad/.test(navigator.userAgent)) $('demonote').textContent = 'Open this page on a computer with Steam to install the demo.';
  else $('demonote').replaceChildren((runs.includes(OS) ? 'Opens the Steam app.' : `Runs on ${runs.map(x => OS_NAME[x]).join(' and ')} only.`) + ' Don\'t have Steam? ',
    el('a', { href: 'https://store.steampowered.com/about/', target: '_blank', rel: 'noreferrer' }, 'Get it here'), '.');
  $('buynote').textContent = all().done ? '' : 'Steam\'s page shows the reviews, so guess first.';
}

const verdict = (pick, answer) => pick === answer ? 'Right!'
  : `${Math.abs(pick - answer)} step${Math.abs(pick - answer) > 1 ? 's' : ''} too ${pick > answer ? 'high' : 'low'}`;
function options(box, table, answer, locked) {
  const mine = guess(), done = all().done;
  $(box).replaceChildren(...table.map(([, label], i) => {
    const bar = el('i'), b = el('button', { disabled: locked }, bar, label);
    // Popularity bars climb; rating bars stay level.
    bar.style.setProperty('--h', box === 'count' ? 12 + i * 8 + 'px' : '34px');
    if (done) {
      b.classList.toggle('right', i === answer);
      b.classList.toggle('mine', i === mine[box]);
      b.ariaLabel = label + (i === answer ? ', correct answer' : '') + (i === mine[box] ? ', your guess' : '');
    } else {
      b.ariaPressed = String(i === mine[box]);
      b.onclick = () => {
        change(box === 'count' && i === 0 ? { count: 0, rate: null } : { [box]: i });
        draw();
        $(box).children[i].focus();
      };
    }
    return b;
  }));
  const says = $(box + 'Says');
  says.textContent = done
    ? (answer == null ? 'Too few to rate' : mine[box] == null ? 'No guess' : verdict(mine[box], answer))
    : box === 'rate' && mine.count === 0 ? 'No rating under 10 reviews' : '';
  says.className = done && answer != null && mine[box] === answer ? 'hit' : '';
}

function drawGame() {
  const p = PAGES[g.id], a = all(), mine = guess(), done = !!a.done, r = done ? S.answers[g.id] : null;
  getting();
  $('clues').replaceChildren(...[p.marketing, p.earlier && 'Earlier games: ' + p.earlier].filter(Boolean).map(t => el('p', {}, t)));
  $('before').ariaPressed = String(stage === 'before');
  $('played').ariaPressed = String(stage === 'played');
  $('played').disabled = missing(a) > 0 || (done && !started(a.played));
  // The first guess locks once the second begins, so playing can't change it.
  const locked = busy || done || (stage === 'before' && started(a.played));
  const rate = r?.pct == null ? null : step(RATE_STEPS, r.pct);
  options('count', COUNT_STEPS, r && step(COUNT_STEPS, r.n), locked);
  options('rate', RATE_STEPS, rate, locked || mine.count === 0);
  $('guess').hidden = done;
  $('ans').hidden = $('big').hidden = !done;
  $('tip').hidden = done || missing(a) > 0 || started(a.played);
  $('tip').replaceChildren(...stage === 'played' ? ['Second guess: what do you think now that you\'ve played it?'] : ['First guess saved. ',
    hasDemo(g) ? 'Play the demo, then ' : 'Play it, then ', el('button', { onclick: () => pick('played') }, 'guess again'), ', or reveal now.']);
  const left = missing(a) || (started(a.played) ? missing(a.played) : 0);
  $('reveal').disabled = left > 0 || !!busy;
  $('reveal').textContent = left ? `Pick ${left} more` : 'Fire missile';
  if (done) answer(r, rate, mine);

  const now = games(), i = LIST.indexOf(g), n = now.indexOf(g);
  const link = (id, to) => { $(id).disabled = !to; $(id).onclick = () => open(to); };
  link('prev', LIST.slice(0, i).findLast(x => fits(x)));
  link('next', LIST.slice(i + 1).find(x => fits(x)));
  $('place').textContent = `${n + 1} of ${now.length}`;
  const skip = unguessed();
  $('skip').hidden = !skip;
  $('skip').onclick = () => open(skip);
}
function answer(r, rate, mine) {
  $('big').textContent = rate == null ? (r.n === 1 ? '1 review' : `${r.n || 'No'} reviews`) : `${num(r.n)} reviews, ${r.pct}% positive`;
  $('after').textContent = r.after;
  $('after').hidden = !r.after;
  // Rough rules of thumb: 30 to 50 copies per review, sold at 60% of full price on average. Before Steam's cut.
  const copies = [r.n * 30, r.n * 50], money = copies.map(c => c * g.price * .6);
  const range = ([a, b], unit = '') => r.n ? `${unit}${short(a)}–${unit}${short(b)}` : unit + '0';
  const stats = [['Copies sold', '~' + range(copies)], ['Revenue', '~' + range(money, '$')]];
  if (r.play != null) stats.push(['Typical playtime', r.play < 1 ? `${Math.round(r.play * 60)} min` : `${r.play < 10 ? r.play : Math.round(r.play)} hours`]);
  if (r.week != null) stats.push(['Reviews in week one', r.week + '%']);
  if (r.now != null) stats.push(['Playing on Dec 29', num(r.now)]);
  $('stats').replaceChildren(...stats.map(([label, value]) => el('div', {}, el('b', {}, value), label)));
  $('langs').hidden = !r.langs.length;
  $('langBar').replaceChildren(...r.langs.map(({ share }) => { const part = el('i'); part.style.width = share + '%'; return part; }));
  $('langKey').replaceChildren(...r.langs.map(({ name, share }) => el('span', {}, el('i'), `${name} ${share}%`)));
  $('mine').textContent = mine.why ? 'Your reasoning: ' + mine.why : '';
  $('mine').hidden = !mine.why;
}

// "3/8" for each question, plus which way you lean once there are a few misses.
function tally(label, pairs) {
  if (!pairs.length) return '';
  const counts = pairs.map(([x, y]) => x.count - step(COUNT_STEPS, S.answers[y.id].n));
  const rates = pairs.filter(([x, y]) => x.rate != null && S.answers[y.id].pct != null).map(([x, y]) => x.rate - step(RATE_STEPS, S.answers[y.id].pct));
  const right = d => `${d.filter(x => !x).length}/${d.length}`;
  const high = counts.filter(d => d > 0).length, low = counts.filter(d => d < 0).length;
  return `${label}: popularity ${right(counts)}${rates.length ? `, rating ${right(rates)}` : ''}`
    + (high + low >= 3 && high !== low ? `, often too ${high > low ? 'high' : 'low'}` : '');
}
function row(x) {
  const mine = S.guesses[x.id], state = mine?.done ? 'Revealed' : !started(mine) ? '' : missing(mine) ? 'Started' : 'Guessed';
  const kind = hasDemo(x) ? (OS !== 'windows' && x.demo?.includes(OS) ? OS_NAME[OS] : 'Windows') + ' demo' : x.price ? '$' + x.price : 'Free';
  const b = el('button', { onclick: () => open(x) }, el('img', { src: x.art, alt: '', loading: 'lazy' }),
    el('span', {}, el('b', {}, x.name), el('small', { className: mine?.done ? 'done' : '' }, state || kind)));
  if (x === g) b.ariaCurrent = 'true';
  return b;
}
function drawList() {
  const words = $('find').value.trim().toLowerCase(), found = games().filter(x => x.name.toLowerCase().includes(words)), top = $('list').scrollTop;
  $('list').replaceChildren(...found.map(row));
  if (!found.length) $('list').append(el('p', { className: 'soft' }, 'No games match.'));
  $('list').scrollTop = top;
}
function draw() {
  Strike.status(S.battle);
  const now = games(), G = S.guesses;
  $('empty').hidden = now.length > 0;
  $('game').hidden = !now.length;
  if (now.length && PAGES[g.id]) drawGame();
  drawList();
  $('free').checked = S.free;
  $('mac').checked = S.mac;
  $('filter').replaceChildren(...Object.entries(FILTERS).map(([key, [label]]) => el('button', {
    ariaPressed: String(key === S.filter),
    onclick: () => { set({ filter: key }); $('filter').querySelector('[aria-pressed=true]').focus(); }
  }, `${label} ${LIST.filter(x => fits(x, { ...S, filter: key })).length}`)));
  const done = now.filter(x => G[x.id]?.done);
  $('progress').textContent = `${done.length} of ${now.length} revealed`;
  const second = done.filter(x => started(G[x.id].played));
  $('score').textContent = [tally(second.length ? 'Before playing' : 'Right', done.map(x => [G[x.id], x])),
    tally('After playing', second.map(x => [G[x.id].played, x]))].filter(Boolean).join('\n');
  $('reset').hidden = !Object.keys(G).length;
}
function set(part) {
  Object.assign(S, part);
  save();
  // A filter can hide the game you're on. Move to one that fits.
  const now = games();
  if (now.length && !fits(g)) open(now.find(x => missing(S.guesses[x.id])) ?? now[0]);
  else draw();
}

$('free').onchange = e => set({ free: e.target.checked });
$('mac').onchange = e => set({ mac: e.target.checked });
// Enter opens the first match.
$('find').onkeydown = e => { if (e.key === 'Enter' && $('find').value.trim()) $('list').querySelector('button')?.click(); };
$('find').oninput = () => { drawList(); $('list').scrollTop = 0; };
$('menu').onclick = () => browse($('side').hidden);
$('gear').onclick = () => { browse(false); settings($('settings').hidden); };
document.addEventListener('click', e => { if (!e.composedPath().includes($('bar'))) { browse(false); settings(false); } });
$('bar').onkeydown = e => {
  if (e.key !== 'Escape') return;
  if (!$('side').hidden) { browse(false); $('menu').focus(); }
  if (!$('settings').hidden) { settings(false); $('gear').focus(); }
};
function pick(s) { stage = s; $('why').value = guess().why ?? ''; draw(); }
for (const s of ['before', 'played']) $(s).onclick = () => { pick(s); $(s).focus(); };
$('why').oninput = e => change({ why: e.target.value });
$('reveal').onclick = async () => {
  const game = g, a = all(), played = started(a.played) ? { count: a.played.count, rate: a.played.rate ?? null } : null;
  if (busy || a.done) return;
  busy = true;
  $('v').pause();
  Strike.start(COUNT_STEPS[(played ?? a).count][1], S.battle, (played ?? a).count);
  $('reveal').disabled = true;
  $('oops').hidden = true;
  try {
    S.answers[game.id] = await server.mutation(api.guesses.reveal, { player: S.player, app: game.id, count: a.count, rate: a.rate ?? null, played });
    S.guesses[game.id] = { ...a, done: true };
    const actual = S.answers[game.id].n;
    S.battle = Strike.score(S.battle, (played ?? a).count, step(COUNT_STEPS, actual));
    save();
  } catch {
    Strike.close();
    if (g === game) { $('oops').textContent = 'Couldn\'t get the answer. Your guess is saved, so try again.'; $('oops').hidden = false; }
    return;
  } finally {
    busy = false;
    if (g === game) $('reveal').disabled = false;
  }
  await Strike.resolve(S.battle, S.answers[game.id].n);
  if (g !== game) return draw();
  $('panel').classList.add('fresh');
  if (!played) stage = 'before';
  draw();
  $('big').focus({ preventScroll: true });
  $('panel').scrollIntoView({ block: 'nearest' });
};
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
  delete S.battle;
  // A new player id, so the same games can be guessed afresh.
  S.player = crypto.randomUUID?.() ?? S.player;
  save();
  open(g);
};
addEventListener('hashchange', () => { const x = LIST.find(y => y.id === location.hash.slice(1)); if (x && x !== g) visit(x); });
// A link to a game always opens it, even if it means showing games without demos.
function visit(x) { if (!fits(x)) Object.assign(S, { free: false, mac: false, filter: 'all' }); open(x); }

function fail() {
  $('game').hidden = true;
  $('empty').hidden = false;
  $('empty').textContent = 'Couldn\'t load the games. Refresh to try again.';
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
  // An answer can go missing if the page closed mid-reveal. The game goes back to unrevealed.
  for (const [id, x] of Object.entries(S.guesses)) if (x.done && !S.answers[id]) delete x.done;
  const linked = LIST.find(x => x.id === location.hash.slice(1));
  if (linked) visit(linked);
  else open(games().find(x => x.id === S.at) ?? games().find(x => missing(S.guesses[x.id])) ?? games()[0] ?? LIST[0]);
})();
