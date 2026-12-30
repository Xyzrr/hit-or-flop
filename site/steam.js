import { describe } from './about.js';

// The Steam page. SteamPage.mount(host, game) fills host (any width, 300px and up).
// It lives in a shadow root, so the game's CSS can't leak in. It doesn't scroll by itself: let host scroll.
// Before the reveal it has no link to the store and no sign of the review count. After: page.reveal(). page.stop() stops the trailer.
export const SteamPage = (() => {
  const css = `:host{display:block;container-type:inline-size;background:#1b2838;color:#c6d4df;font:14px/1.45 "Motiva Sans",Arial,Helvetica,sans-serif;text-align:left;letter-spacing:normal}
*{box-sizing:border-box;min-width:0}p,h2,h3,dl,dd,ul{margin:0;padding:0;font-weight:400}button{font:inherit;color:inherit;border:0;padding:0;background:none;cursor:pointer}:focus-visible{outline:2px solid #66c0f4;outline-offset:2px}
.pg{padding:14px 16px 28px;max-width:1000px;margin:auto}.cr{font-size:12px;color:#8f98a0}
h2{font-size:26px;line-height:1.25;color:#fff;margin:2px 0 12px;overflow-wrap:anywhere}
.top{display:grid;grid-template-columns:minmax(0,1fr) 324px;gap:16px;background:#0006}
img.pending{opacity:0}.big{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#000}
.strip button,.art,.view{background:#263e52}.view{position:relative}.view video{display:block}.play{position:absolute;inset:0;margin:auto;width:76px;height:76px;border-radius:50%;background:#000a}.play:hover{background:#000d}.play svg,.film::after{fill:#fff}.play svg{display:block;width:34px;margin:auto;translate:3px 0}.bad{position:absolute;left:0;right:0;bottom:0;padding:8px 12px;background:#000c;font-size:13px}.film{position:relative}.film::after{content:'';position:absolute;inset:0;margin:auto;width:0;height:0;border:9px solid transparent;border-left:15px solid #fff;border-right:0;filter:drop-shadow(0 0 3px #000)}[hidden]{display:none!important}
.strip{display:flex;gap:5px;overflow-x:auto;padding:6px 0 8px;scrollbar-width:thin;scrollbar-color:#2a475e #0003}.strip button{flex:0 0 116px;height:65px;border:2px solid transparent}.strip [aria-current]{border-color:#fff}.strip img{display:block;width:100%;height:100%;object-fit:cover}
.gl{padding:0 14px 14px 0;font-size:13px}.art{display:block;width:100%;aspect-ratio:460/215;object-fit:cover}.pitch{margin:10px 0 12px;line-height:1.4}
dl{display:grid;grid-template-columns:96px 1fr;gap:2px 10px;margin:12px 0;font-size:12px}dt{color:#8f98a0}dd{color:#66c0f4;overflow-wrap:anywhere}
.tags{display:flex;flex-wrap:wrap;gap:3px}.tags span{padding:0 7px;line-height:20px;font-size:11px;border-radius:2px;color:#67c1f5;background:#67c1f533}
.low{display:grid;grid-template-columns:minmax(0,1fr) 324px;gap:16px;margin-top:28px}.left{display:grid;gap:34px;align-content:start}
.buy.demo{background:linear-gradient(110deg,#49728b,#314b61)}.demo a:hover{color:white;filter:brightness(1.15)}
.buy{position:relative;padding:16px 16px 30px;border-radius:4px;background:linear-gradient(-60deg,#e2f4ff4d,#546b734d) #33424f}.buy h3{font-size:21px;line-height:1.25;color:#fff}
.price{position:absolute;right:16px;bottom:-17px;display:flex;align-items:center;gap:2px;padding:2px;border-radius:2px;background:#000;font-size:13px}.price span{padding:0 12px;line-height:30px}.price a{line-height:30px;padding:0 15px;border-radius:2px;font-size:15px;color:#d2efa9;background:linear-gradient(90deg,#75b022,#588a1b);text-decoration:none}
.hd{font-size:14px;text-transform:uppercase;letter-spacing:.03em;color:#fff;padding-bottom:5px;margin-bottom:10px;border-bottom:1px solid #3b6e8c}.ab{white-space:pre-line;line-height:1.6;overflow-wrap:anywhere}
.ab:has(>:not(br)){white-space:normal}.ab img,.ab video{display:inline-block;max-width:100%;height:auto;vertical-align:top}.ab p{margin:0 0 1em}.ab :is(h4,h5){margin:1.4em 0 .5em;font-weight:400;line-height:1.25;color:#fff}.ab h4{font-size:18px}.ab h5{font-size:15px}
.ab :is(ul,ol){display:block;margin:0 0 1em;padding:0 0 0 22px;background:none;font-size:inherit}.ab ul{list-style:disc}.ab li{padding:0;color:inherit;background:none}.ab li p{margin:0}.ab blockquote{margin:0 0 1em;padding-left:12px;border-left:3px solid #3b6e8c}
.ab hr{border:0;border-top:1px solid #3b6e8c}.ab table{border-collapse:collapse;margin-bottom:1em}.ab :is(td,th){border:1px solid #3b6e8c;padding:4px 8px;text-align:left}.ab>:first-child{margin-top:0}.ab>:last-child{margin-bottom:0}
ul{list-style:none;padding:12px;display:grid;gap:3px;align-content:start;align-self:start;background:#0004;font-size:12px}li{padding:6px 10px;color:#67c1f5;background:#67c1f51a}
@container(max-width:760px){.top,.low{grid-template-columns:minmax(0,1fr)}.gl{padding:0 12px 14px}.art{display:none}}
@container(max-width:480px){.pg{padding:12px 10px 24px}h2{font-size:22px}}`;
  const el = (t, c, s) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (s != null) e.textContent = s;
    return e;
  };
  let stop = () => {};
  function mount(host, g) {
    stop();
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    root.textContent = '';
    root.append(el('style', '', css));
    const pg = el('div', 'pg');
    root.append(pg);
    pg.append(el('div', 'cr', `All Games > ${g.genres[0] ?? 'Indie'} Games > ${g.name}`), el('h2', '', g.name));
    const top = el('div', 'top'),
      media = el('div'),
      view = el('div', 'view'),
      big = el('img', 'big'),
      strip = el('div', 'strip'),
      film = g.video ? trailer(g) : null;
    const picture = (img, src) => {
      img.classList.add('pending');
      img.onload = img.onerror = () => img.classList.remove('pending');
      img.src = src;
      if (img.complete) img.classList.remove('pending');
    };
    big.alt = `Screenshot of ${g.name}`;
    stop = film ? film.stop : () => {};
    // Each screenshot is a small and a full-size address. The trailer, if there is one, comes first.
    const views = [...(film ? [[g.poster]] : []), ...g.shots];
    const pick = i => {
      const full = views[i][1];
      if (film) {
        film.show(!full);
      }
      big.hidden = !full;
      if (full) picture(big, full);
      [...strip.children].forEach((b, k) => (k === i ? b.setAttribute('aria-current', 'true') : b.removeAttribute('aria-current')));
    };
    views.forEach(([s, full], i) => {
      const b = el('button', full ? '' : 'film'),
        m = el('img');
      if (s) picture(m, s);
      m.alt = '';
      b.ariaLabel = full ? `Screenshot ${i + (film ? 0 : 1)}` : 'Trailer';
      b.onclick = () => pick(i);
      b.append(m);
      strip.append(b);
    });
    view.append(big);
    if (film) view.append(film.box);
    if (views.length) pick(0);
    else view.hidden = true;
    media.append(view, strip);
    const gl = el('div', 'gl'),
      art = el('img', 'art');
    picture(art, g.cover ?? g.art);
    art.alt = '';
    gl.append(art, el('p', 'pitch', g.pitch));
    const dl = el('dl');
    for (const [k, v] of [
      ['Release Date:', g.out],
      ['Developer:', g.dev],
      ['Publisher:', g.pub],
    ])
      dl.append(el('dt', '', k), el('dd', '', v));
    const tags = el('div', 'tags');
    g.genres.forEach(t => tags.append(el('span', '', t)));
    gl.append(dl, tags);
    top.append(media, gl);
    const low = el('div', 'low'),
      left = el('div', 'left');
    if (g.demo) {
      const demo = el('div', 'buy demo'), action = el('div', 'price');
      const install = el('a', '', 'Install free demo');
      install.href = 'steam://install/' + g.demo;
      install.onclick = () => stop();
      action.append(install);
      demo.append(el('h3', '', `Download ${g.name} Demo`), action);
      left.append(demo);
    }
    const buy = el('div', 'buy');
    buy.append(el('h3', '', `Buy ${g.name}`));
    const price = el('div', 'price');
    price.append(el('span', '', g.price ?? 'Not for sale yet'));
    buy.append(price);
    const more = el('div');
    more.append(el('h3', 'hd', 'About this game'), about(g));
    left.append(buy, more);
    const ul = el('ul');
    g.features.slice(0, 9).forEach(f => ul.append(el('li', '', f)));
    low.append(left, ul);
    pg.append(top, low);
    return {
      stop: () => stop(),
      reveal() {
        if (price.querySelector('a')) return;
        const a = el('a', '', 'View on Steam');
        a.href = url(g);
        a.target = '_blank';
        a.rel = 'noreferrer';
        price.append(a);
      },
    };
  }
  const about = g => {
    const e = el('div', 'ab');
    e.append(...(g.html ? describe(g.html) : [g.about]));
    return e;
  };
  // Until Play is pressed there's only a poster and our own button. A video that is attached but not loading makes Chrome's controls
  // show a spinner that never ends. The trailer starts muted.
  function trailer(g) {
    const box = el('div'),
      v = el('video', 'big'),
      play = el('button', 'play'),
      bad = el('p', 'bad', 'Couldn’t play the trailer.');
    let hls = null;
    play.ariaLabel = 'Play trailer';
    play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18l15-9z"/></svg>';
    v.playsInline = true;
    box.append(v, play, bad);
    const clear = () => {
      v.pause();
      hls?.destroy();
      hls = null;
      v.onerror = v.onwaiting = null;
      v.removeAttribute('src');
      v.load();
      v.controls = false;
      v.poster = g.poster ?? '';
      play.hidden = false;
      bad.hidden = true;
      play.onclick = () => start();
    };
    const start = (at = 0) => {
      // Back to the poster, so Play can try again from the same place.
      const fail = () => {
        const from = v.currentTime || at;
        clear();
        play.onclick = () => start(from);
        bad.hidden = false;
      };
      const buffered = () => {
        for (let i = 0; i < v.buffered.length; i++)
          if (v.buffered.start(i) <= v.currentTime && v.currentTime < v.buffered.end(i) - 0.5) return true;
        return false;
      };
      // If loading fails partway through, play what has already arrived first. Seeking can also fire "waiting".
      const failed = () => {
        if (v.error || !buffered()) fail();
        else v.onwaiting = failed;
      };
      bad.hidden = play.hidden = true;
      v.controls = v.muted = true;
      if (self.Hls?.isSupported()) {
        hls = new Hls({ startPosition: at || -1 });
        hls.on(Hls.Events.ERROR, (e, d) => {
          if (d.fatal) failed();
        });
        hls.loadSource(g.video);
        hls.attachMedia(v);
      } else if (v.canPlayType('application/vnd.apple.mpegurl')) {
        v.onerror = () => {
          if (v.getAttribute('src')) fail();
        };
        v.src = g.video;
        if (at) v.currentTime = at;
      } else return fail();
      v.play().catch(() => {
        /* paused or closed before it could start */
      });
      v.focus({ preventScroll: true });
    };
    clear();
    return {
      box,
      stop: clear,
      show(on) {
        box.hidden = !on;
        if (!on) v.pause();
      },
    };
  }
  const url = g => `https://store.steampowered.com/app/${g.id}/`;
  return { mount, url };
})();
