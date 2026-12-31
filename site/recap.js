import { copyPreview } from './copyPreview.js';
import { modal } from './navigation.js';
import { suggestGame } from './suggest.js';
import { track } from './analytics.js';
import { celebrate } from './ceremony.js';
import { socialRecap, refreshRecap, addChallenger, inviteOption, groupChallenge } from './social.js';
import { openDetails } from './details.js';
import { curve } from './distribution.js';
import { outcomes, play, points, saved, setMode } from './state.js';
import { layout, reset } from './layout.js';
import { $, el } from './dom.js';
import { TIERS, encode, encodeFree, estimate, num, roundTitle } from './rules.js';
import { untilMidnight } from './format.js';
import { playAgain } from './free.js';
import { World } from './world/world.js';

const PAGE = 'https://www.flopcast.io/';

function titleLabel(score) {
  const label = el('strong', 'roundTitle', roundTitle(score));
  label.dataset.tier = Math.min(5, Math.floor(score / 100));
  if (score === 600) label.classList.add('perfect');
  return label;
}

export function recap(finished = false) {
  play.token++;
  reset();
  setMode('recap');
  play.guess = null;
  const g = play.run.g,
    o = outcomes(g),
    sum = points(o),
    R0 = $('recap'),
    // One card per question: how did I do, how did friends do, what did I miss?
    score = el('section', 'recapCard'),
    list = el('section', 'recapCard'),
    them = play.rival && outcomes(play.rival.guesses),
    nm = play.rival?.name || 'Your friend';
  track('recap_viewed', { score: sum, just_finished: finished });
  R0.innerHTML = '';
  R0.hidden = false;
  $('results').scrollTop = 0;
  if (them) {
    const t = points(them),
      win = sum > t,
      tie = sum === t;
    score.append(el('h1', '', tie ? 'A dead heat.' : win ? 'You win.' : `${nm} wins.`));
    const d = el('div', 'duel');
    for (const [who, v, w] of [
      ['You', sum, win],
      ['and', null],
      [nm, t, !win && !tie],
    ]) {
      if (v == null) {
        d.append(el('span', '', 'to'));
        continue;
      }
      const c = el('div', w ? 'win' : '');
      c.append(el('b', '', v), el('span', '', who), titleLabel(v));
      d.append(c);
    }
    score.append(d);
    if (play.rival.invite || play.rival.group) score.append(addChallenger(play.rival));
  } else {
    const t = el('h1', 'sum', num(sum));
    t.append(el('small', '', ' / 600'));
    const heading = el('div', 'roundHeading');
    heading.append(t, titleLabel(sum));
    score.append(heading);
  }
  const key = el('div', 'nums key');
  key.append(el('b', '', 'Actual reviews'), el('i', '', 'Your guess'));
  list.append(key);
  play.games.forEach((G, i) => {
    const r = el('button', 'row'),
      im = new Image(),
      t = el('span'),
      x = o[i];
    r.setAttribute('aria-haspopup', 'dialog');
    r.onclick = () => openDetails(i, o, them);
    im.src = G.art;
    im.alt = '';
    const q = el('small', 'nums');
    q.append(el('b', '', num(x.count)), el('i', '', num(x.guess)));
    q.ariaLabel = `${num(x.count)} reviews. You said ${num(x.guess)}.`;
    const title = el('b', '', G.name);
    title.translate = false;
    t.append(title, q);
    if (x.jackpot) t.append(el('small', 'star', '★ Exact'));
    const e = el('em'), award = el('strong', '', '+' + x.pts);
    award.dataset.tier = x.tier;
    e.append(award);
    if (them) e.append(el('span', 'their', `${nm.slice(0, 12)} +${them[i].pts}`));
    r.append(im, t, e);
    list.append(r);
  });
  const summary = play.free ? 'Free play · Six games' : `Daily #${play.day.number}` +
    (!play.archived && saved.streak ? ` · ${saved.streak}-day streak` : '');
  const bins = estimate(play.games.map(game => game.facts.guesses));
  score.append(el('p', 'dailySummary', summary));
  if (bins) score.append(curve(sum, bins));
  score.append(sharing(g, o, sum));
  R0.append(score);
  if (!play.free) {
    if (!play.archived) R0.append(socialRecap());
    if (saved.exact.length) list.append(el('p', 'star', `★ ${saved.exact.length} exact hit${saved.exact.length > 1 ? 's' : ''}`));
  }
  // Below the cards, because none of it is about these six games.
  const foot = el('footer', 'foot'), more = el('div');
  if (!play.free) {
    foot.append(el('b', '', play.archived ? 'Past challenge · ' + play.day.day : 'New games in ' + untilMidnight()));
    const suggest = el('button', 'suggest', 'Suggest a game');
    suggest.setAttribute('aria-haspopup', 'dialog');
    suggest.onclick = suggestGame;
    more.append(suggest);
  }
  const privacy = el('a', '', 'Privacy');
  privacy.href = '/privacy';
  more.append(privacy, el('span', '', 'Not affiliated with Valve or Steam.'));
  foot.append(more);
  R0.append(list, foot);
  refreshRecap();
  layout();
  World.live(false);
  if (finished) celebrate(o, sum);
  $('sr').textContent = `${sum} points out of 600. ${roundTitle(sum)}.`;
}

async function copyMessage(message, preview, sum) {
  let copied = false;
  try {
    await navigator.clipboard.writeText(message);
    copied = true;
  } catch {} // Show selectable text when clipboard access is unavailable.
  preview.hidden = copied;
  if (copied) track('result_shared', { method: 'copy', score: sum });
  else {
    preview.textContent = message;
    getSelection().selectAllChildren(preview);
  }
  return copied;
}

function sharing(g, o, sum) {
  const actions = el('div', 'roundActions');
  const launch = el('button', 'go', play.rival ? 'Challenge someone else' : 'Challenge a friend');
  launch.id = 'challengeFriend';
  launch.setAttribute('aria-haspopup', 'dialog');
  const box = el('dialog', 'dareBox');
  const close = el('button', '', '×');
  close.ariaLabel = 'Close';
  close.id = 'closeChallenge';
  const heading = el('h2', '', launch.textContent);
  heading.id = 'challengeTitle';
  box.setAttribute('aria-labelledby', heading.id);
  close.onclick = () => box.close();
  box.onclose = () => box.remove();
  const copy = el('button', 'go', 'Copy challenge');
  copy.id = 'copyResult';
  const share = el('button', 'go', 'Share…');
  share.id = 'shareResult';
  const grid = o.map(x => x.jackpot ? '⭐' : TIERS[x.tier][3]).join('');
  const url = name => play.free
    ? `${PAGE}?challenge=${encodeURIComponent(encodeFree(play.games.map(game => game.id), g, name))}`
    : `${PAGE}?day=${play.day.day}&challenge=${encodeURIComponent(encode(play.day.number, g, name))}`;
  const title = play.free ? 'Free play' : '#' + play.day.number;
  const text = `Flopcast ${title} 🎟️\n${sum}/600 · ${roundTitle(sum)}\n${grid}\n`;
  if (play.rival) {
    const native = !!navigator.share && matchMedia('(pointer: coarse)').matches;
    const label = native ? 'Share result' : 'Copy result';
    const reply = el('button', 'go shareDuel', label);
    const preview = el('p', 'note duelFeedback');
    preview.hidden = true;
    preview.role = 'status';
    const other = points(outcomes(play.rival.guesses));
    const result = sum === other ? 'We tied' : sum > other ? 'I won' : 'I lost';
    // Reply without forwarding anyone's invitation or display name.
    const message = `Flopcast ${title} 🎟️\n${result}! ${sum}–${other}\n${grid}\n${url()}`;
    if (!native) copyPreview(reply, () => message);
    let reset;
    reply.onclick = async () => {
      if (native) {
        try {
          await navigator.share({ text: message });
          track('result_shared', { method: 'native', score: sum });
          return;
        } catch (e) {
          if (e.name === 'AbortError') return;
        }
      }
      const copied = await copyMessage(message, preview, sum);
      reply.textContent = copied ? 'Copied!' : 'Copy selected text';
      clearTimeout(reset);
      reset = setTimeout(() => { reply.textContent = label; }, 2000);
    };
    launch.className = 'anotherChallenge';
    actions.append(reply, keepPlaying(), preview, launch);
  } else {
    actions.append(launch, keepPlaying());
  }
  const preview = el('p', 'note');
  const create = groupChallenge(box, launch);
  const option = inviteOption(copy, share, create, () => refreshPreview());
  const message = () => text + option.line() + url(option.sender()) + option.suffix();
  const refreshPreview = copyPreview(copy, message);
  preview.hidden = true;
  const status = el('span', 'shareStatus');
  status.role = 'status';
  let resetCopy;
  copy.onclick = async () => {
    const copied = await copyMessage(message(), preview, sum);
    status.textContent = copied ? '' : 'Copy the selected result';
    clearTimeout(resetCopy);
    copy.textContent = copied ? 'Copied!' : 'Copy challenge';
    resetCopy = setTimeout(() => { copy.textContent = 'Copy challenge'; }, 2000);
  };
  share.onclick = async () => {
    if (navigator.share) {
      try {
        await navigator.share({ text: message() });
        track('result_shared', { method: 'native', score: sum });
        return;
      } catch (e) {
        if (e.name === 'AbortError') return;
      }
    }
    copy.click();
  };
  const resetMessage = () => {
    clearTimeout(resetCopy);
    copy.textContent = 'Copy challenge';
    preview.hidden = true;
    status.textContent = '';
  };
  launch.onclick = () => {
    track('share_opened', { score: sum });
    resetMessage();
    option.reset();
    actions.append(box);
    modal(box, () => $('challengeFriend').click());
    heading.tabIndex = -1;
    heading.focus();
    option.refresh();
  };
  const header = el('div', 'challengeHead');
  header.append(heading, close);
  box.append(header, el('p', 'shareIntro', 'Send your score and a link to play the same six games.'),
    option.label, copy, share, status, preview, create);
  option.label.onchange = resetMessage;
  return actions;
}

function keepPlaying() {
  const keep = el('button', 'go', 'Keep playing');
  keep.id = 'keepPlaying';
  if (play.free && !play.challenge) {
    const actions = el('div', 'freeActions');
    const change = el('button', 'link', 'Change filters');
    keep.id = 'again';
    keep.onclick = playAgain;
    change.id = 'changeFilters';
    change.onclick = () => $('freeplay').click();
    actions.append(keep, change);
    return actions;
  }
  if (play.archived && !play.free) {
    keep.textContent = 'Play today’s Daily';
    keep.onclick = () => $('daily').click();
  } else {
    keep.setAttribute('aria-haspopup', 'dialog');
    keep.setAttribute('aria-controls', 'filters');
    keep.onclick = () => $('freeplay').click();
  }
  return keep;
}
