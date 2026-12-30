import { $, el } from './dom.js';
import { play, saved, store } from './state.js';
import { active, completed, restore } from './account.js';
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
  const m = /^#(friend|group)-([a-f0-9]{32})$/.exec(location.hash);
  return m && { kind: m[1], token: m[2] };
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
async function syncToday() {
  const rounds = completed(saved).filter(r => r.day === Data.today());
  if (rounds.length) await client.mutation(api.sync, { session: session(), rounds });
}
// The latest boards, so Friends opens complete and refreshes behind the scenes.
const boards = new Map();
const boardKey = group => [session(),Data.today(),group].join();
async function fetchBoard(group) {
  const key = boardKey(group);
  const data = await client.query(api.board, { session: session(), day: Data.today(), group });
  boards.set(key,data);
  return data;
}
async function board(group) {
  await syncToday();
  return fetchBoard(group);
}
const PAY = [0,15,30,50,75,100];
// One line per player. Opening it shows points for each game, plus the guesses once you've both finished the same six.
function standings(data) {
  const list = el('div','standings');
  const games = !play.archived && play.day?.day === Data.today() && play.day.games;
  const mine = data.rows.find(r => r.self);
  let rank = 0;
  for (const [index, row] of data.rows.entries()) {
    if (row.score !== null && row.score !== data.rows[index - 1]?.score) rank = index + 1;
    const line = el(row.points ? 'summary' : 'div','player' + (row.self ? ' self' : ''));
    const squares = el('span','squares');
    squares.ariaHidden = 'true';
    for (const points of row.points ?? []) {
      const square = el('i');
      square.dataset.tier = PAY.indexOf(points);
      squares.append(square);
    }
    line.append(el('span','rank',row.score === null ? '' : rank),el('b','',row.name + (row.self ? ' (you)' : '')),squares,
      el('strong',row.score === null ? 'waiting' : '',row.score ?? (row.done ? 'Finished' : 'Yet to play')));
    if (!row.points) { list.append(line); continue; }
    const detail = el('details'), table = el('table'), compare = games && row.guesses && mine?.guesses;
    const add = (cells, points) => {
      const tr = el('tr');
      for (const value of cells) tr.append(el(points === undefined ? 'th' : 'td','',value?.toLocaleString()));
      const pay = el(points === undefined ? 'th' : 'td');
      if (points !== undefined) {
        const award = el('span','award','+' + points);
        award.dataset.tier = PAY.indexOf(points);
        pay.append(award);
      }
      tr.append(pay);
      table.append(tr);
    };
    if (compare) add(row.self ? ['Game','You','Actual'] : ['Game',row.name,'You','Actual']);
    row.points.forEach((points,i) => add([games && mine?.done ? games[i].name : 'Game ' + (i + 1),
      ...compare ? [row.guesses[i],...row.self ? [] : [mine.guesses[i]],games[i].count] : []],points));
    detail.dataset.id = row.id;
    detail.append(line,table);
    list.append(detail);
  }
  return list;
}
function share(kind, code) {
  const url = location.origin + '/#' + kind + '-' + code;
  return button(kind === 'group' ? 'Copy group link' : 'Invite friends', async b => {
    try { await navigator.clipboard.writeText(url); b.textContent = 'Invite link copied!'; }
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
async function showCached(group) {
  const cached = !invite() && session() && boards.get(boardKey(group));
  if (!cached) return show(group);
  const turn = ++view, before = JSON.stringify(cached);
  render(cached,group);
  const fresh = await board(group);
  if (turn !== view || JSON.stringify(fresh) === before) return;
  const opened = [...panel.querySelectorAll('.standings [open]')].map(d => d.dataset.id);
  render(fresh,group);
  for (const d of panel.querySelectorAll('.standings details')) d.open = opened.includes(d.dataset.id);
}

async function show(group) {
  const turn = ++view;
  const link = invite();
  const who = session();
  if (link || !who) {
    const name = link && await client.query(api.preview,link);
    if (turn !== view) return;
    if (link && !name) return panel.replaceChildren(title('Invitation expired'),text('Ask for a new link.'));
    const field = input('Your display name');
    const action = !link ? 'Continue as guest' : link.kind === 'group' ? 'Join group' : 'Add friend';
    const signIn = el('div','saveProfile');
    const guest = el('form','guestProfile');
    const note = el('p','socialNote','Friends can see your scores.');
    panel.replaceChildren(title(!link ? 'Friends' : link.kind === 'friend' ? 'Add ' + name + '?' : 'Join ' + name + '?'));
    if (!who) panel.append(signIn);
    panel.append(guest);
    const proceed = el('button','primary',action);
    const submit = actionHandler(proceed, async () => {
      if (!session()) {
        if (!field.reportValidity()) return;
        const id = token(32);
        await client.mutation(api.register,{ session:id, name:field.value, invite:token() });
        localStorage.flopcastGuest = id;
      }
      if (link) {
        group = await client.mutation(api.join,{ session:session(), ...link }) || undefined;
        history.replaceState(null,'',location.pathname + location.search);
      }
      await show(group);
    });
    proceed.type = 'submit';
    guest.onsubmit = event => {
      event.preventDefault();
      if (!proceed.disabled) submit();
    };
    if (who) guest.append(proceed);
    else {
      const fallback = button('Continue as guest',()=>{
        if (signIn.isConnected) note.remove(); // it was on the step before
        signIn.remove();
        fallback.replaceWith(field,proceed);
        proceed.textContent = link ? action : 'Create guest profile';
        guest.append(el('p','socialNote','Your guest profile stays in this browser. Clearing site data can remove access.'));
        field.focus();
      },'quiet');
      fallback.type = 'button';
      guest.replaceChildren(fallback);
      google(signIn,field).catch(()=>false).then(available=>{
        if (!available && fallback.isConnected) fallback.click();
      });
    }
    panel.append(note);
    return;
  }
  const data = await board(group);
  if (turn === view) render(data,group);
}

function render(data, group) {
  const who = session();
  const club = data.groups.find(g => g.id === group);
  const manage = async (change, next = group) => {
    await client.mutation(api.manage,{session:who,change});
    await show(next || undefined);
  };
  const header = el('div','socialHeading');
  header.append(title('Friends'),icon('Settings',gear,settingsView));
  panel.replaceChildren(header);
  const create = button(data.groups.length ? '+' : '+ Create group',createGroup,data.groups.length ? 'addGroup' : 'quiet');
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
  const empty = data.rows.length === 1 && !data.rows[0].done;
  panel.append(heading,empty ? el('p','emptyFriends','Invite friends to compare scores.') : standings(data));
  const actions = el('div','inviteActions');
  actions.append(share(club ? 'group' : 'friend',club?.invite ?? data.invite));
  if (!data.groups.length) actions.append(create);
  panel.append(actions);

  function createGroup() {
    view++;
    const form = el('form','groupForm'), field = input('Group name',40);
    const previous = [...panel.children];
    const cancel = button('Cancel',()=>{
      panel.replaceChildren(...previous);
      create.focus();
    },'quiet');
    cancel.type = 'button';
    const submit = el('button','primary','Create group');
    form.onsubmit = async e => {
      e.preventDefault();
      submit.disabled = cancel.disabled = true;
      try { await show(await client.mutation(api.makeGroup,{session:who,invite:token(),name:field.value})); }
      catch (err) { error(err); submit.disabled = cancel.disabled = false; }
    };
    form.append(field,submit,cancel);
    panel.replaceChildren(title('Create group'),form);
    field.focus();
  }

  async function settingsView() {
    view++;
    const settings = el('div','socialSettings');
    const back = icon('Back to Friends','M20 12H4m7-7-7 7 7 7',()=>showCached(group));
    const heading = el('div','socialHeading');
    heading.append(back,title('Settings'));
    panel.replaceChildren(heading,el('p','',data.name + (data.linked ? ' · Google account' : ' · Guest')));
    back.focus();
    const signIn = el('div','saveProfile');
    if (!data.linked) panel.append(signIn);
    const sharing = el('label','guessSharing','Share my guesses');
    const toggle = el('input');
    toggle.type = 'checkbox';
    toggle.setAttribute('role','switch');
    toggle.checked = data.share;
    const hint = el('p','socialNote','Friends and group members can see your guesses after finishing the same Daily. Scores stay visible either way.');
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
    settings.append(sharing,hint,el('h3','',club?.name || 'Friends'),
      text(club ? 'Anyone with this link can join and invite others.' : 'Anyone who accepts your link becomes your friend.'));
    if (!club || club.owner) settings.append(button('Reset invite link',()=>confirm('Invalidate the previous link?') && manage({rotate:token(),group})));
    if (club) settings.append(button('Leave group',()=>confirm('Leave this group?') && manage({leave:group},null)));
    else for (const r of data.rows) if (!r.self) settings.append(button('Remove ' + r.name,()=>manage({remove:r.id})));
    panel.append(settings);
    if (data.linked) panel.append(button('Sign out',async () => {
      await client.mutation(api.logout,{session:who});
      localStorage.removeItem('flopcastAccount');
      location.reload();
    }));
    else await google(signIn);
  }
}

async function google(container,field) {
  // Lay everything out first. Only the button itself arrives late, into space kept for it.
  const host = el('div','googleButton');
  container.append(el('h3','','Save your progress'),text('Keep your friends, groups and Daily scores across devices.'),host);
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

async function review(credential, field) {
  view++;
  const verified = new convex.ConvexHttpClient(CONVEX_URL);
  verified.setAuth(credential);
  const existing = await verified.query(api.account,{});
  if (!dialog.open || active()) return;
  const guest = session(), rounds = completed(saved);
  const name = field || input('Your display name');
  panel.replaceChildren(title(existing ? 'Sign in as ' + existing.name + '?' : 'Save your games?'),
    text(rounds.length + ' completed Dailies on this device. Only add them if they’re yours. Matching Dailies count once, keeping the higher score. Your local copy stays here.'));
  if (!existing) {
    if (guest) panel.append(text('Choose a display name only if you want a separate profile.'));
    panel.append(name);
  }
  if (guest) panel.append(text(existing ? 'Your guest name, friends and groups stay on the guest profile. Sign out to return to it.' :
    'Linking keeps your guest name, friends, groups and invite link. Keeping separate starts a new profile.'));
  async function choose(choice) {
    if (active() || session() !== guest) return location.reload();
    if (!existing && choice !== 'link' && !name.reportValidity()) return;
    const next = token(32);
    panel.querySelectorAll('button').forEach(b=>b.disabled=true);
    store();
    let id;
    try {
      id = await verified.mutation(api.connect,{session:guest,next,invite:token(),name:name.value,expected:existing?.id ?? null,choice});
    } catch (e) {
      panel.replaceChildren(title('Check your account'),text('Sign in again to check whether the account was connected. Your local games are still here.'),button('Back to Friends',()=>show()));
      throw e;
    }
    if (choice === 'link') localStorage.removeItem('flopcastGuest');
    const key = 'flopcast.' + id;
    async function finish() {
      const skipped = [];
      if (choice !== 'separate') {
        for (let i=0;i<rounds.length;i+=25)
          skipped.push(...await verified.mutation(api.sync,{session:next,rounds:rounds.slice(i,i+25),importing:true}));
      }
      const history = await verified.query(api.history,{session:next});
      const base = choice === 'link' ? saved : JSON.parse(localStorage[key] || '{}');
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
  if (!existing && guest) panel.append(button('Link my guest profile',()=>choose('link'),'primary'));
  else if (rounds.length) panel.append(button('Add my history',()=>choose('import'),'primary'));
  panel.append(button(guest || rounds.length ? 'Keep separate' : 'Continue',()=>choose('separate')),button('Cancel',()=>dialog.close()));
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

function open() {
  dialog.showModal();
  $('socialError').textContent = '';
  if (invite() || session() && !boards.has(boardKey())) placeholder(invite());
  const turn = view + 1;
  showCached().catch(e => { if (turn === view) error(e); });
}
export function initSocial() {
  $('friends').onclick = open;
  $('closeSocial').onclick = () => dialog.close();
  addEventListener('hashchange',()=>{ if (invite()) open(); });
  addEventListener('storage',e=>{ if (['flopcastGuest','flopcastAccount'].includes(e.key)) location.reload(); });
  if (invite()) open();
  else if (session()) refreshSave().then(() => fetchBoard()).catch(()=>{});
}
export function socialRecap() {
  const box = el('div','socialRecap');
  box.append(button('Friends & groups',open));
  if (session()) board().then(data=>{ if (data.rows.length > 1) box.append(standings(data)); }).catch(()=>{});
  return box;
}
