// Optional analytics. No SDK, requests, analytics IDs, or event backlog before consent.
import { active, saveKey } from './account.js';
import { play, total } from './state.js';
import { $, el } from './dom.js';

const token = typeof FLOPCAST_ANALYTICS === 'string' && FLOPCAST_ANALYTICS;
const key = saveKey() + '.analytics.v1';
const blocked = () => navigator.globalPrivacyControl || navigator.doNotTrack === '1';
let client, pending, choice, reading, submitted, lastResult;
const read = () => {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
};
function allowed() {
  const stored = read();
  return (
    !!(choice?.analytics || choice?.replay) &&
    !blocked() &&
    stored?.id === choice.id &&
    stored.analytics === choice.analytics &&
    stored.replay === choice.replay &&
    saveKey() + '.analytics.v1' === key
  );
}

function capture(event, properties = {}) {
  if (!choice?.analytics) return;
  try {
    if (pending) pending.push([event, properties]);
    else if (client && allowed())
      client.capture(event, properties, event === 'game_left' ? { send_instantly: true, transport: 'sendBeacon' } : undefined);
  } catch {} // A blocked SDK must never interrupt play.
}

function context() {
  return {
    mode: play.free ? 'free' : play.archived ? 'archive' : 'daily',
    challenge: Boolean(play.rival),
    ...(!play.free && play.day && { daily_number: play.day.number }),
  };
}

export function track(event, properties) {
  capture(event, { ...context(), ...properties });
}

function tick() {
  if (!reading) return;
  const now = performance.now();
  if (reading.since != null) reading.ms += now - reading.since;
  reading.since = document.hidden ? null : now;
}

export function viewGame() {
  if (!choice?.analytics || play.run.g.length > play.run.i) return;
  const turn = { game_id: play.game.id, turn: play.run.i + 1 };
  lastResult = submitted = null;
  reading = { turn, since: document.hidden ? null : performance.now(), ms: 0, watched: false };
  if (!play.run.i) track('round_started');
  track('game_viewed', { ...turn, has_trailer: Boolean(play.game.video) });
}

export function trailerStarted() {
  if (play.mode !== 'read' || !reading || reading.watched) return;
  reading.watched = true;
  track('trailer_played', reading.turn);
}

export function guessed() {
  if (!choice?.analytics) return;
  tick();
  const o = play.outcome;
  submitted = { turn: play.run.i + 1, game_id: play.game.id, points: o.pts, tier: o.name, exact: o.exact };
  track('guess_submitted', {
    ...submitted,
    guess: o.guess,
    reviews: o.count,
    investigation_ms: reading && Math.round(reading.ms),
    watched_trailer: reading?.watched,
  });
  reading = null;
  if (play.run.g.length === 6) track('round_completed', { score: total() });
}

export function revealed(skipped, reduced) {
  if (!submitted) return;
  lastResult = submitted;
  submitted = null;
  track('reveal_viewed', { ...lastResult, skipped, reduced_motion: reduced });
}

async function start() {
  if (!allowed()) return;
  pending = [];
  const account = active();
  const { default: ph } = await import('./ph-sdk.js');
  if (choice.replay) await import('./ph-recorder.js');
  let id = 'guest-' + choice.id;
  if (choice.analytics && account) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode('flopcast:analytics:' + account.id));
    id = 'account-' + Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
  }
  if (!allowed()) return;
  ph.init(token, {
    api_host: 'https://us.i.posthog.com',
    defaults: '2026-06-25',
    bootstrap: { distinctID: choice.analytics ? id : crypto.randomUUID(), isIdentifiedID: choice.analytics },
    persistence: 'memory',
    ip: false,
    autocapture: false,
    capture_pageview: false,
    capture_pageleave: false,
    capture_performance: { network_timing: true, web_vitals: false },
    capture_exceptions: false,
    save_referrer: false,
    save_campaign_params: false,
    disable_surveys: true,
    disable_external_dependency_loading: true,
    advanced_disable_feature_flags: true,
    enable_recording_console_log: true,
    disable_session_recording: !choice.replay,
    session_recording: {
      maskAllInputs: false,
      recordHeaders: false,
      recordBody: false,
      recordCrossOriginIframes: false,
      captureCanvas: { recordCanvas: true, canvasFps: 2, canvasQuality: '0.35' },
      canvasCapture: { resolutionScale: 0.5 },
    },
    // Replay alone must not enable automatic analytics or person updates.
    before_send: data => (allowed() && (choice.analytics || data.event === '$snapshot') ? data : null),
  });
  if (choice.analytics) ph.identify(id);
  client = ph;
  const queue = pending;
  pending = null;
  capture('game_opened', { signed_in: Boolean(account) });
  for (const [event, props] of queue) capture(event, props);
}

function stop() {
  pending = choice = null;
  client?.stopSessionRecording();
  // The app owns consent per profile. A persistent SDK opt-out here would
  // also disable a later opt-in or a different account on the same browser.
  client?.shutdown();
  client = null;
}

export function analyticsButton() {
  const button = el('button', 'link', 'Analytics & replay');
  button.setAttribute('aria-haspopup', 'dialog');
  button.setAttribute('aria-controls', 'analyticsChoices');
  button.hidden = !token;
  button.onclick = () => {
    $('allowStats').checked = !!choice?.analytics && !blocked();
    $('allowReplay').checked = !!choice?.replay && !blocked();
    $('analyticsChoices').showModal();
  };
  return button;
}

export function initAnalytics() {
  if (!token) return;
  const dialog = $('analyticsChoices'),
    analytics = $('allowStats'),
    replay = $('allowReplay');
  choice = blocked() ? null : read();
  $('legal').append(analyticsButton());
  analytics.disabled = replay.disabled = Boolean(blocked());
  $('privacySignal').hidden = !blocked();
  dialog.onkeydown = e => e.stopPropagation();
  dialog.querySelector('form').onsubmit = e => {
    e.preventDefault();
    const on = e.submitter?.value === 'save' && (analytics.checked || replay.checked) && !blocked();
    const next = on ? { analytics: analytics.checked, replay: replay.checked, id: choice?.id || crypto.randomUUID() } : null;
    try {
      if (on) localStorage.setItem(key, JSON.stringify(next));
      else localStorage.removeItem(key);
    } catch {
      stop();
      $('storageError').hidden = false;
      return;
    }
    dialog.close();
    if (choice && next && next.analytics === choice.analytics && next.replay === choice.replay) return;
    if (choice) {
      stop();
      location.reload();
    } else if (on) {
      choice = next;
      start().catch(stop);
    }
  };
  addEventListener('storage', e => {
    if (e.key === key || e.key === null || e.key === 'flopcastAccount') {
      stop();
      if (e.key === key) location.reload();
    }
  });
  addEventListener('pageshow', () => {
    if (!allowed()) stop();
  });
  document.addEventListener('visibilitychange', tick);
  addEventListener('pagehide', () => {
    if (!choice?.analytics) return;
    tick();
    track('game_left', {
      screen: play.mode,
      guesses: play.run?.g.length ?? 0,
      ...(play.mode === 'result' && lastResult),
      ...(play.mode === 'read' &&
        reading && {
          ...reading.turn,
          investigation_ms: Math.round(reading.ms),
          watched_trailer: reading.watched,
        }),
    });
  });
  start().catch(stop);
}
