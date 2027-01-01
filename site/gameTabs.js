import { $, el } from './dom.js';
import { play, total, points, outcomes } from './state.js';
import { outcome } from './rules.js';
import { answered } from './save.js';

export function gameTabs(open) {
  const { g, i, drafts } = play.run;
  const tabs = $('gameTabs');
  tabs.replaceChildren();
  for (const [index, game] of play.games.entries()) {
    const current = index === i;
    const score = g[index] == null ? null : outcome(g[index], game.count);
    const tab = el('button', '', index + 1);
    const state = score ? score.pts + ' points' : drafts[index] ? 'unfinished' : 'unanswered';
    tab.ariaLabel = 'Game ' + (index + 1) + ', ' + game.name + ', ' + state;
    if (current) tab.setAttribute('aria-current', 'step');
    if (score) {
      tab.dataset.tier = score.tier;
      tab.setAttribute('aria-disabled', 'true');
      tab.append(el('span', 'check', '✓'));
    } else if (!current && drafts[index]) {
      tab.append(el('span', 'pencil', '✎'));
    }
    const preview = el('span', 'gamePreview');
    preview.ariaHidden = 'true';
    const art = game.cover ?? game.art ?? game.shots?.[0]?.[1];
    if (art) {
      const img = el('img');
      img.alt = '';
      img.onerror = () => img.remove();
      const load = () => { if (!img.src) img.src = art; };
      tab.onpointerenter = tab.onfocus = load;
      preview.append(img);
    }
    preview.append(game.name);
    if (score) preview.append(el('b', '', '+' + score.pts + ' pts'));
    tab.append(preview);
    tab.onclick = event => {
      if (current || score || play.mode !== 'read' || play.outcome) return;
      drafts[i] = { guess: play.guess, scroll: $('folder').scrollTop };
      play.run.i = index;
      open();
      if (!event.detail) tabs.children[index].focus({ preventScroll: true });
    };
    tabs.append(tab);
  }
  if (play.archived && !play.free && !play.rival) tabs.append(el('strong', '', '#' + play.day.number));
  if (play.rival && answered(g) === 5) {
    const needed = points(outcomes(play.rival.guesses)) - total() + 1;
    if (needed > 0 && needed <= 101)
      tabs.append(el('strong', '', needed === 101 ? '100 to tie' : needed + ' to win'));
  }
}
