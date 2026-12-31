import { saveKey } from './account.js';

export const preferenceKey = () => saveKey() + '.analytics.v1';
export const blocked = () => navigator.globalPrivacyControl || navigator.doNotTrack === '1';

export function readConsent() {
  try {
    const raw = localStorage.getItem(preferenceKey());
    if (raw === null) return { analytics: false, replay: true };
    const saved = JSON.parse(raw);
    if (typeof saved?.analytics !== 'boolean' || typeof saved.replay !== 'boolean') return null;
    if (saved.analytics && !saved.id) return null;
    return saved;
  } catch {
    return null;
  }
}
