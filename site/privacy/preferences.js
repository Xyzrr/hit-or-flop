import { preferenceKey, blocked, readConsent } from '../consent.js';

const form = document.querySelector('#preferences');
const stats = form.querySelector('#allowStats');
const replay = form.querySelector('#allowReplay');
const status = form.querySelector('output');

function refresh() {
  const choice = readConsent();
  const restricted = Boolean(blocked());
  stats.checked = !restricted && Boolean(choice?.analytics);
  replay.checked = !restricted && Boolean(choice?.replay);
  status.textContent = restricted ? 'Your browser’s privacy signal keeps both options off.' : '';
  stats.disabled = replay.disabled = form.querySelector('button').disabled = restricted;
  form.hidden = false;
}

// Count the first withdrawal without starting the SDK or linking it to a recording.
function countWithdrawal() {
  if (blocked() || typeof FLOPCAST_ANALYTICS !== 'string' || !FLOPCAST_ANALYTICS) return;
  fetch('https://us.i.posthog.com/i/v0/e/', {
    method: 'POST',
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    keepalive: true,
    body: JSON.stringify({
      api_key: FLOPCAST_ANALYTICS,
      event: 'replay_opted_out',
      properties: { distinct_id: 'replay-opt-outs', $process_person_profile: false, $geoip_disable: true, $ip: null },
    }),
  }).catch(() => {});
}

form.onsubmit = event => {
  event.preventDefault();
  if (blocked()) return;
  const previous = readConsent();
  const analytics = stats.checked;
  const record = replay.checked;
  const withdrawal = previous?.replay && !record && !previous.optedOut;
  try {
    const saved = { analytics, replay: record };
    if (analytics) saved.id = previous?.id || crypto.randomUUID();
    if (withdrawal || previous?.optedOut) saved.optedOut = true;
    localStorage.setItem(preferenceKey(), JSON.stringify(saved));
    if (!analytics && previous?.id) {
      const sdk = 'ph_flopcast_' + previous.id;
      localStorage.removeItem(sdk);
      sessionStorage.removeItem(sdk);
    }
    refresh();
    status.textContent = 'Choices saved.';
  } catch {
    status.textContent = 'Couldn’t save your choices. Check your browser’s storage settings.';
    return;
  }
  if (withdrawal) countWithdrawal();
};
addEventListener('pageshow', refresh);
addEventListener('storage', e => {
  if (!e.key || e.key === preferenceKey() || e.key === 'flopcastAccount') refresh();
});
refresh();
