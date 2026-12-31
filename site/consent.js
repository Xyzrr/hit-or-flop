import { saveKey } from './account.js';

export const preferenceKey = () => saveKey() + '.analytics.v1';
export const blocked = () => navigator.globalPrivacyControl || navigator.doNotTrack === '1';

export function readConsent({ initialize = false } = {}) {
  try {
    const raw = localStorage.getItem(preferenceKey());
    if (raw === null) {
      const defaults = { analytics: true, replay: true };
      // Only game startup needs an ID. Reading the privacy page or checking
      // permission to send an event must never create one.
      if (initialize && !blocked()) {
        defaults.id = crypto.randomUUID();
        localStorage.setItem(preferenceKey(), JSON.stringify(defaults));
      }
      return defaults;
    }
    const saved = JSON.parse(raw);
    if (typeof saved?.analytics !== 'boolean' || typeof saved.replay !== 'boolean') return null;
    if (saved.analytics && !saved.id) return null;
    return saved;
  } catch {
    return null;
  }
}
