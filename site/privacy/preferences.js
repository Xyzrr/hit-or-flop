import { preferenceKey, blocked, readConsent } from '../consent.js';

const form = document.querySelector('#preferences');
const stats = form.querySelector('#allowStats');
const replay = form.querySelector('#allowReplay');
const status = form.querySelector('output');

function refresh() {
  const choice = readConsent();
  stats.checked = Boolean(choice?.analytics);
  replay.checked = Boolean(choice?.replay);
  status.textContent = blocked() ? 'Your browser’s privacy signal keeps both options off.' : '';
  stats.disabled = replay.disabled = Boolean(blocked());
  form.hidden = false;
}

form.onsubmit = event => {
  event.preventDefault();
  const analytics = stats.checked && !blocked();
  const record = replay.checked && !blocked();
  try {
    if (analytics || record) {
      const id = readConsent()?.id || crypto.randomUUID();
      localStorage.setItem(preferenceKey(), JSON.stringify({ analytics, replay: record, id }));
    } else localStorage.removeItem(preferenceKey());
    refresh();
    status.textContent = 'Choices saved.';
  } catch {
    status.textContent = 'Couldn’t save your choices. Check your browser’s storage settings.';
  }
};
addEventListener('pageshow', refresh);
addEventListener('storage', e => {
  if (!e.key || e.key === preferenceKey() || e.key === 'flopcastAccount') refresh();
});
refresh();
