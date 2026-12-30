import { called, outcomes, play, points, saved, setMode } from './state.js';
import { layout, reset } from './layout.js';
import { $, el } from './dom.js';
import { TIERS, encode, num } from './rules.js';
import { untilMidnight } from './home.js';
import { playAgain } from './free.js';
import { World } from './world/world.js';

const PAGE = 'https://www.flopcast.io/';

export function recap() {
  const my = ++play.token;
  reset();
  setMode('recap');
  play.guess = null;
  const g = play.run.g,
    o = outcomes(g),
    sum = points(o),
    n = called(o),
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
    const r = el('div', 'row'),
      im = new Image(),
      t = el('div'),
      x = o[i];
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
    $('sr').textContent = `${sum} points out of 600. You called ${n} of 6 launches.`;
    return;
  }
  // the dare
  const box = el('div', 'dareBox'),
    jack = o.some(x => x.jackpot);
  const open = el('button', 'go', them ? 'Challenge back' : 'Challenge a friend');
  box.append(open);
  R0.append(box);
  open.onclick = () => {
    open.remove();
    const l = el('label', '', 'Your name'),
      inp = el('input'),
      pre = el('p', 'note'),
      copy = el('button', 'go', 'Copy the dare');
    inp.id = 'dareName';
    inp.maxLength = 14;
    inp.placeholder = 'Optional';
    inp.autocomplete = 'given-name';
    l.append(inp);
    const nmv = () =>
        inp.value
          .normalize('NFD')
          .replace(/[^A-Za-z0-9]/g, '')
          .slice(0, 14),
      code = () => encode(play.day.number, g, nmv()),
      text = () =>
        `Flopcast: ${sum}/600. Beat that.\n${o.map(x => TIERS[x.tier][3]).join('')}${jack ? '\n★ Exact hit' : ''}\n${PAGE}#${code()}`,
      draw = () => (pre.textContent = text());
    inp.oninput = draw;
    draw();
    copy.onclick = async () => {
      try {
        await navigator.clipboard.writeText(text());
        copy.textContent = 'Copied. Now go and gloat.';
      } catch {
        const r = document.createRange();
        r.selectNodeContents(pre);
        getSelection().removeAllRanges();
        getSelection().addRange(r);
        copy.textContent = 'Selected. Press copy.';
      }
    };
    box.append(l, pre, copy);
    inp.focus();
  };
  const keep = el('button', 'go', 'Keep playing');
  keep.id = 'keepPlaying';
  keep.setAttribute('aria-haspopup', 'dialog');
  keep.setAttribute('aria-controls', 'filters');
  keep.onclick = () => $('freeplay').click();
  R0.append(keep);
  if (saved.exact.length) R0.append(el('p', 'star', `★ ${saved.exact.length} exact hit${saved.exact.length > 1 ? 's' : ''}`));
  const f = el('div', 'foot');
  f.append(el('b', '', `New games in ${untilMidnight()}`), el('p', '', 'Not affiliated with Valve or Steam.'));
  R0.append(f);
  layout();
  World.live(false);
  $('sr').textContent = `${sum} points out of 600. You called ${n} of 6 launches.`;
}
