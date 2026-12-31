// The SDK handles standard UTMs. Keep a stable source on gameplay events too,
// including shared links whose invitation codes are cleared during boot.
export function arrival(search, referrer, hostname) {
  const params = new URLSearchParams(search);
  const invite = params.get('invite') || '';
  const link = params.has('challenge') ? 'challenge' :
    invite.startsWith('group-') ? 'group_invite' : invite.startsWith('friend-') ? 'friend_invite' : null;
  let domain;
  try {
    const url = new URL(referrer);
    if (/^https?:$/.test(url.protocol) && url.hostname.replace(/^www\./, '') !== hostname.replace(/^www\./, ''))
      domain = url.hostname;
  } catch { /* No referring page. */ }
  const source = params.get('utm_source')?.trim().slice(0, 100) || link || domain || 'direct';
  return { entry_source: source, entry_link: link || 'none', entry_domain: domain || null };
}

// PostHog includes URL properties on automatic events and person updates.
export function trimUrls(properties) {
  if (!properties) return;
  for (const key of Object.keys(properties)) {
    if (!/[$_](referrer|current_url|entry_url)$/.test(key)) continue;
    try {
      const url = new URL(properties[key]);
      properties[key] = key.endsWith('referrer') ? url.origin : url.origin + url.pathname;
    } catch { /* Leave PostHog's direct-visit marker alone. */ }
  }
}

// Only diagnostic headers and public game lookups belong in a replay.
// Reconstruct the body from public fields, never forward credentials or responses.
export function safeNetwork(data) {
  let url;
  try { url = new URL(data.name, location.origin); } catch { return null; }
  if (!['http:', 'https:'].includes(url.protocol)) return null;
  const clean = { ...data, name: url.origin + url.pathname };
  delete clean.requestBody;
  delete clean.responseBody;
  for (const key of ['requestHeaders', 'responseHeaders']) {
    const headers = data[key];
    if (headers) clean[key] = Object.fromEntries(Object.entries(headers).filter(([k]) =>
      /^(accept|content-type|content-length|cache-control|retry-after)$/i.test(k)));
  }
  if (data.requestBody && url.pathname === '/api/query' && url.origin === new URL(CONVEX_URL).origin) {
    try {
      const { path, args } = JSON.parse(data.requestBody);
      const app = args?.[0]?.app;
      if (path === 'games:page' && /^[0-9]{1,12}$/.test(app)) clean.requestBody = JSON.stringify({ path, app });
    } catch { /* Non-JSON or truncated request. */ }
  }
  return clean;
}
