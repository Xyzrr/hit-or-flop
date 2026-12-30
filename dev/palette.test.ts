import { expect, test } from 'vitest';
import { guestLook } from '../site/world/palette';

test('a guest has one stable sprite, with varied skin, hair and hats within each group', () => {
  for (const language of ['Japanese', 'Simplified Chinese', 'English', 'Other']) {
    const ids = Array.from({ length: 10000 }, (_, i) => guestLook(i, language));
    expect(new Set(ids).size).toBe(32);
    expect(ids.every((sprite, i) => sprite === guestLook(i, language))).toBe(true);
  }
  expect(guestLook(10, 'Other')).toBe(guestLook(10, undefined));
});

test('the language palette changes both skin and hair frequencies', () => {
  const mix = (language: string) => {
    const ids = Array.from({ length: 10000 }, (_, i) => guestLook(i, language));
    return [ids.filter(v => (v & 3) === 0).length, ids.filter(v => (v & 12) === 0).length];
  };
  const base = mix('English'), jp = mix('Japanese');
  expect(jp[0]).toBeGreaterThan(base[0] + 1000);
  expect(jp[1]).toBeGreaterThan(base[1] + 2000);
});
