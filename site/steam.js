import { trailerStarted } from './analytics.js';
import { num } from './rules.js';
import { releaseDate } from './format.js';
import { describe } from './about.js';

// The Steam page. SteamPage.mount(host, game) fills host (any width, 300px and up).
// It lives in a shadow root, so the game's CSS can't leak in. It doesn't scroll by itself: let host scroll.
// Before the reveal it has no link to the store and no sign of the review count. After: page.reveal(). page.stop() stops the trailer.
export const SteamPage = (() => {
  const css = `:host{display:block;container-type:inline-size;background:#1b2838;color:#c6d4df;font:14px/1.45 "Motiva Sans",Arial,Helvetica,sans-serif;text-align:left;letter-spacing:normal}
*{box-sizing:border-box;min-width:0}p,h2,h3,dl,dd,ul{margin:0;padding:0;font-weight:400}button{font:inherit;color:inherit;border:0;padding:0;background:none;cursor:pointer}:focus-visible{outline:2px solid #66c0f4;outline-offset:2px}
.store{position:relative;isolation:isolate;overflow:hidden}
.backdrop{position:absolute;inset:0 0 auto;z-index:-1;width:100%;height:580px;object-fit:cover;opacity:.48;mask-image:linear-gradient(black,transparent)}
.pg{padding:16px 16px 32px;max-width:972px;margin:auto;overflow-wrap:anywhere}
.cr{font-size:12px;color:#b0bac4;text-shadow:0 1px 3px #000}
h2{font-size:26px;line-height:32px;color:#fff;margin:1px 0 10px;text-shadow:0 1px 4px #0008}
.top,.low{display:grid;grid-template-columns:minmax(0,1fr) 324px;gap:16px}
.top{background:linear-gradient(100deg,#0002,#0007)}
img.pending{opacity:0}.big{display:block;width:100%;aspect-ratio:16/9;object-fit:contain;background:#000}
.strip button,.art,.view{background:#263e52}.view{position:relative}.view video{display:block}.play{position:absolute;inset:0;margin:auto;width:76px;height:76px;border-radius:50%;background:#000a}.play:hover{background:#000d}.play svg,.film::after{fill:#fff}.play svg{display:block;width:34px;margin:auto;translate:3px 0}.bad{position:absolute;left:0;right:0;bottom:0;padding:8px 12px;background:#000c;font-size:13px}.film{position:relative}.film::after{content:'';position:absolute;inset:0;margin:auto;width:0;height:0;border:9px solid transparent;border-left:15px solid #fff;border-right:0;filter:drop-shadow(0 0 3px #000)}[hidden]{display:none!important}
.strip{display:flex;gap:4px;overflow-x:auto;padding:10px 2px 5px;scrollbar-width:none;scroll-snap-type:x proximity}
.strip button{position:relative;flex:0 0 calc((100% - 16px)/5);aspect-ratio:16/9;scroll-snap-align:start;opacity:.78}
.strip button:is(:hover,:focus-visible,[aria-current]){opacity:1;outline:2px solid #fff}
.strip [aria-current]:before{content:'';position:absolute;bottom:100%;left:50%;translate:-50% 0;border:7px solid transparent;border-top:0;border-bottom-color:white}
.strip::-webkit-scrollbar{display:none}
.strip img{display:block;width:100%;height:100%;object-fit:cover}
.gallery{display:grid;grid-template-columns:36px 1fr 36px;align-items:center;gap:3px;margin:4px 0 0}
.gallery button{border-radius:2px;height:18px;background:#263f52;color:#a6d5ed;font:18px/16px Arial}
.gallery button:hover{background:#417a9b;color:white}
.gallery input{margin:0;width:100%;height:18px;appearance:none;background:#0005;cursor:pointer;border-radius:3px}
.gallery input::-webkit-slider-thumb{appearance:none;background:#47738e;border-radius:3px;width:20%;height:18px}
.gallery input::-moz-range-thumb{background:#47738e;border:0;border-radius:3px;width:20%;height:18px}
.gl{font-size:13px;padding-bottom:12px}
.art{display:block;width:100%;aspect-ratio:460/215;object-fit:cover}
.pitch{margin:10px 10px 12px 0;line-height:18px}
dl{display:grid;grid-template-columns:100px 1fr;gap:1px 5px;margin:12px 10px 12px 0;font:12px/16px Arial}
dl .reviews{color:#67c1f5;font-weight:700}
dt,.tagLabel{color:#a6b1bd;font-size:11px}dt{text-transform:uppercase}dd{color:#67c1f5}dd:first-of-type{color:#acb7c2;margin-bottom:10px}
.tags{display:flex;flex-wrap:wrap;gap:3px;margin:3px 8px 0 0}
.tags span{padding:0 7px;line-height:19px;font-size:11px;border-radius:2px;color:#8bd3fc;background:#67c1f533}
.low{margin-top:28px;grid-template-columns:minmax(0,1fr) 308px}
.left{display:grid;gap:40px;align-content:start}
.buy{position:relative;padding:16px 16px 29px;border-radius:4px;background:linear-gradient(105deg,#344657,#566976)}
.buy.demo{background:linear-gradient(60deg,#537e26,#395c26);box-shadow:2px 2px 15px #0005}
.buy h3{font-size:21px;line-height:1.15;color:#fff}
.platforms{display:flex;gap:6px;float:right;color:#fff;margin:1px 0 4px 12px}
.platforms svg{width:20px;height:20px;fill:currentColor}
.platforms small{font-size:12px}
.price{position:absolute;right:16px;bottom:-17px;max-width:calc(100% - 24px);display:flex;align-items:center;gap:2px;padding:3px;border-radius:3px;background:#000;font-size:13px}
.price span{padding:0 12px;line-height:30px;color:#c6d4df}
.price a,.price button{line-height:30px;padding:0 15px;border-radius:2px;font-size:15px;color:#e0ffb7;background:linear-gradient(90deg,#75b022,#588a1b);text-decoration:none}
.price button:disabled{opacity:.78;cursor:not-allowed}
.price a:hover{color:white;filter:brightness(1.15)}

.hd{font-size:14px;text-transform:uppercase;letter-spacing:.03em;color:#fff;padding-bottom:5px;margin-bottom:10px;border-image:linear-gradient(90deg,#67c1f5,transparent) 1;border-bottom:1px solid}.ab{white-space:pre-line;line-height:1.5;overflow-wrap:anywhere}
.ab:has(>:not(br)){white-space:normal}.ab img,.ab video{display:inline-block;max-width:100%;height:auto;vertical-align:top}.ab p{margin:0 0 1em}.ab :is(h4,h5){margin:1.4em 0 .5em;font-weight:400;line-height:1.25;color:#fff}.ab h4{font-size:18px}.ab h5{font-size:15px}
.ab :is(ul,ol){display:block;margin:0 0 1em;padding:0 0 0 22px;background:none;font-size:inherit}.ab ul{list-style:disc}.ab li{padding:0;color:inherit;background:none}.ab li p{margin:0}.ab blockquote{margin:0 0 1em;padding-left:12px;border-left:3px solid #3b6e8c}
.ab hr{border:0;border-top:1px solid #3b6e8c}.ab table{border-collapse:collapse;margin-bottom:1em}.ab :is(td,th){border:1px solid #3b6e8c;padding:4px 8px;text-align:left}.ab>:first-child{margin-top:0}.ab>:last-child{margin-bottom:0}
.features{list-style:none;padding:16px;display:grid;gap:2px;align-content:start;align-self:start;background:#0004;font-size:12px}
.features li{display:flex;align-items:center;gap:8px;color:#80c8ed;background:#67c1f51a;padding-right:6px}
.features svg{flex:none;width:36px;height:26px;padding:4px 8px;background:#0004;stroke:#85c9ed;stroke-width:1.8;fill:none;stroke-linecap:round;stroke-linejoin:round}
@container(max-width:760px){
 .top,.low{grid-template-columns:minmax(0,1fr)}
 .gl{padding:0 12px 14px}.art{width:42%;float:left;margin:0 14px 6px 0}.pitch{margin-top:0}
 .tags{clear:both}.features{grid-template-columns:repeat(auto-fit,minmax(200px,1fr))}
 .gallery{grid-template-columns:42px 1fr 42px}.gallery button,.gallery input{height:26px}
}
@container(max-width:510px){
 .pg{padding:12px 10px 24px}h2{font-size:22px;line-height:1.15}
 .gl{padding:0 10px 12px}.art{width:100%;float:none;margin:0 0 10px}
 .strip button{flex-basis:calc((100% - 8px)/3)}
 .buy{padding:14px 12px 27px}.buy h3{font-size:18px}.platforms svg{width:18px;height:18px}
 .price{right:10px}.price a,.price button,.price span{padding:0 9px;font-size:13px}
 .left{gap:36px}
}`;

  const el = (t, c, s) => {
    const e = document.createElement(t);
    if (c) e.className = c;
    if (s != null) e.textContent = s;
    return e;
  };
  // Keep the two platform lists independent. Some demos ship on fewer systems.
  const systems = [
    ['windows', 'Windows', 'M1 4l9-1.3V11H1zm11-1.6L23 1v10H12zM1 13h9v8.3L1 20zm11 0h11v10l-11-1.4z'],
    ['mac', 'macOS', 'M16.8 1c.2 2.6-1.9 5.1-4.6 5.2C12 3.6 14.5 1.2 16.8 1ZM21 8.2c-4.3 2.6-3.5 7.5.5 9-1.3 3.1-3.2 6-5.4 5.7-1.6-.2-2.2-1-4.2-1-1.8 0-2.9 1.2-4.4 1C4.8 22.6 1.8 16.6 2 12.6 2.2 8.8 4.8 6 8 6c1.8 0 3.1 1.2 4.2 1.2 1.4 0 2.6-1.3 4.8-1.2 1.6.1 3 .9 4 2.2Z'],
    ['linux', 'Linux', 'M12 1c-4 0-5 3.3-5 7 0 2-4.4 6.2-4 10L1 21l7 2 2-2h4l2 2 7-2-2-3c.4-3.8-4-8-4-10 0-3.7-1-7-5-7Zm-2 4a1 1.5 0 1 0 .01 0m4 0a1 1.5 0 1 0 .01 0M9 9l3-1.4L15 9l-3 2Zm-1 2q4 3.5 8 0l2 6-3 2H9l-3-2Z'],
  ];
  function platforms(os) {
    const row = el('div', 'platforms');
    for (const [id, name, path] of systems) {
      if (!os?.includes(id)) continue;
      const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
      icon.setAttribute('viewBox', '0 0 24 24');
      icon.setAttribute('role', 'img');
      icon.setAttribute('aria-label', name);
      icon.innerHTML = `<title>${name}</title><path fill-rule="evenodd" d="${path}"/>`;
      row.append(icon);
    }
    if (!row.childElementCount) row.append(el('small', '', 'Platforms unknown'));
    return row;
  }
  const featureIcons = [
    [/controller|dualsense|dualshock/i, 'M7 6h10q3 0 4 6l1 5q0 5-6-1H8q-6 6-6 1l1-5q1-6 4-6ZM6 11h4M8 9v4m7-2h.2m2-2h.2'],
    [/cloud/i, 'M6 19a5 5 0 0 1 0-10 7 7 0 0 1 13 1 4.5 4.5 0 0 1 0 9Z'],
    [/achievement/i, 'M6 3h12v5q0 7-6 7T6 8ZM6 5H2q0 7 5 7m11-7h4q0 7-5 7m-5 3v5m-4 1h8'],
    [/co-op|multi|pvp|sharing/i, 'M9 11a4 4 0 1 0-.01 0ZM2 20q0-6 7-6t7 6Zm14-16q6 3 0 7m2 3q4 1 4 6h-3'],
    [/single-player/i, 'M12 11a4 4 0 1 0-.01 0ZM4 21q0-7 8-7t8 7Z'],
  ];
  function feature(name) {
    const label = name.startsWith('#category_') ? name.slice(10).replaceAll('_', ' ').replace(/^./, c => c.toUpperCase()) : name;
    const item = el('li');
    const path = featureIcons.find(([pattern]) => pattern.test(name))?.[1] ?? 'M4 12l5 5L20 6';
    item.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`;
    item.append(label);
    return item;
  }
  let stop = () => {};
  function mount(host, g, muted = false) {
    stop();
    const root = host.shadowRoot ?? host.attachShadow({ mode: 'open' });
    root.textContent = '';
    root.append(el('style', '', css));
    const pg = el('div', 'pg');
    const store = el('div', 'store');
    if (g.background && /^https:\/\/[a-z0-9.-]+\.steamstatic\.com\//i.test(g.background)) {
      const bg = el('img', 'backdrop');
      bg.alt = '';
      bg.fetchPriority = 'low';
      bg.src = g.background;
      bg.onerror = () => bg.remove();
      store.append(bg);
    }
    store.append(pg);
    root.append(store);
    const title = el('h2', '', g.name);
    title.translate = false;
    pg.append(el('div', 'cr', `All Games > ${g.genres[0] ?? 'Indie'} Games > ${g.name}`), title);
    const top = el('div', 'top'),
      media = el('div'),
      view = el('div', 'view'),
      big = el('img', 'big'),
      strip = el('div', 'strip'),
      film = g.video ? trailer(g, muted) : null;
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
    const position = el('input');
    position.type = 'range';
    position.ariaLabel = 'Gallery item';
    position.min = 0;
    position.max = views.length - 1;
    const pick = i => {
      position.value = i;
      const thumb = strip.children[i];
      position.setAttribute('aria-valuetext', thumb.ariaLabel);
      strip.scrollLeft += thumb.getBoundingClientRect().left - strip.getBoundingClientRect().left - (strip.clientWidth - thumb.offsetWidth) / 2;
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
    if (views.length > 1) {
      const gallery = el('div', 'gallery');
      const arrow = dir => {
        const b = el('button', '', dir < 0 ? '◀' : '▶');
        b.ariaLabel = dir < 0 ? 'Previous media' : 'Next media';
        b.onclick = () => pick((+position.value + dir + views.length) % views.length);
        return b;
      };
      position.oninput = () => pick(+position.value);
      gallery.append(arrow(-1), position, arrow(1));
      media.append(gallery);
    }
    const gl = el('div', 'gl'),
      art = el('img', 'art');
    picture(art, g.cover ?? g.art);
    art.alt = '';
    gl.append(art, el('p', 'pitch', g.pitch));
    const dl = el('dl');
    for (const [k, v] of [
      ['Release Date:', releaseDate(g.out)],
      ['Developer:', g.dev],
      ['Publisher:', g.pub],
    ])
      dl.append(el('dt', '', k), el('dd', '', v));
    const tags = el('div', 'tags');
    g.genres.forEach(t => tags.append(el('span', '', t)));
    gl.append(dl);
    if (tags.childElementCount) gl.append(el('div', 'tagLabel', 'Genres'), tags);
    top.append(media, gl);
    const low = el('div', 'low'),
      left = el('div', 'left');
    if (g.demo) {
      const demo = el('div', 'buy demo'), action = el('div', 'price');
      const install = el('a', '', 'Install free demo');
      install.href = 'steam://install/' + g.demo;
      install.onclick = () => stop();
      action.append(install);
      demo.append(platforms(g.demoOs), el('h3', '', `Download ${g.name} Demo`), action);
      left.append(demo);
    }
    const buy = el('div', 'buy');
    buy.append(platforms(g.os), el('h3', '', `${g.price === 'Free To Play' ? 'Play' : 'Buy'} ${g.name}`));
    const price = el('div', 'price');
    price.append(el('span', '', g.price ?? 'Not for sale yet'));
    if (g.price === 'Free To Play') {
      const play = el('a', '', 'Play Game');
      play.href = 'steam://run/' + g.id;
      play.onclick = () => stop();
      price.append(play);
    } else if (g.price) {
      const action = el('button', '', 'Add to Cart');
      action.disabled = true;
      action.title = 'Steam link available after your guess';
      price.append(action);
    }
    buy.append(price);
    const more = el('div');
    more.append(el('h3', 'hd', 'About this game'), about(g));
    left.append(buy, more);
    const ul = el('ul', 'features');
    for (const name of new Set(g.features)) ul.append(feature(name));
    low.append(left);
    if (ul.childElementCount) low.append(ul);
    pg.append(top, low);
    return {
      stop: () => stop(),
      setMuted: value => film?.setMuted(value),
      reveal() {
        if (price.querySelector('a[target]')) return;
        const pct = g.count && g.facts?.pct != null ? ' · ' + g.facts.pct + '% positive' : '';
        dl.prepend(el('dt', '', 'All reviews:'), el('dd', 'reviews',
          num(g.count) + (g.count === 1 ? ' review' : ' reviews') + pct));
        const a = el('a', '', 'View on Steam ↗');
        a.href = url(g);
        a.target = '_blank';
        a.rel = 'noreferrer';
        price.querySelector('button, a')?.remove();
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
  // show a spinner that never ends.
  function trailer(g, muted) {
    const box = el('div'),
      v = el('video', 'big'),
      play = el('button', 'play'),
      bad = el('p', 'bad', 'Couldn’t play the trailer.');
    let hls = null;
    play.ariaLabel = 'Play trailer';
    play.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 3v18l15-9z"/></svg>';
    v.addEventListener('playing', trailerStarted);
    v.playsInline = true;
    v.muted = muted;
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
      v.controls = true;
      if (self.Hls?.isSupported()) {
        hls = new Hls({ startPosition: at || -1 });
        hls.on(Hls.Events.ERROR, (_, { fatal }) => {
          if (fatal) failed();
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
      setMuted(value) { v.muted = value; },
      show(on) {
        box.hidden = !on;
        if (!on) v.pause();
      },
    };
  }
  const url = g => `https://store.steampowered.com/app/${g.id}/`;
  return { mount, url };
})();
