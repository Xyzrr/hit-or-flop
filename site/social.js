import { copyPreview } from './copyPreview.js';
import { linkCode, clearLink } from './links.js';
import { guestCreated } from './analytics.js';
import { knowsDemo } from './demoHint.js';
import { modal, layer, dismissed } from './navigation.js';
import { TIERS } from './rules.js';
import { $, el } from './dom.js';
import { play, saved, store } from './state.js';
import { remember } from './mix.js';
import { readSave } from './save.js';
import { active, completed, restore } from './account.js';
import { layout } from './layout.js';
import { Data } from './data.js';

const api = convex.anyApi.social, client = new convex.ConvexHttpClient(CONVEX_URL);
const token = (n = 16) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => b.toString(16).padStart(2,'0')).join('');
function session() {
  try { return active()?.session || localStorage.flopcastGuest; }
  catch { return undefined; }
}
const panel = $('socialBody'), dialog = $('social');
const text = s => el('p', '', s);
const title = s => el('h2', '', s);
const invite = () => {
  // Group links end with the code of whoever copied them. Older ones don't.
  const m = /^(friend|group)-([a-f0-9]{32})(?:~([a-f0-9]{32}))?$/.exec(linkCode('invite'));
  return m && { kind: m[1], token: m[2], ...m[1] === 'group' && m[3] && { from: m[3] } };
};
function error(e) {
  if (String(e.data).includes('Session expired')) {
    panel.replaceChildren(title('Sign in again'),text('Your account save is still here.'),button('Return to guest',()=>{
      if (active()) localStorage.removeItem('flopcastAccount');
      else localStorage.removeItem('flopcastGuest');
      location.reload();
    }));
  }
  $('socialError').textContent = typeof e.data === 'string' ? e.data : 'Couldn’t connect. Please try again.';
}
function button(label, fn, style = '') {
  const b = el('button', style, label);
  b.onclick = actionHandler(b, fn);
  return b;
}
function actionHandler(b, fn) {
  return async () => {
    b.disabled = true;
    $('socialError').textContent = '';
    try { await fn(b); } catch (e) { error(e); } finally { b.disabled = false; }
  };
}
function input(label, maxLength = 24) {
  const field = el('input');
  field.placeholder = field.ariaLabel = label;
  field.maxLength = maxLength;
  field.minLength = 2;
  field.required = true;
  return field;
}
// When a crowd arrives at once the server can turn some of it away. Repeating these is harmless, so try again shortly.
async function persist(name, args) {
  for (let tries = 0; ; tries++) {
    try { return await client.mutation(name, args); }
    catch (e) {
      if (e.data !== undefined || e instanceof TypeError || tries === 3) throw e;
      await new Promise(done => setTimeout(done, (300 << tries) * (1 + Math.random())));
    }
  }
}
async function syncToday() {
  const rounds = completed(saved).filter(r => r.day === Data.today());
  if (rounds.length) await persist(api.sync, { session: session(), rounds });
}
// The latest boards, so Friends opens complete and refreshes behind the scenes.
const boards = new Map();
const profileLabel = data => data.linked && active() ? 'Signed in as ' + data.name : data.name + ' (Guest)';
const boardKey = group => [session(),Data.today(),group].join();
async function fetchBoard(group) {
  const key = boardKey(group);
  const data = await client.query(api.board, { session: session(), day: Data.today(), group });
  boards.set(key,data);
  if (key === boardKey(group)) {
    const friends = $('friends'), signedIn = data.linked && active();
    const profile = friends.querySelector('.navProfile') || el('span','navProfile');
    profile.ariaHidden = 'true';
    const name = el('bdi','navName',data.name);
    profile.replaceChildren();
    if (signedIn) profile.append(el('span','profileInitial',Array.from(data.name)[0].toUpperCase()));
    profile.append(name);
    if (!signedIn) profile.append(el('span','guestLabel','(Guest)'));
    friends.append(profile);
    friends.title = friends.ariaLabel = 'Friends · ' + profileLabel(data);
  }
  if (!group && key === boardKey()) showActivity(data);
  return data;
}
async function board(group) {
  await syncToday();
  return fetchBoard(group);
}
const tierForPoints = points => TIERS.findIndex(([, award]) => award === points);
// One line per player. Choosing one opens their page.
const memberCount = data => data.members ?? data.rows.length;
const membersLabel = data => memberCount(data).toLocaleString() + (memberCount(data) === 1 ? ' member' : ' members');
function standings(data, choose, compact = false) {
  // In a group too big to list, the server sends the leaders and whoever is around you, with their ranks.
  const list = el('div','standings' + (memberCount(data) > 99 ? ' wide' : ''));
  const mine = data.rows.find(r => r.self);
  const start = compact ? Math.max(0, Math.min(data.rows.length - 3, data.rows.indexOf(mine) - 1)) : 0;
  let rank = 0;
  for (const [index, row] of data.rows.entries()) {
    if (row.score !== null && row.score !== data.rows[index - 1]?.score) rank = row.rank ?? index + 1;
    if (compact && (index < start || index >= start + 3)) continue;
    if (row.gap && !compact) list.append(el('div','rankGap','⋯'));
    const line = el('button','player' + (row.self ? ' self' : ''));
    line.dataset.id = row.id;
    line.onclick = () => choose(row);
    const squares = el('span','squares');
    squares.ariaHidden = 'true';
    for (const points of row.points ?? []) {
      const square = el('i');
      square.dataset.tier = tierForPoints(points);
      squares.append(square);
    }
    const player = el('span','playerName');
    player.append(el('b','',row.name + (row.self ? ' (you)' : '')));
    if (row.organizer) player.append(el('small','organizer','Organizer'));
    line.append(el('span','rank',row.score === null ? '' : rank.toLocaleString()),player,squares,
      el('strong',row.score === null ? 'waiting' : '',row.score ?? (row.done ? 'Finished' : 'Yet to play')));
    list.append(line);
  }
  return list;
}
// Points for each game, plus the guesses once you've both finished the same six.
function breakdown(row, mine, self) {
  const games = !play.archived && play.day?.day === Data.today() && play.day.games;
  const table = el('table'), compare = games && row.guesses && mine;
  const add = (cells, points) => {
    const tr = el('tr');
    for (const value of cells) tr.append(el(points === undefined ? 'th' : 'td','',value?.toLocaleString()));
    const pay = el(points === undefined ? 'th' : 'td');
    if (points !== undefined) {
      const award = el('span','award','+' + points);
      award.dataset.tier = tierForPoints(points);
      pay.append(award);
    }
    tr.append(pay);
    table.append(tr);
  };
  if (compare) add(self ? ['Game','You','Actual'] : ['Game','Them','You','Actual']);
  row.points.forEach((points,i) => add([games && mine ? games[i].name : 'Game ' + (i + 1),
    ...compare ? [row.guesses[i],...self ? [] : [mine[i]],games[i].count] : []],points));
  return table;
}
// A bar for each of their recent Dailies, with a gap for each one missed and a dot for your score that day.
function recentDays(p) {
  const at = day => Date.parse(day) / 864e5, last = at(p.end), first = at(p.recent[0].day);
  const date = n => new Date(n * 864e5).toLocaleDateString('en',{month:'short',day:'numeric',timeZone:'UTC'});
  const figure = el('div','history'), bars = el('div','historyBars'), note = el('div','historyNote');
  const range = () => note.replaceChildren(el('span','',date(first)),el('span','',last === at(Data.today()) ? 'Today' : date(last)));
  for (let n = first; n <= last; n++) {
    const day = p.recent.find(r => at(r.day) === n);
    if (!day) { bars.append(el('i')); continue; }
    const bar = el('button'), fill = el('b');
    fill.dataset.tier = Math.min(5,Math.floor(day.score / 100));
    fill.style.height = day.score / 6 + '%';
    bar.append(fill);
    if (day.mine !== null) {
      const dot = el('u');
      dot.style.bottom = day.mine / 6 + '%';
      bar.append(dot);
    }
    const label = date(n) + ' · ' + (day.mine === null ? day.score : 'Them ' + day.score + ' · You ' + day.mine);
    bar.ariaLabel = label;
    bar.onmouseenter = bar.onfocus = bar.onclick = () => note.replaceChildren(el('span','',label));
    bar.onblur = range;
    bars.append(bar);
  }
  bars.onmouseleave = range;
  figure.style.maxWidth = Math.max(110,(last - first + 1) * 44) + 'px'; // a new player's few bars stay slim
  range();
  figure.append(bars,note);
  return figure;
}
function rivalry({ wins, losses, both }) {
  if (!both) return '';
  if (both === 1) return wins ? 'You won your only matchup.' : losses ? 'They won your only matchup.' : 'You tied your only matchup.';
  if (wins === losses) return 'You’re even after ' + both + ' Dailies.';
  return wins > losses ? `You’ve beaten them ${wins} of ${both} times.` : `They’ve beaten you ${losses} of ${both} times.`;
}
// Whether your group invites also make you friends, which not everyone wants with everyone they invite. It's remembered.
const befriending = () => localStorage.flopcastInviteFriends !== 'off';
function befriendOption() {
  const label = el('label','withInvite'), check = el('input');
  check.type = 'checkbox';
  check.className = 'withFriends';
  check.checked = befriending();
  check.onchange = () => { localStorage.flopcastInviteFriends = check.checked ? 'on' : 'off'; };
  label.append(check,'Friend people you invite');
  return label;
}
// Copies a message to paste into a chat. Group invites can also carry the code of whoever copied them.
function share(data, group) {
  const link = () => location.origin + '/?invite=' + (!group ? 'friend-' + data.invite : 'group-' + group.invite + (befriending() ? '~' + data.invite : ''));
  const message = group ? 'Join my Flopcast group “' + group.name + '” and see who wins each day:' :
    'Add me on Flopcast and we can compare scores every day:';
  const contents = () => message + '\n' + link();
  let reset, label;
  const invite = button(group ? 'Copy group invite' : 'Invite friends', async b => {
    const text = contents();
    try {
      await navigator.clipboard.writeText(text);
      label ??= b.textContent;
      b.textContent = 'Invite copied!';
      clearTimeout(reset);
      reset = setTimeout(() => { b.textContent = label; }, 2000);
    } catch { prompt('Copy your invitation', text); }
  }, 'primary');
  copyPreview(invite, contents);
  return invite;
}
function icon(label, path, action) {
  const b = button('',action,'socialIcon');
  b.title = b.ariaLabel = label;
  b.innerHTML = '<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="' + path + '"/></svg>';
  return b;
}
const gear = 'M10 2h4l.6 2.6 2 .9 2.4-1.1 2.6 3.4-1.8 2v3.9l1.8 2-2.6 3.6-2.4-1.1-2 .9L14 22h-4l-.6-2.9-2-.9L5 19.3l-2.6-3.6 1.8-2V9.8l-1.8-2L5 4.4l2.4 1.1 2-.9z M15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0';
const refresh = 'M20 10a8 8 0 1 0-1 6M20 4v6h-6';

// Holds the shape of what's coming, so the popup doesn't jump when it arrives.
function placeholder(link) {
  const bone = name => el('div','bone ' + name);
  panel.replaceChildren(title(link ? 'You’re invited' : 'Friends'));
  if (!link) panel.append(el('h3','boneHeading','Today’s Daily'));
  panel.append(...Array.from({length:3},()=>bone('boneRow')),bone('boneButton'));
  const status = el('p','boneStatus','Loading…');
  status.role = 'status';
  panel.append(status);
}

// Each change of view takes a number. A slow answer for an earlier view is dropped.
let view = 0;
// Shows the last known board at once, then replaces it only if something changed.
const playerRow = id => [...panel.querySelectorAll('.player')].find(x => x.dataset.id === id);
async function showCached(group) {
  const cached = !invite() && session() && boards.get(boardKey(group));
  if (!cached) return show(group);
  const turn = ++view, before = JSON.stringify(cached);
  render(cached,group);
  const fresh = await board(group);
  if (turn !== view || JSON.stringify(fresh) === before) return;
  const at = document.activeElement?.dataset.id;
  render(fresh,group);
  if (at) playerRow(at)?.focus();
}

async function show(group) {
  const turn = ++view;
  const link = invite();
  const who = session();
  if (link || !who) {
    const [name,sender,mine] = !link ? [] : await Promise.all([
      client.query(api.preview,{ kind:link.kind, token:link.token }),
      // Empty for your own link, or if you're already friends.
      link.from && client.query(api.preview,{ kind:'friend', token:link.from, session:who }),
      who && link.kind === 'group' && fetchBoard(),
    ]);
    if (turn !== view) return;
    const joined = mine && mine.groups.find(g => g.invite === link.token);
    if (joined && !sender) {
      clearLink('invite');
      return show(joined.id);
    }
    if (link && !name) return panel.replaceChildren(title('Invitation expired'),text('Ask for a new link.'));
    if (!link) return start();
    if (!who) return welcome(link,name,sender);
    const adding = link.kind === 'friend' || joined;
    panel.replaceChildren(title(adding ? 'Add ' + (joined ? sender : name) + '?' : 'Join ' + name + '?'),
      button(adding ? 'Add friend' : 'Join group',async () => {
        group = await join(link);
        playNext = !!group && canPlay();
        await show(group);
      },'primary'),
      el('p','socialNote',(sender && !joined ? 'You’ll also be friends with ' + sender + '. ' : '') + 'Friends can see your scores.'));
    return;
  }
  const data = await board(group);
  if (turn === view) render(data,group);
}

// Opening Friends without a profile, or taking a dare with a social invitation.
// Carry acceptance through the sign-in reload for this invitation only.
function start(dare) {
  const field = input('Your display name');
  const signIn = el('div','saveProfile'), guest = el('form','guestProfile');
  const note = el('p','socialNote',dare ? dareTerms(dare).textContent : 'Friends can see your scores.');
  const proceed = el('button','primary',dare ? 'Take the dare' : 'Create guest profile');
  const submit = actionHandler(proceed, async () => {
    try { if (!session()) await registerGuest(field.value); }
    catch (e) {
      if (!dare || e.data !== undefined) throw e;
      delete dare.club;
      delete dare.friend; // couldn't connect, so just play
    }
    if (!dare) return show();
    dialog.close();
    $('start').click();
  });
  guest.onsubmit = event => {
    event.preventDefault();
    if (!proceed.disabled) submit();
  };
  const fallback = button('Continue as guest',()=>{
    if (signIn.isConnected) note.remove(); // it was on the step before
    signIn.remove();
    fallback.replaceWith(field,proceed);
    guest.append(el('p','socialNote','Your guest profile stays in this browser. Clearing site data can remove access.'));
    field.focus();
  },'quiet');
  fallback.type = 'button';
  guest.append(fallback);
  panel.replaceChildren(title(dare ? 'Who’s taking the dare?' : creating ? 'Create a group' : 'Friends'),signIn,guest,note);
  google(signIn,field,undefined,dare).catch(()=>false).then(available=>{
    if (!available && fallback.isConnected) fallback.click();
  });
}

// Accepting an invitation without a profile: pick a name and go straight into today's six.
// There's nothing to save yet, so signing in waits until they've finished.
function welcome(link, name, sender) {
  const field = input('Your display name'), form = el('form','guestProfile');
  const from = link.kind === 'friend' ? name : sender;
  const proceed = el('button','primary',canPlay() ? 'Join and play' : 'Join');
  const submit = actionHandler(proceed, async () => {
    if (!session()) await registerGuest(field.value);
    const group = await join(link);
    if (!canPlay()) return show(group);
    fetchBoard().catch(()=>{});
    dialog.close();
    $('start').click();
  });
  form.onsubmit = event => {
    event.preventDefault();
    if (!proceed.disabled) submit();
  };
  form.append(field,proceed);
  const account = button('Already have an account? Sign in',async () => {
    const box = el('div');
    const back = button('Continue as guest',()=>show(),'quiet');
    panel.replaceChildren(title('Sign in'),box,back);
    if (!await google(box,field,[text('Then you can join with your account.')]).catch(()=>false) && back.isConnected)
      back.before(text('Google sign-in isn’t available right now.'));
  },'quiet');
  panel.replaceChildren(title(link.kind === 'friend' ? from + ' invited you to Flopcast' : from ? from + ' invited you to ' + name : 'Join ' + name + '?'));
  if (!completed(saved).length && !saved.g.length)
    panel.append(text('Guess how popular six Steam games got. Everyone plays the same six each day.'));
  panel.append(form,el('p','socialNote',link.kind === 'friend' ? 'Friends can see your scores.' :
    (from ? 'You’ll also be friends with ' + from + '. ' : '') + 'Group members can see your scores.'),account);
}
const canPlay = () => play.mode === 'home' && !play.free && !completed(saved).some(r => r.day === Data.today());
async function join(link) {
  const group = await persist(api.join,{ session:session(), ...link }) || undefined;
  clearLink('invite');
  if (group) localStorage.flopcastGroup = group;
  return group;
}

// Set for the first look at a group you've just joined, where playing comes before inviting.
let playNext = false;
function render(data, group) {
  dismissed('settings');
  dismissed('player');
  const who = session();
  const club = data.groups.find(g => g.id === group);
  const manage = async (change, next = group) => {
    await client.mutation(api.manage,{session:who,change});
    await show(next || undefined);
  };
  const header = el('div','socialHeading');
  const identity = el('div');
  identity.append(title('Friends'), el('small','profileName',profileLabel(data)));
  header.append(identity,icon('Settings',gear,settingsView));
  panel.replaceChildren(header);
  const create = button(data.groups.length ? '+' : '+ Create group',()=>nameForm(create,'Create group'),data.groups.length ? 'addGroup' : 'quiet');
  if (data.groups.length) {
    create.title = create.ariaLabel = 'Create group';
    const row = el('div','groupNav');
    const tabs = el('div','socialTabs');
    for (const g of [{name:'Friends'},...data.groups]) {
      const tab = button(g.name,()=>showCached(g.id),group === g.id ? 'selected' : '');
      tab.ariaPressed = String(group === g.id);
      tabs.append(tab);
    }
    row.append(tabs,create);
    panel.append(row);
    const selected = tabs.querySelector('.selected');
    if (selected) tabs.scrollLeft = selected.offsetLeft;
  }
  const heading = el('div','dailyHeading');
  heading.append(el('h3','','Today’s Daily'),icon('Refresh',refresh,()=>show(group)));
  if (club) heading.lastChild.before(el('small','profileName',membersLabel(data)));
  const empty = !club && data.rows.length === 1 && !data.rows[0].done;
  panel.append(heading,empty ? el('p','emptyFriends','Invite friends to compare scores.') : standings(data,playerView));
  const actions = el('div','inviteActions');
  if (playNext) actions.append(button(saved.g.length ? 'Keep going' : 'Play today’s six',()=>{
    dialog.close();
    $('start').click();
  },'primary'));
  else actions.append(share(data,club));
  if (club && !playNext) actions.append(befriendOption());
  if (!data.groups.length) actions.append(create);
  panel.append(actions);
  if (creating && dialog.open) {
    creating = false;
    nameForm(create,'Create group');
  }

  function nameForm(trigger, heading, initial = '', personal = false) {
    view++;
    const form = el('form','groupForm'), field = personal ? input('Your display name') : input('Group name',40);
    field.value = initial;
    const previous = [...panel.children];
    const goBack = !initial && backToChallenge;
    const cancel = button('Cancel',()=>{
      if (goBack) {
        dialog.close();
        return goBack();
      }
      panel.replaceChildren(...previous);
      trigger.focus();
    },'quiet');
    cancel.type = 'button';
    const submit = el('button','primary',initial ? 'Save' : 'Create group');
    form.onsubmit = async e => {
      e.preventDefault();
      submit.disabled = cancel.disabled = true;
      try {
        if (initial) {
          const change = personal ? {displayName:field.value} : {group,name:field.value};
          await client.mutation(api.manage,{session:who,change});
          boards.clear(); // All boards include our name and the group tabs.
          await show(group);
        } else {
          const made = await client.mutation(api.makeGroup,{session:who,invite:token(),name:field.value});
          if (!goBack) return await show(made);
          localStorage.flopcastGroup = made;
          localStorage.flopcastGroupInvite = 'on';
          await fetchBoard();
          dialog.close();
          goBack();
        }
      }
      catch (err) { error(err); submit.disabled = cancel.disabled = false; }
    };
    form.append(field,submit,cancel);
    panel.replaceChildren(title(heading),form);
    field.focus();
    if (initial) field.select();
  }

  function playerView(row) {
    const mine = data.rows.find(r => r.self);
    openPlayer(row.id,group,{ name:row.name, self:row.self, friend:row.friend, done:mine?.done, mine:mine?.guesses,
      groups:club ? [{ id:club.id, name:club.name, organizer:row.organizer, mine:club.owner }] : [],
      today:row.score === null ? null : row });
  }

  async function settingsView() {
    layer('settings', () => panel.querySelector('[aria-label="Settings"]')?.click(), () => showCached(group));
    view++;
    const section = label => {
      const block = el('section','settingsSection');
      block.append(el('h3','',label));
      return block;
    };
    const account = section('Account'), privacy = section('Privacy');
    const settings = section(club ? 'Group' : 'Friends');
    settings.classList.add('socialSettings');
    const back = icon('Back to Friends','M20 12H4m7-7-7 7 7 7',()=>showCached(group));
    const heading = el('div','socialHeading');
    heading.append(back,title('Settings'));
    const identity = el('div','settingsIdentity');
    identity.append(el('b','',data.linked ? data.name + ' (Google account)' : profileLabel(data)));
    identity.append(button('Edit name',b=>nameForm(b,'Edit name',data.name,true),'quiet'));
    account.append(identity);
    panel.replaceChildren(heading,account,privacy,settings);
    back.focus();
    const signIn = el('div');
    if (!data.linked) account.append(signIn);
    const sharing = el('label','guessSharing','Share my guesses');
    const toggle = el('input');
    toggle.type = 'checkbox';
    toggle.setAttribute('role','switch');
    toggle.checked = data.share;
    const hint = el('p','socialNote','Friends and group members can see your guesses once they finish the same Daily. Scores are always visible.');
    hint.id = 'guessSharingHint';
    toggle.setAttribute('aria-describedby',hint.id);
    toggle.onchange = async () => {
      toggle.disabled = true;
      $('socialError').textContent = '';
      try {
        await client.mutation(api.manage,{session:who,change:{share:toggle.checked}});
        data.share = toggle.checked;
      } catch (err) {
        toggle.checked = data.share;
        error(err);
      } finally { toggle.disabled = false; }
    };
    sharing.append(toggle);
    privacy.append(sharing,hint);
    settings.append(el('b','',club?.name || 'Friend invite link'),
      text(club ? 'Anyone with the group link can join and invite others.' : 'Anyone who accepts your link becomes your friend.'));
    if (club?.owner) settings.append(button('Rename group',b=>nameForm(b,'Rename group',club.name)));
    if (!club || club.owner) settings.append(button('Reset invite link',()=>confirm('Invalidate the previous link?') && manage({rotate:token(),group})));
    if (club) settings.append(button('Leave group',()=>confirm('Leave this group?') && manage({leave:group},null),'remove'));
    if (data.linked) account.append(button('Sign out',async () => {
      await client.mutation(api.logout,{session:who});
      localStorage.removeItem('flopcastAccount');
      location.reload();
    },'quiet'));
    else await google(signIn,null,[text('Sign in to keep your scores, friends and groups across devices.')]);
  }
}

// A player's page. It needs only their id, so anything can open it once the dialog is showing. Back goes to the
// group's board, or to friends. Whatever is already known shows while the rest loads.
const players = new Map();
function openPlayer(id, group, known) {
  const who = session(), key = [who,Data.today(),id].join(), turn = ++view;
  const back = () => {
    const shown = showCached(group), focus = () => playerRow(id)?.focus();
    focus();
    return shown.then(() => { if (document.activeElement === document.body) focus(); });
  };
  layer('player', () => openPlayer(id,group,known), back);
  $('socialError').textContent = '';
  const arrow = icon('Back','M20 12H4m7-7-7 7 7 7',back);
  let shown = players.get(key) ?? known;
  if (shown) draw(shown); else panel.replaceChildren(arrow,text('Loading…'));
  dialog.scrollTop = 0;
  arrow.focus();
  load().catch(e => { if (turn === view) error(e); });

  async function load() {
    const p = await client.query(api.player,{session:who,id,day:Data.today()});
    players.set(key,p);
    if (turn === view && JSON.stringify(p) !== JSON.stringify(shown)) draw(shown = p);
  }
  // Someone who's no longer a friend or in a group with you has no page to stay on.
  async function change(what, stay) {
    await client.mutation(api.manage,{session:who,change:what});
    boards.delete(boardKey(what.group)); // the group they left, or your friends
    players.delete(key);
    fetchBoard(what.group).catch(()=>{});
    return stay ? load() : show(group);
  }
  function draw(p) {
    const focused = document.activeElement === arrow;
    const heading = el('div','socialHeading');
    heading.append(arrow,title(p.name + (p.self ? ' (you)' : '')));
    const today = section('Today’s Daily',p.today ? el('strong','',p.today.score) : el('span','','Yet to play'));
    if (p.today?.points) today.append(breakdown(p.today,p.mine,p.self));
    if (p.today?.points && !p.done) today.append(text('Finish today’s Daily to compare guesses.'));
    panel.replaceChildren(heading,...p.self ? [] : [relationship(p)],today);
    if (p.recent) panel.append(record(p));
    if (focused) arrow.focus();
  }
  function section(label, aside) {
    const block = el('section','settingsSection'), top = el('div','playerTop');
    top.append(el('h3','',label),aside);
    block.append(top);
    return block;
  }
  // How you know each other. What you can do about each is behind it.
  function relationship(p) {
    const chips = el('div','chips');
    const chip = (label, actions) => {
      const b = el('button','chip',label), menu = el('div','chipMenu');
      menu.popover = 'auto';
      menu.role = 'group';
      menu.ariaLabel = label;
      b.popoverTargetElement = menu;
      b.ariaExpanded = 'false';
      menu.onbeforetoggle = event => {
        const opening = event.newState === 'open';
        b.ariaExpanded = String(opening);
        if (!opening) return;
        menu.style.visibility = 'hidden';
        menu.replaceChildren(...actions());
        // Measure after the popover enters the top layer, before the next paint.
        requestAnimationFrame(() => {
          if (!menu.matches(':popover-open')) return;
          const anchor = b.getBoundingClientRect(), bounds = dialog.getBoundingClientRect();
          menu.style.left = Math.min(anchor.left, bounds.right - menu.offsetWidth - 10) + 'px';
          const below = anchor.bottom + 6;
          menu.style.top = (below + menu.offsetHeight <= innerHeight - 8
            ? below : Math.max(8, anchor.top - menu.offsetHeight - 6)) + 'px';
          menu.style.visibility = '';
        });
      };
      chips.append(b,menu);
    };
    if (p.friend) chip('Friends',() => [button('Remove friend',() =>
      confirm('Remove ' + p.name + ' as a friend? You won’t see each other’s scores unless you share a group.') &&
        change({remove:id},p.groups.length),'remove')]);
    else chips.append(button('+ Add friend',() => change({add:id},true),'addFriend'));
    for (const g of p.groups) chip(g.name + (g.organizer ? ' · Organizer' : ''),() => [
      button('See leaderboard',() => showCached(g.id)),
      ...g.mine ? [button('Remove from group',() =>
        confirm('Remove ' + p.name + ' from ' + g.name + '? They can’t rejoin unless you reset the invite link.') &&
          change({group:g.id,expel:id},p.friend || p.groups.length > 1),'remove')] : [],
    ]);
    return chips;
  }
  function record(p) {
    const legend = el('span','legend',p.recent.length > 1 && p.recent.some(r => r.mine !== null) ? 'You' : '');
    const block = section('Recent Dailies',legend);
    if (p.best === null) block.append(text('No Dailies finished yet'));
    // One bar says nothing that today's score doesn't.
    if (p.recent.length > 1) block.append(recentDays(p));
    const versus = rivalry(p);
    if (versus) block.append(el('b','versus',versus));
    if (p.best !== null) block.append(text((p.streak ? p.streak + '-day streak · ' : '') + 'Best ' + p.best));
    return block;
  }
}

async function google(container,field,intro = [el('h3','','Save your progress'),text('Keep your friends, groups and Daily scores across devices.')],dare) {
  // Lay everything out first. Only the button itself arrives late, into space kept for it.
  const host = el('div','googleButton');
  container.append(...intro,host);
  try {
    if (await googleButton(container,host,field,dare)) return true;
    container.remove();
  } catch (e) { container.remove(); throw e; }
}
// Only used for the editable suggestion after Convex verifies the credential.
// Keep family names and email addresses out of the default public name.
function suggestedName(credential, limit) {
  try {
    const payload = credential.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const bytes = Uint8Array.from(atob(payload), c => c.charCodeAt(0));
    const { given_name, name } = JSON.parse(new TextDecoder().decode(bytes));
    const first = given_name?.trim() || name?.trim().split(/\s+/)[0];
    if (first && first.length >= 2 && first.length <= limit && !/[@\p{Cc}\p{Cf}]/u.test(first)) return first;
  } catch {
    // A missing or unreadable profile still allows manual entry.
  }
  return '';
}

async function googleButton(container,host,field,dare) {
  const id = await client.query(api.googleClient,{});
  if (!id || !dialog.open) return;
  if (!window.google?.accounts) await new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  if (!container.isConnected || !dialog.open) return false;
  window.google.accounts.id.initialize({ client_id:id, ux_mode:'popup', auto_select:false,
    callback: ({credential}) => review(credential,field,dare).catch(error) });
  window.google.accounts.id.renderButton(host,{theme:'outline',size:'large',width:Math.min(380,host.clientWidth)});
  return true;
}

// Signs straight in unless there's something only the player can answer: a name for a brand new
// profile, or whether this device's progress belongs in an account that already has its own.
async function review(credential, field, dare) {
  const turn = ++view;
  panel.replaceChildren(title('Signing in…'));
  $('socialError').textContent = '';
  const verified = new convex.ConvexHttpClient(CONVEX_URL);
  verified.setAuth(credential);
  const guest = session(), rounds = completed(saved);
  let existing;
  try { existing = await verified.query(api.account,{session:guest}); }
  catch (e) { if (turn === view) retrySignIn(); throw e; }
  if (turn !== view || !dialog.open || active()) return;
  async function choose(choice, name = '') {
    if (active() || session() !== guest) return location.reload();
    const next = token(32);
    panel.querySelectorAll('button').forEach(b=>b.disabled=true);
    store();
    let id;
    try {
      id = await verified.mutation(api.connect,{session:guest,next,invite:token(),name,expected:existing?.id ?? null,choice,demoKnown:knowsDemo()});
    } catch (e) {
      retrySignIn();
      throw e;
    }
    if (choice === 'link' || choice === 'merge') localStorage.removeItem('flopcastGuest');
    const key = 'flopcast.' + id;
    async function finish() {
      const skipped = [];
      if (!existing || choice !== 'separate') {
        for (let i=0;i<rounds.length;i+=25)
          skipped.push(...await verified.mutation(api.sync,{session:next,rounds:rounds.slice(i,i+25),importing:true}));
      }
      const roundsByDay = await verified.query(api.history,{session:next});
      const base = existing ? readSave(localStorage[key]) : saved;
      const local = remember(base.free);
      if (existing && choice !== 'separate') local.push(...remember(saved.free));
      if (local.length) await Data.syncFree(next, { seen: local });
      localStorage[key] = JSON.stringify(restore(base,roundsByDay,Data.today()));
      localStorage.flopcastAccount = JSON.stringify({id,session:next});
      if (skipped.length) alert('These Dailies could not be verified and remain in the guest save: ' + skipped.join(', '));
      if (dare && dialog.open && play.rival === dare && turn === view) {
        history.replaceState({...history.state, acceptedDare: {
          url: location.href, group: !!dare.club, friend: !!dare.friend,
        }}, '');
      }
      location.reload();
    }
    async function retry() {
      try { await finish(); }
      catch (e) {
        panel.replaceChildren(title('Connected · sync incomplete'),
          text('Your local copy is safe. Retry to finish syncing. If sign-in expired, close this window and sign in again.'),button('Retry sync',retry));
        throw e;
      }
    }
    await retry();
  }
  if (!existing && guest) return choose('link');
  if (!existing) {
    const form = el('form','guestProfile'), name = field || input('Your display name');
    if (!name.value.trim()) name.value = suggestedName(credential, name.maxLength);
    const proceed = el('button','primary','Continue');
    form.append(name,proceed);
    form.onsubmit = e => {
      e.preventDefault();
      if (!proceed.disabled) actionHandler(proceed,()=>choose('separate',name.value))();
    };
    panel.replaceChildren(title('What should we call you?'),form);
    return name.focus();
  }
  const count = (n, one, many = one + 's') => n && n + ' ' + (n === 1 ? one : many);
  const dailies = rounds.filter(r => !existing.days.includes(r.day)).length;
  const { friends, groups } = existing.guest ?? { friends:0, groups:0 };
  const freeGames = remember(saved.free).length;
  if (!(dailies + friends + groups + freeGames)) return choose('separate');
  const found = [count(dailies,'Daily','Dailies'),count(friends,'friend'),count(groups,'group'),count(freeGames,'Free play game')].filter(Boolean);
  panel.replaceChildren(title('Welcome back, ' + existing.name),
    text('Add ' + new Intl.ListFormat('en').format(found) + ' from this device?'),
    button(dailies + friends + groups + freeGames === 1 ? 'Add it' : 'Add them',()=>choose(existing.guest ? 'merge' : 'import'),'primary'),
    button('Not mine',()=>choose('separate')));
}
function retrySignIn() {
  panel.replaceChildren(title('Couldn’t sign in'),text('Your games are still on this device.'),button('Try again',()=>show()));
}

// A second device may have completed today's round since the last sign-in.
// Never interrupt a round or replace a partial playthrough.
async function refreshSave() {
  if (saved.g.length || !active()) return syncToday();
  const who = session();
  const rows = await client.query(api.history,{session:who});
  const today = rows.find(r=>r.day===Data.today());
  if (who !== session() || play.mode !== 'home' || saved.g.length || !today ||
      !today.apps.every((app,i)=>saved.lineups[today.day]?.[i] === app)) return;
  Object.assign(saved,restore(saved,rows,today.day));
  store();
  if (localStorage['flopcast.' + active().id] === JSON.stringify(saved)) location.reload();
}

// Set while making a group from a challenge, which is where you return with the group's invite included.
let creating = false, backToChallenge = null;
// With a player, opens on their page. The board they were chosen from is already here.
function open(group, player) {
  modal(dialog, () => open(group));
  $('socialError').textContent = '';
  if (invite() || session() && !boards.has(boardKey(group))) placeholder(invite());
  const turn = view + 1;
  showCached(group).catch(e => { if (turn === view) error(e); });
  if (player) playerRow(player)?.click();
}
export function initSocial() {
  // A top-layer menu can't follow its trigger when the dialog scrolls.
  const openChip = () => dialog.querySelector('.chip[aria-expanded=true]');
  const closeChip = () => openChip()?.popoverTargetElement.hidePopover();
  // WebKit can otherwise dismiss the parent dialog on the same Escape.
  dialog.addEventListener('keydown',event => {
    if (event.key !== 'Escape') return;
    const chip = openChip();
    if (!chip) return;
    event.preventDefault();
    closeChip();
    chip.focus({preventScroll:true});
  });
  dialog.addEventListener('scroll',closeChip);
  addEventListener('resize',closeChip);
  $('friends').onclick = () => open();
  $('activity').onclick = () => open();
  dialog.onclose = () => {
    creating = playNext = false;
    backToChallenge = null;
    view++;
    if (play.mode === 'recap' && session()) refreshRecap();
  };
  $('closeSocial').onclick = () => dialog.close();
  addEventListener('hashchange',()=>{ if (invite() && !dialog.open) open(); });
  addEventListener('storage',e=>{ if (['flopcastGuest','flopcastAccount'].includes(e.key)) location.reload(); });
  if (invite()) {
    // The invite belongs to the dialog. Going back after joining must not
    // reopen it or leave its token on the home screen.
    const url = location.href;
    clearLink('invite');
    modal(dialog, () => open());
    history.replaceState(history.state, '', url);
    open();
  } else if (session() && play.mode !== 'recap') refreshSave().then(() => fetchBoard()).catch(()=>{});
}

function showActivity(data) {
  const people = data.rows.filter(r => !r.self && r.done).sort((a,b)=>a.name.localeCompare(b.name));
  const line = $('activity');
  line.hidden = !people.length;
  const names = people.slice(0,2).map(r => r.name);
  const more = data.played - data.rows.some(r => r.self && r.done) - 2;
  if (more > 0) names.push(more.toLocaleString() + (more === 1 ? ' other' : ' others'));
  line.textContent = new Intl.ListFormat('en').format(names) + ' played today';
  if (play.mode === 'home') layout();
}

// A challenge can include a group invite, a friend invite, both, or neither.
export function inviteOption(copy, share, create, refreshPreview) {
  const label = el('div','inviteOption'), friendRow = el('label','withInvite'), includeFriend = el('input');
  includeFriend.type = 'checkbox';
  includeFriend.id = 'withInvite';
  friendRow.append(includeFriend,'Add them as a friend');
  const note = el('small');
  const form = el('form','guestProfile'), field = input('Your display name');
  const submit = el('button','primary','Create guest profile');
  const error = el('small');
  error.role = 'alert';
  form.append(field,submit,error);
  const groupOptions = el('div','groupInvite'), groupRow = el('label','withInvite'), includeGroup = el('input'), groupPicker = el('select');
  includeGroup.type = 'checkbox';
  includeGroup.id = 'withGroup';
  groupPicker.ariaLabel = 'Group to invite them to';
  groupOptions.append(groupRow,groupPicker);
  label.append(groupOptions,friendRow,note,form);
  let groups = [], touched = false, friendCode;
  const selectedGroup = () => includeGroup.checked && groups[groupPicker.selectedIndex];
  function update() {
    const group = selectedGroup();
    groupOptions.hidden = !groups.length;
    create.hidden = !!groups.length;
    groupPicker.hidden = groups.length < 2 || !group;
    friendRow.hidden = !!session() && !friendCode;
    form.hidden = !includeFriend.checked || !!session();
    copy.disabled = share.disabled = includeFriend.checked && !friendCode;
    note.hidden = !group && !includeFriend.checked;
    note.textContent = group
      ? includeFriend.checked ? 'Anyone with this link can join, see members’ names and scores, and add you as a friend.'
                      : 'Anyone with this link can join and see members’ names and scores.'
      : 'Anyone with this link can see your display name and add you as a friend.';
    if (!form.hidden) field.focus();
    refreshPreview();
  }
  function reset() {
    const data = boards.get(boardKey());
    groups = data?.groups || [];
    friendCode = data?.invite;
    includeGroup.checked = groups.length > 0 && localStorage.flopcastGroupInvite !== 'off';
    // Previously, disabling the group always produced a plain link. Preserve that
    // choice until the player has used the independent controls.
    const savedFriend = localStorage.flopcastChallengeFriend;
    includeFriend.checked = groups.length > 0 && (savedFriend == null ? includeGroup.checked && befriending() : savedFriend === 'on');
    const last = Math.max(0,groups.findIndex(g => g.id === localStorage.flopcastGroup));
    groupPicker.replaceChildren(...groups.map(g => el('option','',g.name)));
    groupPicker.selectedIndex = groups.length ? last : -1;
    groupRow.replaceChildren(includeGroup,el('span','',groups.length === 1 ? 'Invite them to ' + groups[0].name : 'Invite them to a group'));
    update();
  }
  includeFriend.onchange = includeGroup.onchange = () => {
    if (groups.length) {
      localStorage.flopcastGroupInvite = includeGroup.checked ? 'on' : 'off';
      localStorage.flopcastChallengeFriend = includeFriend.checked ? 'on' : 'off';
    }
    update();
  };
  groupPicker.onchange = () => { localStorage.flopcastGroup = groups[groupPicker.selectedIndex].id; };
  label.addEventListener('input',() => { touched = true; });
  for (const b of [copy,share]) b.addEventListener('click',() => { touched = true; });
  form.onsubmit = async e => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = includeFriend.disabled = true;
    try {
      friendCode = await registerGuest(field.value);
      update();
      refreshRecap();
      copy.focus();
    } catch (e) {
      error.textContent = typeof e.data === 'string' ? e.data : 'Couldn’t create your profile. Try again.';
    } finally { submit.disabled = includeFriend.disabled = false; }
  };
  return { label, reset() { touched = false; reset(); },
    // Links can be reset and groups joined elsewhere. Never change what's already been chosen or copied.
    refresh() {
      const before = JSON.stringify(groups);
      if (session()) fetchBoard().then(data => {
        if (!touched && label.isConnected && (friendCode !== data.invite || JSON.stringify(data.groups) !== before)) reset();
      }).catch(()=>{});
    },
    sender: () => session() && (boards.get(boardKey())?.name || field.value.trim()),
    line: () => selectedGroup() ? 'Beat me and join “' + selectedGroup().name + '”\n' : '',
    suffix: () => {
      const group = selectedGroup();
      return (group ? '~g' + group.invite : '') + (includeFriend.checked ? '~' + friendCode : '');
    },
  };
}

// A challenge link can say who sent it and carry their group. Look both up on the way in.
export async function meetRival(rival) {
  const ask = (kind, token, as) => token && client.query(api.preview,{kind,token,session:as}).catch(()=>null);
  const { invite: from, group } = rival;
  const [name, club, stranger] = await Promise.all([ask('friend',from), ask('group',group,session()), ask('friend',from,session())]);
  // Their current name, over the one in the link.
  if (name) rival.name = name;
  if (club) rival.club = { name: club };
  if (stranger) rival.friend = stranger;
}
export function dareTerms({ club, friend }) {
  const note = el('small','dareTerms');
  if (club) {
    note.append('You’ll join ', el('strong','',club.name), friend ? ` and become friends with ${friend}` : '', '. Members can see your scores.');
  } else {
    note.append(`You’ll become friends with ${friend} and compare scores every day.`);
  }
  return note;
}
// False when someone without a profile first has to sign in or pick a guest name.
// Trouble connecting never holds up the game: the results offer the group again.
export async function takeDare(rival) {
  if (!session()) {
    view++;
    $('socialError').textContent = '';
    modal(dialog, () => $('start').click());
    start(rival);
    return false;
  }
  const link = rival.club
    ? {kind:'group',token:rival.group,from:rival.friend ? rival.invite : undefined}
    : {kind:'friend',token:rival.invite};
  const joining = persist(api.join,{session:session(),...link}).then(joined => {
    if (joined && link.kind === 'group') localStorage.flopcastGroup = joined;
    delete rival.club;
    delete rival.friend;
  }).catch(()=>{});
  await Promise.race([joining, new Promise(done => setTimeout(done, 2500))]);
  return true;
}

// After a challenge: join the sender's group, or add the sender if that's all there is to accept.
export function addChallenger({ invite: from, group }) {
  const box = el('div','challenger');
  const ask = link => client.query(api.preview,{kind:link.kind,token:link.token,session:session()});
  async function offer() {
    let link = group && { kind:'group', token:group, from };
    let name = link && await ask(link);
    if (!name && from) {
      link = { kind:'friend', token:from };
      name = await ask(link);
    }
    if (!name || !box.isConnected) return;
    const joining = link.kind === 'group';
    const befriends = joining && from && await ask({ kind:'friend', token:from });
    const terms = befriends ? `You’ll also be friends with ${befriends}. Members can see your scores.` : 'Members can see your scores.';
    if (!box.isConnected) return;
    const add = el('button','',joining ? 'Join ' + name : '+ Add ' + name + ' as a friend');
    const note = el('small','',joining ? terms : 'Compare your scores every day.');
    note.role = 'status';
    box.append(add,note);
    const accept = async () => {
      const joined = await persist(api.join,{session:session(),...link});
      if (joined) localStorage.flopcastGroup = joined;
      box.replaceChildren(text(joining ? 'You’re in ' + name + '.' : 'You and ' + name + ' are friends.'));
    };
    add.onclick = async () => {
      if (!session()) {
        // Keep the challenge URL intact while creating a guest profile.
        const form = el('form','guestProfile'), field = input('Your display name');
        const submit = el('button','primary',joining ? 'Join group' : 'Add friend');
        form.append(field,submit);
        panel.replaceChildren(title((joining ? 'Join ' : 'Add ') + name + '?'),
          text(joining ? 'Choose a guest name. ' + terms : 'Choose a guest name to compare daily scores.'),form);
        $('socialError').textContent = '';
        modal(dialog, () => session() ? open() : add.click());
        field.focus();
        form.onsubmit = e => {
          e.preventDefault();
          if (submit.disabled) return;
          actionHandler(submit,async () => {
            if (!session()) await registerGuest(field.value);
            await accept();
            dialog.close();
          })();
        };
        return;
      }
      add.disabled = true;
      try {
        await accept();
        refreshRecap();
      } catch (e) {
        add.disabled = false;
        note.textContent = typeof e.data === 'string' ? e.data : 'Couldn’t connect. Try again.';
      }
    };
  }
  offer().catch(()=>{});
  return box;
}

async function registerGuest(name) {
  const id = token(32);
  const invite = token();
  await persist(api.register,{session:id,name,invite});
  localStorage.flopcastGuest = id;
  guestCreated();
  return invite;
}

// Offered on the results, once a guest has something worth keeping.
function saveScores() {
  view++;
  const box = el('div');
  panel.replaceChildren(title('Save your scores'),box);
  $('socialError').textContent = '';
  modal(dialog, saveScores);
  google(box,null,[text('Sign in to keep your scores, streak, friends and groups on any device.')]).catch(()=>false).then(available => {
    if (!available && !box.isConnected) panel.append(text('Google sign-in isn’t available right now.'));
  });
}

export function socialRecap() {
  const box = el('section','socialRecap recapCard');
  box.hidden = true;
  return box;
}
export function groupChallenge(sheet, launch) {
  const create = el('button','createChallengeGroup');
  create.setAttribute('aria-haspopup','dialog');
  create.append(el('b','','Create a group'),el('small','','See who wins each day.'));
  create.onclick = () => {
    sheet.close();
    creating = true;
    backToChallenge = () => launch.click();
    open();
  };
  return create;
}

export function refreshRecap() {
  if (!session()) return;
  const box = document.querySelector('#recap .socialRecap');
  // Hold the card's last height while it loads, so the games below don't jump.
  const height = +localStorage.flopcastBoardHeight;
  if (box?.hidden && height) {
    box.style.minHeight = height + 'px';
    box.textContent = 'Loading…';
    box.hidden = false;
  }
  board().then(data => {
    if (!box?.isConnected) return;
    const friends = data.rows.length > 1;
    box.hidden = !friends && !data.groups.length;
    if (box.hidden) {
      delete localStorage.flopcastBoardHeight;
      return;
    }
    const tabs = el('div','socialTabs'), rows = el('div'), more = el('button','fullBoard','View all ›');
    const choices = [{name:'Friends'}, ...data.groups];
    let current;
    async function select(group) {
      current = group;
      for (const [i,b] of [...tabs.children].entries()) b.ariaPressed = String(choices[i] === group);
      more.hidden = true;
      more.onclick = () => open(group.id);
      box.style.minHeight = box.offsetHeight + 'px';
      rows.textContent = 'Loading…';
      try {
        const result = group.id ? await fetchBoard(group.id) : data;
        if (current !== group) return;
        if (memberCount(result) > 1) {
          more.textContent = group.id ? membersLabel(result) + ' ›' : 'View all ›';
          more.hidden = false;
          rows.replaceChildren(standings(result,row => open(group.id,row.id),true));
        } else {
          const empty = el('div','emptyBoard');
          const invite = share(data,group.id && group);
          if (group.id) invite.textContent = 'Copy invite';
          empty.append(el('span','',group.id ? 'Only you so far' : 'Compare Daily scores'),invite);
          rows.replaceChildren(empty);
        }
      } catch {
        if (current === group) rows.textContent = 'Couldn’t load scores. Try again.';
      }
      if (current !== group) return;
      box.style.minHeight = '';
      if (box.offsetHeight) localStorage.flopcastBoardHeight = box.offsetHeight;
    }
    for (const group of choices) tabs.append(button(group.name,()=>{
      localStorage.flopcastGroup = group.id ?? '';
      return select(group);
    }));
    const nav = el('div','groupNav');
    nav.append(choices.length > 1 ? tabs : el('b','','Friends'),more);
    box.style.minHeight = box.offsetHeight + 'px';
    box.replaceChildren(nav,rows);
    if (!data.linked) {
      const save = el('button','fullBoard saveScores','Save your scores and streak ›');
      save.onclick = saveScores;
      box.append(save);
    }
    // Opens on the group you joined or looked at last.
    select(choices.find(g => g.id && g.id === localStorage.flopcastGroup) ?? choices[0]);
  }).catch(()=>{
    if (box && !box.querySelector('.groupNav')) box.hidden = true;
  });
}
