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
  b.onclick = async () => {
    b.disabled = true;
    $('socialError').textContent = '';
    try { await fn(b); } catch (e) { error(e); } finally { b.disabled = false; }
  };
  return b;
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
async function board(group) {
  await syncToday();
  return client.query(api.board, { session: session(), day: Data.today(), group });
}
function standings(data) {
  const list = el('div','standings');
  if (!data.unlocked && data.rows.some(r => r.done)) list.append(text('Finish today’s six to compare guesses.'));
  let rank = 0;
  for (const [index, row] of data.rows.entries()) {
    if (row.score !== null && row.score !== data.rows[index - 1]?.score) rank = index + 1;
    const line = el('div','standing');
    const label = (row.score === null ? '' : '#' + rank + ' · ') + row.name + (row.self ? ' (you)' : '');
    const score = row.score ?? (row.done ? 'Finished' : 'Yet to play');
    line.append(el('b','',label), el('strong','',score));
    list.append(line);
    if (row.points) {
      const strip = el('div','roundPoints');
      row.points.forEach((points,i) => {
        const cell = el('span','',points);
        cell.dataset.points = points;
        cell.ariaLabel = 'Game ' + (i + 1) + ', ' + points + ' points';
        strip.append(cell);
      });
      list.append(strip);
    }
    if (row.guesses && !row.self && !play.archived && play.day?.day === Data.today()) {
      const detail = el('details'), mine = data.rows.find(r => r.self);
      detail.append(el('summary','','Compare guesses'));
      const table = el('table');
      for (const cells of [['Game','You', row.name, 'Actual'], ...play.day.games.map((g,i) =>
        [g.name, mine.guesses[i], row.guesses[i], g.count])]) {
        const tr = el('tr');
        for (const value of cells) tr.append(el('td','', value?.toLocaleString()));
        table.append(tr);
      }
      detail.append(table);
      list.append(detail);
    }
  }
  return list;
}
function share(kind, code) {
  const url = location.origin + '/#' + kind + '-' + code;
  return button(kind === 'group' ? 'Copy group link' : 'Copy friend link', async b => {
    try { await navigator.clipboard.writeText(url); b.textContent = 'Copied!'; }
    catch { prompt('Copy your invite link',url); }
  },'primary');
}
async function show(group) {
  const link = invite();
  const who = session();
  if (link || !who) {
    const name = link && await client.query(api.preview,link);
    if (link && !name) return panel.replaceChildren(title('Invitation expired'),text('Ask for a new link.'));
    const field = input('Your display name');
    const action = !link ? 'Create guest profile' : link.kind === 'group' ? 'Join group' : 'Add friend';
    panel.replaceChildren(title(!link ? 'Friends' : link.kind === 'friend' ? 'Add ' + name + '?' : 'Join ' + name + '?'),
      text('Friends and group members see your name, total and per-game scores, even before they play. They can compare guesses after finishing the same Daily. You can hide guesses in Friends.'));
    if (!who) panel.append(text('This guest profile lives in this browser. Clearing site data can lose access.'),field);
    panel.append(button(action, async () => {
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
    },'primary'));
    if (!who) await google(field);
    return;
  }
  const data = await board(group);
  const club = data.groups.find(g => g.id === group);
  const manage = async (change, next = group) => {
    await client.mutation(api.manage,{session:who,change});
    await show(next || undefined);
  };
  const tabs = el('div','socialTabs');
  for (const g of [{name:'Friends'},...data.groups]) tabs.append(button(g.name,()=>show(g.id),group === g.id ? 'selected' : ''));
  panel.replaceChildren(title(data.name),tabs,el('h3','', 'Daily · ' + Data.today()),standings(data),
    share(club ? 'group' : 'friend',club?.invite ?? data.invite),button('Refresh',()=>show(group)),
    text(club ? 'Anyone with this link can join and invite others.' : 'Anyone who accepts this link becomes your friend.'));
  const field = input('Group name',40);
  panel.append(field,button('Create group',async () => {
    if (field.reportValidity()) await show(await client.mutation(api.makeGroup,{session:who,invite:token(),name:field.value}));
  }));
  const settings = el('details');
  settings.append(el('summary','','Manage sharing'),button(data.share ? 'Hide my guesses' : 'Show my guesses',()=>manage({share:!data.share})));
  if (!club || club.owner) settings.append(button('Reset invite link',()=>confirm('Invalidate the previous link?') && manage({rotate:token(),group})));
  if (club) settings.append(button('Leave group',()=>confirm('Leave this group?') && manage({leave:group},null)));
  else for (const r of data.rows) if (!r.self) settings.append(button('Remove ' + r.name,()=>manage({remove:r.id})));
  panel.append(settings);
  if (data.linked) panel.append(button('Sign out',async () => {
    await client.mutation(api.logout,{session:who});
    localStorage.removeItem('flopcastAccount');
    location.reload();
  }));
  else await google();
}

async function google(field) {
  const id = await client.query(api.googleClient,{});
  if (!id || !dialog.open) return;
  if (!window.google?.accounts) await new Promise((resolve,reject) => {
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.onload = resolve;
    script.onerror = reject;
    document.head.append(script);
  });
  const host = el('div','googleButton');
  panel.append(host);
  window.google.accounts.id.initialize({ client_id:id, ux_mode:'popup', auto_select:false,
    callback: ({credential}) => review(credential,field).catch(error) });
  window.google.accounts.id.renderButton(host,{theme:'outline',size:'large'});
}

async function review(credential, field) {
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
  panel.replaceChildren(text('Loading…'));
  $('socialError').textContent = '';
  show().catch(error);
}
export function initSocial() {
  $('friends').onclick = open;
  $('closeSocial').onclick = () => dialog.close();
  addEventListener('hashchange',()=>{ if (invite()) open(); });
  addEventListener('storage',e=>{ if (['flopcastGuest','flopcastAccount'].includes(e.key)) location.reload(); });
  if (invite()) open();
  else if (session()) refreshSave().catch(()=>{});
}
export function socialRecap() {
  const box = el('div','socialRecap');
  box.append(button('Friends & groups',open));
  if (session()) board().then(data=>{ if (data.rows.length > 1) box.append(standings(data)); }).catch(()=>{});
  return box;
}
