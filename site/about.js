import { Skip } from './skip.js';

// Draws a stored description. It began as someone else's HTML, so nothing in it goes straight onto the page:
// it's read in an inert document, and only the tags and attributes below are built again from scratch.
export const describe = (() => {
  const TAGS = {
    P: 'p',
    BR: 'br',
    H1: 'h4',
    H2: 'h4',
    H3: 'h5',
    H4: 'h5',
    H5: 'h5',
    H6: 'h5',
    UL: 'ul',
    OL: 'ol',
    LI: 'li',
    BLOCKQUOTE: 'blockquote',
    HR: 'hr',
    TABLE: 'table',
    THEAD: 'thead',
    TBODY: 'tbody',
    TR: 'tr',
    TD: 'td',
    TH: 'th',
    STRONG: 'strong',
    B: 'b',
    EM: 'em',
    I: 'i',
    U: 'u',
    S: 's',
    STRIKE: 's',
  };
  const still = matchMedia('(prefers-reduced-motion:reduce)');
  // Clips load and play only while they're on screen.
  const seen = new IntersectionObserver(
    all =>
      all.forEach(({ target, isIntersecting }) => {
        if (isIntersecting && !still.matches) target.play().catch(() => {});
        else target.pause();
      }),
    { rootMargin: '200px' },
  );
  const url = s => {
    try {
      const u = new URL(s);
      return u.protocol === 'https:' && /(?:^|\.)steamstatic\.com$/.test(u.hostname) ? u.href : '';
    } catch {
      return '';
    }
  };
  const make = (tag, props) => Object.assign(document.createElement(tag), props);
  const size = (from, to) => {
    for (const k of ['width', 'height']) if (/^\d{1,5}$/.test(from.getAttribute(k))) to.setAttribute(k, from.getAttribute(k));
    return to;
  };
  function build(node) {
    if (node.nodeType === Node.TEXT_NODE) return [node.data];
    if (node.nodeType !== Node.ELEMENT_NODE) return [];
    if (node.tagName === 'IMG') {
      // A moving picture brings a still of itself, for people who've asked for less motion.
      const src = (still.matches && url(node.getAttribute('poster'))) || url(node.getAttribute('src'));
      return src && ![src, node.getAttribute('src')].some(Skip.has)
        ? [size(node, make('img', { loading: 'lazy', alt: '', referrerPolicy: 'no-referrer', src }))]
        : [];
    }
    if (node.tagName === 'VIDEO') {
      const files = [...node.querySelectorAll('source')].map(x => url(x.getAttribute('src'))).filter(Boolean);
      // A clip comes in several formats. If one is on the list, they all show the same thing.
      if (!files.length || [...files, node.getAttribute('poster')].some(Skip.has)) return [];
      const v = size(
        node,
        make('video', {
          muted: true,
          loop: true,
          playsInline: true,
          preload: 'none',
          controls: still.matches,
          poster: url(node.getAttribute('poster')),
        }),
      );
      v.append(...files.map(src => make('source', { src })));
      seen.observe(v);
      return [v];
    }
    if (!TAGS[node.tagName] || (/^(P|H\d|UL|OL)$/.test(node.tagName) && Skip.passage(node.textContent))) return [];
    const e = make(TAGS[node.tagName]);
    if (node.getAttribute('align') === 'center') e.style.textAlign = 'center';
    e.append(...[...node.childNodes].flatMap(build));
    return [e];
  }
  return html => {
    seen.disconnect();
    return [...new DOMParser().parseFromString(html, 'text/html').body.childNodes].flatMap(build);
  };
})();
