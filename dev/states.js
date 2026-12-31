// Only in the local preview: reloads the page when a file changes, and jumps to a screen named in the address.
//   ?game=2                      the second game's page (1 to 6)
//   ?guess=300                   with a forecast set
//   ?guess=300&show=launch       launch night (show=result skips to the result)
//   ?guess=300&count=30000       ...and a pretend review count, which goes to the result unless show says otherwise
//   ?guesses=1,2,3,4,5,6         the recap
//   ?guesses=...&friend=...      the recap against a friend. friend on its own opens a dare
//   &pct=40                      a pretend share of positive reviews
// It plays the real game to get there, and keeps nothing: progress on these pages is forgotten.
{
  // A persistent HTTP/1 stream per tab can exhaust Chrome's connection pool.
  const version = document.currentScript.dataset.reload;
  if (version) {
    let style = document.currentScript.dataset.style;
    const check = async () => {
      if (document.hidden) return;
      try {
        const res = await fetch('/dev/version', { cache: 'no-store' });
        const next = await res.json();
        if (next.version !== version) location.reload();
        else if (next.style !== style) {
          style = next.style;
          document.querySelector('link[href^="style.css"]').href = 'style.css?' + style;
        }
      } catch {} // The preview may be restarting.
    };
    setInterval(check, 1200);
    document.addEventListener('visibilitychange', check);
  }

  const q = new URLSearchParams(location.search), num = k => q.has(k) ? +q.get(k) : null, list = k => q.get(k)?.split(',').map(Number);
  if (['guess', 'count', 'pct', 'guesses', 'friend', 'game', 'show'].some(key => q.has(key))) {
    const guess = num('guess'), count = num('count'), pct = num('pct'), guesses = list('guesses'), friend = list('friend'), index = (num('game') ?? 1) - 1;
    const show = q.get('show') ?? (guesses ? 'recap' : count != null ? 'result' : guess != null || q.has('game') ? 'read' : 'home');
    const $ = id => document.getElementById(id), is = name => document.body.classList.contains(name);
    const until = f => new Promise(ok => { const go = () => f() ? ok() : setTimeout(go, 20); go(); });

    // Progress lives in memory, and starts where this screen needs it to.
    const d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
    const saved = { player: '', day, g: guesses ?? Array(index).fill(300), streak: 0, last: 0, exact: [], unsent: [] };
    Object.defineProperty(window, 'localStorage', { value: { flopcast: JSON.stringify(saved) } });

    // The pretend count and rating go into the answer on its way in, and a friend's guesses into the address.
    const real = fetch;
    let app = null;
    window.fetch = async (url, options) => {
      const res = await real(url, options), call = String(url).endsWith('/api/query') && JSON.parse(options.body);
      if (!call) return res;
      const body = await res.json(), value = body.value;
      if (call.path === 'daily:get' && value) {
        app = value.games[index].app;
        if (friend && !q.has('challenge')) {
          const link = new URL(location.href);
          link.searchParams.set('challenge', (await import('/rules.js')).encode(value.number, friend, 'Ana'));
          location.replace(link);
        }
      }
      if (call.path === 'games:page' && value?.app === app) {
        if (count != null) value.answer.n = count;
        if (pct != null) value.answer.pct = pct;
      }
      return new Response(JSON.stringify(body), { status: res.status });
    };

    addEventListener('load', async () => {
      if (show === 'home') return;
      await until(() => is('recapping') || (!$('start').hidden && $('start').textContent));
      if (is('recapping')) return;
      $('start').click();
      if (show === 'recap' || guess == null) return;
      await until(() => is('reading'));
      $('exact').showModal();
      $('exactIn').value = guess;
      $('exact').close();
      await until(() => !$('go').disabled);
      if (show === 'read') return;
      $('go').click();
      if (show === 'launch') return;
      await until(() => { document.body.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true })); return is('landed'); });
    });
  }
}
