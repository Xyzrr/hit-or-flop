import { saveKey } from './account.js';

export const preferenceKey = () => saveKey() + '.analytics.v1';
export const blocked = () => navigator.globalPrivacyControl || navigator.doNotTrack === '1';

export function readConsent() {
  try {
    return JSON.parse(localStorage.getItem(preferenceKey()));
  } catch {
    return null;
  }
}
