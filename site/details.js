import { modal } from './navigation.js';
import { track } from './analytics.js';
import { releaseDate } from './format.js';
import { el } from './dom.js';
import { play } from './state.js';
import { num } from './rules.js';
import { drawChart } from './result.js';
import { showFacts } from './facts.js';
import { historyOf } from './history.js';
import { SteamPage } from './steam.js';

export function openDetails(index, results, rivals) {
  const dialog = el('dialog');
  dialog.id = 'details';
  dialog.setAttribute('aria-labelledby', 'detailTitle');
  dialog.innerHTML = `
    <header>
      <button class="prev">← Previous</button>
      <b aria-live="polite"></b>
      <button class="next">Next →</button>
      <button class="close" aria-label="Close game details" autofocus>×</button>
    </header>
    <div class="detail-body">
      <div class="detail-game">
        <img alt="">
        <div><h2 id="detailTitle"></h2><span></span></div>
      </div>
      <div class="detail-result"><strong></strong><b></b></div>
      <div class="detail-how" role="img"></div>
      <div class="detail-comparison"></div>
      <div class="detail-stats"></div>
      <div class="detail-past"></div>
      <div class="detail-languages"></div>
    </div>
    <footer>
      <a target="_blank" rel="noopener noreferrer">View on Steam ↗</a>
      <a class="demo">Install free demo</a>
    </footer>`;
  const find = selector => dialog.querySelector(selector),
    target = name => find('.detail-' + name),
    prev = find('.prev'), next = find('.next');
  const art = find('img');
  art.onerror = () => { art.hidden = true; };
  function show(i) {
    if (!results[i]) return;
    index = i;
    track('game_revisited', { source: 'recap', turn: i + 1, game_id: play.games[i].id });
    const game = play.games[i], result = results[i];
    // Keep keyboard focus on the navigation buttons at either end.
    prev.setAttribute('aria-disabled', i === 0);
    next.setAttribute('aria-disabled', i === results.length - 1);
    find('header b').textContent = `${i + 1} of ${results.length}`;
    art.hidden = false;
    art.src = game.art;
    find('h2').translate = false;
    find('h2').textContent = game.name;
    const pct = game.facts?.pct;
    const rating = result.count && pct != null ? pct + '% positive' : null;
    find('.detail-game span').textContent = [game.price, releaseDate(game.out), rating].filter(Boolean).join(' · ');
    find('strong').textContent = num(result.count) + (result.count === 1 ? ' review' : ' reviews');
    find('.detail-result b').textContent = `${(result.jackpot ? '★ ' : '') + result.name} · +${result.pts}`;
    drawChart(result, rivals?.[i], game, target);
    showFacts(game, historyOf(game), target);
    find('footer a').href = SteamPage.url(game);
    const demo = find('.demo');
    demo.hidden = !game.demo;
    if (game.demo) demo.href = 'steam://install/' + game.demo;
    else demo.removeAttribute('href');
    target('body').scrollTop = 0;
  }
  prev.onclick = () => show(index - 1);
  next.onclick = () => show(index + 1);
  find('.close').onclick = () => dialog.close();
  dialog.onkeydown = e => {
    if (e.altKey || e.metaKey || e.ctrlKey) return;
    if (e.key === 'ArrowLeft') show(index - 1);
    if (e.key === 'ArrowRight') show(index + 1);
  };
  dialog.onclick = e => {
    if (e.target === dialog) dialog.close();
  };
  dialog.onclose = () => dialog.remove();
  document.body.append(dialog);
  show(index);
  modal(dialog, () => document.querySelectorAll('#recap .row')[index]?.click());
}
