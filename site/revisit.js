import { layer, dismissed } from './navigation.js';
import { track } from './analytics.js';
import { $, bodyClass } from './dom.js';
import { play } from './state.js';
import { layout } from './layout.js';
import { num } from './rules.js';

const toggle = $('revisit');
let scroll = 0;

function closeRevisit() {
  play.page.stop();
  bodyClass.remove('revisiting');
  toggle.textContent = 'Revisit game info';
  toggle.setAttribute('aria-expanded', 'false');
  $('tab').textContent = (play.archived && !play.free && !play.rival ? `#${play.day.number} · ` : '') + `${play.run.i + 1} of 6`;
  $('panel').scrollTop = scroll;
}

toggle.onclick = () => {
  if (play.mode !== 'result') return;
  if (bodyClass.contains('revisiting')) {
    dismissed('revisit');
    closeRevisit();
    layout();
    toggle.focus({ preventScroll: true });
    return;
  }
  layer('revisit', () => toggle.click(), () => toggle.click());
  scroll = $('panel').scrollTop;
  track('game_revisited', { source: 'result', turn: play.run.i + 1, game_id: play.game.id });
  bodyClass.add('revisiting');
  toggle.textContent = 'Back to results';
  toggle.setAttribute('aria-expanded', 'true');
  const o = play.outcome;
  $('tab').textContent = `You guessed ${num(o.guess)} · +${o.pts} pts`;
  layout();
  $('folder').scrollTop = 0;
  $('file').focus({ preventScroll: true });
};

addEventListener('keydown', e => {
  if (e.key === 'Escape' && bodyClass.contains('revisiting') && !document.querySelector('dialog[open]') && !document.fullscreenElement) {
    toggle.click();
  }
});
