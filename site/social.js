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
  const m = /^#(friend|group)-([a-f0-9]{32})(?:~([a-f0-9]{32}))?$/.exec(location.hash);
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
  if (!group && key === boardKey()) {
    showActivity(data);
    const check = $('withInvite');
    if (check) check.value = data.invite;
  }
  return data;
}
async function board(group) {
  await syncToday();
  return fetchBoard(group);
}
const tierForPoints = points => TIERS.findIndex(([, award]) => award === points);
const careers = new Map();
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
function breakdown(row, mine) {
  const games = !play.archived && play.day?.day === Data.today() && play.day.games;
  const table = el('table'), compare = games && row.guesses && mine?.guesses;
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
  if (compare) add(row.self ? ['Game','You','Actual'] : ['Game','Them','You','Actual']);
  row.points.forEach((points,i) => add([games && mine?.done ? games[i].name : 'Game ' + (i + 1),
    ...compare ? [row.guesses[i],...row.self ? [] : [mine.guesses[i]],games[i].count] : []],points));
  return table;
}
// Someone's record over every Daily. Shows the last known one while it refreshes.
function career(id) {
  const box = el('div','career');
  const fill = c => {
    if (c === null) return box.replaceChildren(el('p','','No Dailies finished yet'));
    box.replaceChildren(...[['Streak',c && c.streak + (c.streak === 1 ? ' day' : ' days')],['Average',c?.average],['Best',c?.best]].map(([name,value]) => {
      const stat = el('div');
      stat.append(el('b','',value ?? '–'),el('small','',name));
      return stat;
    }));
  };
  fill(careers.get(id));
  client.query(api.career,{session:session(),id,day:Data.today()}).then(c => { careers.set(id,c); fill(c); })
    .catch(() => { if (!careers.has(id)) box.replaceChildren(el('p','','Couldn’t load their record')); });
  return box;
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
  const link = () => location.origin + '/#' + (!group ? 'friend-' + data.invite : 'group-' + group.invite + (befriending() ? '~' + data.invite : ''));
  const message = group ? 'Join my Flopcast group “' + group.name + '” and see who wins each day:' :
    'Add me on Flopcast and we can compare scores every day:';
  return button(group ? 'Copy group invite' : 'Invite friends', async b => {
    const url = link();
    try { await navigator.clipboard.writeText(message + '\n' + url); b.textContent = 'Invite copied!'; }
    catch { prompt('Copy your invite link',url); }
  },'primary');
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
      history.replaceState(history.state,'',location.pathname + location.search);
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

// Opening Friends without a profile.
function start() {
  const field = input('Your display name');
  const signIn = el('div','saveProfile'), guest = el('form','guestProfile');
  const note = el('p','socialNote','Friends can see your scores.');
  const proceed = el('button','primary','Create guest profile');
  const submit = actionHandler(proceed, async () => {
    if (!session()) await registerGuest(field.value);
    await show();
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
  panel.replaceChildren(title(creating ? 'Create a group' : 'Friends'),signIn,guest,note);
  google(signIn,field).catch(()=>false).then(available=>{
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
  history.replaceState(history.state,'',location.pathname + location.search);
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
    const back = () => {
      const shown = showCached(group);
      playerRow(row.id)?.focus();
      return shown;
    };
    layer('player', () => playerRow(row.id)?.click(), back);
    view++;
    $('socialError').textContent = '';
    const section = (label, ...content) => {
      const block = el('section','settingsSection'), top = el('div','playerScore');
      top.append(el('h3','',label));
      block.append(top,...content);
      return block;
    };
    const heading = el('div','socialHeading'), name = el('div'), arrow = icon('Back','M20 12H4m7-7-7 7 7 7',back);
    name.append(title(row.name + (row.self ? ' (you)' : '')));
    if (row.organizer) name.append(el('small','organizer','Organizer'));
    heading.append(arrow,name);
    const mine = data.rows.find(r => r.self), today = section('Today’s Daily');
    today.firstChild.append(row.score === null ? el('span','','Yet to play') : el('strong','',row.score));
    if (row.points) today.append(breakdown(row,mine));
    if (row.points && !mine?.done) today.append(text('Finish today’s Daily to compare guesses.'));
    const actions = el('div','playerActions');
    const befriended = () => {
      boards.delete(boardKey());
      fetchBoard().catch(()=>{});
      actions.replaceChildren(...choices());
    };
    const choices = () => row.self ? [] : [
      row.friend ? button('Remove friend',async () => {
        if (!confirm('Remove ' + row.name + ' as a friend? You won’t see each other’s scores unless you share a group.')) return;
        if (!club) return manage({remove:row.id});
        await client.mutation(api.manage,{session:who,change:{remove:row.id}});
        row.friend = false;
        befriended();
      },'remove') : button('+ Add friend',async () => {
        await client.mutation(api.manage,{session:who,change:{add:row.id}});
        row.friend = true;
        befriended();
      }),
      ...club?.owner ? [button('Remove from group',() =>
        confirm('Remove ' + row.name + ' from ' + club.name + '? They can’t rejoin unless you reset the invite link.') &&
          manage({group,expel:row.id}),'remove')] : [],
    ];
    actions.append(...choices());
    panel.replaceChildren(heading,today,section('All time',career(row.id)),actions);
    dialog.scrollTop = 0;
    arrow.focus();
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

async function google(container,field,intro = [el('h3','','Save your progress'),text('Keep your friends, groups and Daily scores across devices.')]) {
  // Lay everything out first. Only the button itself arrives late, into space kept for it.
  const host = el('div','googleButton');
  container.append(...intro,host);
  try {
    if (await googleButton(container,host,field)) return true;
    container.remove();
  } catch (e) { container.remove(); throw e; }
}
async function googleButton(container,host,field) {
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
    callback: ({credential}) => review(credential,field).catch(error) });
  window.google.accounts.id.renderButton(host,{theme:'outline',size:'large',width:Math.min(380,host.clientWidth)});
  return true;
}

// Signs straight in unless there's something only the player can answer: a name for a brand new
// profile, or whether this device's progress belongs in an account that already has its own.
async function review(credential, field) {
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
      id = await verified.mutation(api.connect,{session:guest,next,invite:token(),name,expected:existing?.id ?? null,choice});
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
      const history = await verified.query(api.history,{session:next});
      const base = existing ? readSave(localStorage[key]) : saved;
      const local = remember(base.free);
      if (existing && choice !== 'separate') local.push(...remember(saved.free));
      if (local.length) await Data.syncFree(next, { seen: local });
      localStorage[key] = JSON.stringify(restore(base,history,Data.today()));
      localStorage.flopcastAccount = JSON.stringify({id,session:next});
      if (skipped.length) alert('These Dailies could not be verified and remain in the guest save: ' + skipped.join(', '));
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
    history.replaceState(history.state, '', location.pathname + location.search);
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

// Outside a group, result links stay anonymous unless you opt in. In one, the group comes along by
// default, and the message says so. Turning that off is remembered.
export function inviteOption(copy, share, create) {
  const label = el('div','inviteOption'), toggle = el('label','withInvite'), check = el('input');
  check.type = 'checkbox';
  check.id = 'withInvite';
  check.value = '';
  toggle.append(check,'Include a friend invite');
  const note = el('small','','Anyone with this link can see your display name and add you as a friend.');
  const form = el('form','guestProfile'), field = input('Your display name');
  const submit = el('button','primary','Create guest profile');
  const error = el('small');
  error.role = 'alert';
  form.append(field,submit,error);
  const club = el('div','groupInvite'), row = el('label','guessSharing'), into = el('input'), pick = el('select');
  into.type = 'checkbox';
  into.id = 'withGroup';
  into.setAttribute('role','switch');
  pick.ariaLabel = 'Group to invite them to';
  const warning = el('small','','Anyone with this link can join and see members’ names and scores.');
  const friends = befriendOption(), alsoFriends = friends.querySelector('input');
  club.append(row,pick,friends,warning);
  label.append(toggle,note,form,club);
  let groups = [], touched = false;
  const chosen = () => into.checked && groups[pick.selectedIndex];
  function update() {
    const grouped = groups.length > 0;
    club.hidden = !grouped;
    create.hidden = grouped;
    warning.hidden = friends.hidden = !into.checked;
    pick.hidden = groups.length < 2 || !into.checked;
    toggle.hidden = grouped || !!session() && !check.value;
    note.hidden = grouped || !check.checked;
    form.hidden = grouped || !check.checked || !!session();
    copy.disabled = share.disabled = !grouped && check.checked && !check.value;
    if (!form.hidden) field.focus();
  }
  function reset() {
    const data = session() && boards.get(boardKey());
    groups = data ? data.groups : [];
    check.checked = false;
    if (data) check.value = data.invite;
    into.checked = localStorage.flopcastGroupInvite !== 'off';
    alsoFriends.checked = befriending();
    const last = Math.max(0,groups.findIndex(g => g.id === localStorage.flopcastGroup));
    pick.replaceChildren(...groups.map(g => el('option','',g.name)));
    pick.selectedIndex = groups.length ? last : -1;
    row.replaceChildren(el('span','',groups.length === 1 ? 'Also invite them to ' + groups[0].name : 'Also invite them to a group'),into);
    update();
  }
  check.onchange = update;
  into.onchange = () => {
    localStorage.flopcastGroupInvite = into.checked ? 'on' : 'off';
    update();
  };
  pick.onchange = () => { localStorage.flopcastGroup = groups[pick.selectedIndex].id; };
  label.addEventListener('input',() => { touched = true; });
  for (const b of [copy,share]) b.addEventListener('click',() => { touched = true; });
  form.onsubmit = async e => {
    e.preventDefault();
    if (submit.disabled) return;
    submit.disabled = check.disabled = true;
    try {
      check.value = await registerGuest(field.value);
      update();
      refreshRecap();
      copy.focus();
    } catch (e) {
      error.textContent = typeof e.data === 'string' ? e.data : 'Couldn’t create your profile. Try again.';
    } finally { submit.disabled = check.disabled = false; }
  };
  return { label, reset() { touched = false; reset(); },
    // Links can be reset and groups joined elsewhere. Never change what's already been chosen or copied.
    refresh() {
      const before = JSON.stringify(groups), unknown = !check.value;
      if (session()) fetchBoard().then(data => {
        if (!touched && label.isConnected && (unknown || JSON.stringify(data.groups) !== before)) reset();
      }).catch(()=>{});
    },
    line: () => chosen() ? 'Beat me and join “' + chosen().name + '”\n' : '',
    suffix: () => chosen() ? '~g' + chosen().invite + (alsoFriends.checked ? '~' + check.value : '') : !groups.length && check.checked ? '~' + check.value : '',
  };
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
    const terms = befriends ? 'You’ll also be friends with the sender. Members can see your scores.' : 'Members can see your scores.';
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
