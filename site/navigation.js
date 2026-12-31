// A round is a single browser destination. Only the live save owns guesses.
// Dialogs above it keep lightweight reopen actions for Forward in this tab.
let round = null, parent = null, depth = 0, remember, restore, traversing = false;
const layers = [];
const state = () => ({ flopcast: true, round, parent, depth });

export function initNavigation(rememberRound, restoreRound) {
  remember = rememberRound;
  restore = restoreRound;
  round = history.state?.flopcast ? history.state.round : null;
  parent = history.state?.parent ?? null;
  history.replaceState(state(), '');
}

export function enterRound(next) {
  // A fresh draw in Free play stays in the existing entry. The filter
  // dialog's normal close handler will return to that entry.
  if (round === next) return;
  remember();
  const replace = depth > 0;
  parent = round;
  round = next;
  depth = layers.length = 0;
  if (replace) history.replaceState(state(), '');
  else history.pushState(state(), '');
}

export function exitRound(challenge, completedDaily) {
  if (challenge) {
    round = parent = null;
    history.replaceState(state(), '');
    return false;
  }
  if (!round) return false;
  history.go(parent && !completedDaily ? -2 : -1);
  return true;
}

export function layer(name, open, close) {
  if (!restore) return;
  if (traversing) {
    layers[depth - 1] = { name, open, close };
    return;
  }
  const replace = depth && layers[depth - 1].name === name;
  if (!replace) depth++;
  layers.length = depth;
  layers[depth - 1] = { name, open, close };
  if (replace) history.replaceState(state(), '');
  else history.pushState(state(), '');
}

// The X, Escape and native form submission have already closed the UI.
// Return to the parent entry without closing it a second time.
export function dismissed(name) {
  if (traversing) return;
  const index = layers.findIndex((item, i) => i < depth && item.name === name);
  if (index < 0) return;
  const delta = index - depth;
  depth = index;
  history.go(delta);
}

export function modal(dialog, reopen) {
  if (dialog.open) return;
  dialog.showModal();
  layer('dialog', reopen, () => {
    if (dialog.id === 'exact') dialog.querySelector('input').value = '';
    dialog.close();
  });
  dialog.addEventListener('close', () => {
    if (!dialog.open && !document.querySelector('dialog[open]')) dismissed('dialog');
  }, { once: true });
}

addEventListener('popstate', event => {
  const target = event.state;
  if (!restore || !target?.flopcast) return;
  traversing = true;
  try {
    const next = Math.min(target.depth, layers.length);
    while (depth > next) layers[--depth].close();
    parent = target.parent;
    if (round !== target.round) {
      remember();
      round = target.round;
      restore(round);
    }
    while (depth < next) layers[depth++].open();
  } finally {
    traversing = false;
  }
});
