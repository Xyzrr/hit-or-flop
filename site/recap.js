import { openDetails } from './details.js';
import { curve } from './distribution.js';
import { Data } from './data.js';
import { outcomes, play, points, saved, setMode } from './state.js';
import { layout, reset } from './layout.js';
import { $, el } from './dom.js';
import { TIERS, encode, estimate, num } from './rules.js';
import { untilMidnight } from './home.js';
import { playAgain } from './free.js';
import { World } from './world/world.js';

const PAGE = 'https://www.flopcast.io/';

export function recap() {
  play.token++;
  reset();
  setMode('recap');
  play.guess = null;
  const g = play.run.g,
    o = outcomes(g),
    sum = points(o),
    R0 = $('recap'),
    them = !play.free && play.rival && outcomes(play.rival.guesses),
    nm = play.rival?.name || 'Your friend';
  R0.innerHTML = '';
  R0.hidden = false;
  R0.scrollTop = 0;
  if (them) {
    const t = points(them),
      win = sum > t,
      tie = sum === t;
    R0.append(el('h1', '', tie ? 'A dead heat.' : win ? 'You win.' : `${nm} wins.`));
    const d = el('div', 'duel');
    for (const [who, v, w] of [
      ['You', sum, win],
      ['and', null],
      [nm, t, !win && !tie],
    ]) {
      if (v == null) {
        d.append(el('span', '', 'to'));
        continue;
      }
      const c = el('div', w ? 'win' : '');
      c.append(el('b', '', v), el('span', '', who));
      d.append(c);
    }
    R0.append(d);
  } else {
    const t = el('h1', 'sum', num(sum));
    t.append(el('small', '', ' / 600'));
    R0.append(t);
  }
  const key = el('div', 'nums key');
  key.append(el('b', '', 'Actual reviews'), el('i', '', 'Your guess'));
  R0.append(key);
  play.games.forEach((G, i) => {
    const r = el('button', 'row'),
      im = new Image(),
      t = el('span'),
      x = o[i];
    r.setAttribute('aria-haspopup', 'dialog');
    r.onclick = () => openDetails(i, o, them);
    im.src = G.art;
    im.alt = '';
    const q = el('small', 'nums');
    q.append(el('b', '', num(x.count)), el('i', '', num(x.guess)));
    q.ariaLabel = `${num(x.count)} reviews. You said ${num(x.guess)}.`;
    t.append(el('b', '', G.name), q);
    if (x.jackpot) t.append(el('small', 'star', '★ Exact'));
    const e = el('em'), award = el('strong', '', '+' + x.pts);
    award.dataset.tier = x.tier;
    e.append(award);
    if (them) e.append(el('span', 'their', `${nm.slice(0, 12)} +${them[i].pts}`));
    r.append(im, t, e);
    R0.append(r);
  });
  if (play.free) {
    const again = el('button', 'go', 'Play another six'), change = el('button', 'link', 'Change filters');
    again.id = 'again';
    change.id = 'changeFilters';
    again.onclick = () => playAgain();
    change.onclick = () => $('freeplay').click();
    R0.append(again, change);
    layout();
    World.live(false);
    $('sr').textContent = `${sum} points out of 600.`;
    return;
  }
  const box = el('div', 'dareBox');
  const copy = el('button', 'go', 'Copy result');
  copy.id = 'copyResult';
  const share = el('button', 'go', 'Share…');
  share.id = 'shareResult';
  const grid = o.map(x => x.jackpot ? '⭐' : TIERS[x.tier][3]).join('');
  const url = `${PAGE}?day=${play.day.day}#${encode(play.day.number, g)}`;
  const text = `Flopcast #${play.day.number} 🎟️\n${sum}/600\n${grid}\n${url}`;
  const preview = el('p', 'note', text);
  preview.hidden = true;
  const status = el('span', 'shareStatus');
  status.role = 'status';
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(text);
      preview.hidden = true;
      status.textContent = 'Result and challenge link copied';
    } catch {
      preview.hidden = false;
      getSelection().selectAllChildren(preview);
      status.textContent = 'Copy the selected result';
    }
  };
  share.onclick = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    copy.click();
  };
  box.append(copy, share, status, preview);
  const summary = el('p', 'dailySummary', `Daily #${play.day.number}` +
    (!play.archived && saved.streak ? ` · ${saved.streak}-day streak` : ''));
  const chart = curve(sum, estimate(play.games.map(game => game.facts.guesses)), true);
  key.before(summary, chart, box);
  Data.scores(play.day.day, saved.player).then(bins => {
    if (chart.isConnected && bins) chart.replaceWith(curve(sum, bins));
  }).catch(() => {});
  const keep = el('button', 'go', 'Keep playing');
  keep.id = 'keepPlaying';
  keep.setAttribute('aria-haspopup', 'dialog');
  keep.setAttribute('aria-controls', 'filters');
  keep.onclick = () => $('freeplay').click();
  if (play.archived) {
    keep.removeAttribute('aria-haspopup');
    keep.removeAttribute('aria-controls');
    keep.textContent = 'Play today’s Daily';
    keep.onclick = () => $('daily').click();
  }
  key.before(keep);
  if (saved.exact.length) R0.append(el('p', 'star', `★ ${saved.exact.length} exact hit${saved.exact.length > 1 ? 's' : ''}`));
  const f = el('div', 'foot');
  f.append(el('b', '', `${play.archived ? 'Past challenge · ' + play.day.day : 'New games in ' + untilMidnight()}`), el('p', '', 'Not affiliated with Valve or Steam.'));
  R0.append(f);
  layout();
  World.live(false);
  $('sr').textContent = `${sum} points out of 600.`;
}
