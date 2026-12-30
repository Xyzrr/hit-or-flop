// Small helpers for the page.
export const $ = id => document.getElementById(id);
export const bodyClass = document.body.classList;
export const el = (tag, name, text) => {
  const e = document.createElement(tag);
  if (name) e.className = name;
  if (text != null) e.textContent = text;
  return e;
};
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
export const wait = ms => new Promise(r => setTimeout(r, ms));
export const calm = matchMedia('(prefers-reduced-motion:reduce)').matches;
// The window's size, kept up to date by layout().
export const view = { width: 0, height: 0, phone: false };
