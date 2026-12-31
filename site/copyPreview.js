import { el } from './dom.js';

// Keep invite codes out of session replays and out of the page when dismissed.
const tip = el('div', 'copyPreview ph-no-capture');
tip.id = 'copyPreview';
tip.role = 'tooltip';
tip.popover = 'manual';
let owner;

function hide() {
  if (!owner) return;
  owner.removeAttribute('aria-describedby');
  owner = null;
  tip.remove();
  tip.textContent = '';
  document.removeEventListener('keydown', escape, true);
  document.removeEventListener('scroll', hide, true);
  window.removeEventListener('resize', hide);
}

function escape(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    event.stopPropagation();
    hide();
  }
}

export function copyPreview(button, message) {
  function show() {
    if (button.disabled) return;
    hide();
    owner = button;
    tip.textContent = message();
    button.setAttribute('aria-describedby', tip.id);
    const dialog = button.closest('dialog');
    (dialog || document.body).append(tip);
    tip.showPopover?.();
    const rect = button.getBoundingClientRect();
    const box = dialog?.getBoundingClientRect();
    const beside = box && box.left >= tip.offsetWidth + 22;
    const left = beside ? box.left - tip.offsetWidth - 12
      : rect.left + (rect.width - tip.offsetWidth) / 2;
    const above = rect.top - tip.offsetHeight - 10;
    const top = beside ? rect.top + (rect.height - tip.offsetHeight) / 2
      : above >= 10 ? above : rect.bottom + 10;
    tip.style.left = Math.max(10, Math.min(left, innerWidth - tip.offsetWidth - 10)) + 'px';
    tip.style.top = Math.max(10, Math.min(top, innerHeight - tip.offsetHeight - 10)) + 'px';
    document.addEventListener('keydown', escape, true);
    document.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
  }
  function dismiss() { if (owner === button) hide(); }
  button.addEventListener('pointerenter', e => { if (e.pointerType === 'mouse') show(); });
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) show(); });
  button.addEventListener('pointerleave', dismiss);
  button.addEventListener('blur', dismiss);
  button.addEventListener('click', dismiss);
  return () => { if (owner === button) show(); };
}
