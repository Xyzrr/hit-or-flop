import { $, bodyClass } from './dom.js';

// Past review counts are the best evidence, so they come before demos and news posts.
// A sentence that leans on the one before it moves with it.
const RECORD = /(\bhad|\() ?(only |just )?(about |nearly |almost |more than |over )?[\d,]+( reviews?)?\b(?! wishlists| followers| backers)|\breleased\b.*\bgames?\b/;
const LEANS = /^(The most reviewed|The other|The label|Its?|They|Their|Another|Both|That|Those|These)\b/;
export function strongestFirst(text) {
  if (!text) return text;
  const groups = [];
  for (const s of text.split(/(?<=[a-z0-9)]{2}[.])\s+(?=[A-Z])/)) {
    if (groups.length && LEANS.test(s)) groups.at(-1).push(s);
    else groups.push([s]);
  }
  const strong = g => RECORD.test(g.join(' '));
  return [...groups.filter(strong), ...groups.filter(g => !strong(g))].flat().join(' ');
}

// On a phone the note sits above the store page, so it opens at two lines to keep the game in view.
let open = false;
export function fitNote() {
  const memo = $('memo'), text = $('memoText'), more = $('memoMore');
  memo.classList.remove('brief');
  more.hidden = true;
  if (memo.parentNode !== $('folder') || !bodyClass.contains('reading') || memo.hidden) return;
  memo.classList.add('brief');
  const long = text.scrollHeight > text.clientHeight + 2;
  memo.classList.toggle('brief', long && !open);
  more.hidden = !long;
  more.textContent = open ? 'Less' : 'More';
  more.setAttribute('aria-expanded', open);
}
export function showNote(note) {
  open = false;
  $('memoText').textContent = note;
  $('memo').hidden = !note;
}
$('memo').onclick = () => {
  if ($('memoMore').hidden || String(getSelection())) return;
  open = !open;
  fitNote();
};
// The real font can wrap differently from the fallback.
document.fonts?.ready.then(fitNote);
