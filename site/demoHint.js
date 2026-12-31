import { active, saveKey } from './account.js';
import { $, el, view } from './dom.js';
import { play, saved } from './state.js';

const key = saveKey() + '.demoKnown';
let known = false, pending = false;
export function knowsDemo() {
  try { return known || localStorage[key] === '1'; }
  catch { return known; }
}

// The install link opens Steam. We can observe the click, never whether Steam ran.
async function markKnown() {
  const account = active();
  let first = true;
  if (account) {
    try {
      const client = new convex.ConvexHttpClient(CONVEX_URL);
      first = await client.mutation(convex.anyApi.social.claimDemoHint, { session: account.session });
    } catch { return false; }
  }
  known = true;
  try { localStorage[key] = '1'; } catch {}
  return first;
}

document.addEventListener('click', event => {
  if (event.composedPath().some(node => node instanceof HTMLAnchorElement && node.href.startsWith('steam://install/')) && !knowsDemo()) {
    known = true;
    void markKnown();
  }
}, true);

function desktopOS() {
  const { userAgent, userAgentData, platform, maxTouchPoints } = navigator;
  if (view.phone || userAgentData?.mobile || /Android|Mobile|iPhone|iPad|iPod|CrOS/i.test(userAgent)) return;
  const os = userAgentData?.platform || platform;
  if (/^Win/i.test(os)) return 'windows';
  if (/^Mac/i.test(os) && maxTouchPoints < 2) return 'mac';
  if (/^Linux/i.test(os)) return 'linux';
}

function visibleButton() {
  const button = $('page').shadowRoot?.querySelector('.demo a');
  if (!button || document.hidden || document.querySelector('dialog[open]')) return;
  const b = button.getBoundingClientRect(), frame = $('folder').getBoundingClientRect();
  if (b.left - frame.left < 230 || b.right > frame.right || b.top < frame.top + 8 || b.bottom > frame.bottom - 8) return;
  if (document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2) !== $('page')) return;
  return b;
}

export async function suggestDemo() {
  if (pending || knowsDemo() || play.mode !== 'read' || play.outcome || play.guess == null) return;
  if (!(play.run.g.length || saved.g.length || saved.free?.g.length ||
    Object.values(saved.history).some(g => g.length) || Object.values(saved.challenges).some(g => g.length))) return;
  const os = desktopOS();
  if (!os || !play.game.demo || !play.game.demoOs?.includes(os) || !visibleButton()) return;

  const token = play.token, controller = new AbortController();
  const { signal } = controller;
  const hide = () => controller.abort();
  for (const name of ['pointerdown', 'keydown', 'scroll', 'resize', 'blur', 'popstate', 'visibilitychange'])
    window.addEventListener(name, hide, { capture: true, signal });
  pending = true;
  const first = await markKnown();
  pending = false;
  const b = visibleButton();
  if (!first || signal.aborted || token !== play.token || !b || play.outcome) return hide();

  const note = el('div', 'demoHint');
  note.role = 'status';
  note.style.left = b.left + 'px';
  note.style.top = b.top + b.height / 2 + 'px';
  note.style.width = b.width + 'px';
  note.style.height = b.height + 'px';
  note.innerHTML = `<span>Psst… you can<br>play it first!</span>
    <svg aria-hidden="true" viewBox="0 0 58 38"><path d="M3 25 Q22 4 52 21 M40 7 Q47 16 53 21 L37 26"/></svg>`;
  document.body.append(note);
  const timer = setTimeout(hide, 4500);
  signal.addEventListener('abort', () => { clearTimeout(timer); note.remove(); });
}
