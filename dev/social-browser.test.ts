import { expect, test, beforeEach, afterEach, vi } from 'vitest';
import { chromium } from 'playwright';
import { convexTest } from 'convex-test';
import schema from '../convex/schema';
import { api } from '../convex/_generated/api';
import { start } from './server.mjs';

beforeEach(() => {
  vi.stubEnv('GOOGLE_SIGN_IN','public');
  vi.stubEnv('GOOGLE_CLIENT_ID','mock');
});
afterEach(() => { vi.unstubAllEnvs(); });
const modules = import.meta.glob('../convex/**/*.*s');
// Only local requests. Stand in for the provider at the boundary where Convex
// would verify the ID token. No credentials or network access to Google.
test('guest group invite across browsers, promotion and returning to a separate guest', async () => {
  const t = convexTest(schema,modules);
  const signed = t.withIdentity({issuer:'https://accounts.google.com',subject:'test-user',email:'player@example.com',emailVerified:true});
  const claims = { given_name: 'Zoë', name: 'Zoë Smith' };
  const secondToken = 'mock.' + Buffer.from(JSON.stringify(claims)).toString('base64url') + '.fixture';
  const second = t.withIdentity({issuer:'https://accounts.google.com',subject:'second-user',email:'second@example.com',emailVerified:true});
  const third = t.withIdentity({issuer:'https://accounts.google.com',subject:'third-user',email:'third@example.com',emailVerified:true});
  const browser = await chromium.launch();
  const server = await start({port:0,exact:true});
  try {
    async function visit(name:string, hash='', setup=true) {
      const page = await browser.newPage({viewport:{width:hash?375:1200,height:800},permissions:['clipboard-write','clipboard-read']});
      page.setDefaultTimeout(4000);
      await page.addInitScript(()=>{
        let callback;
        (window as any).google={accounts:{id:{
          initialize(options){callback=options.callback},
          renderButton(host){const b=document.createElement('button');b.textContent='Mock Google';b.onclick=()=>callback({credential:(window as any).credential??'fixture'});host.append(b)}
        }}};
      });
      await page.route('**/*',async route=>{
        const req=route.request();
        if(!req.url().startsWith(server.url)) return route.abort();
        if(req.method()!=='POST') return route.continue();
        const {path,args}=req.postDataJSON();
        if (!path.startsWith('social:')) {
          const games = Array.from({length:6},(_,i)=>({app:String(i+1),name:'Movie '+i,art:'',price:5}));
          const value = path==='daily:get' ? {day:args[0].day,number:1,games} :
            path==='games:page' ? {answer:{n:100,langs:[]},genres:[],shots:[]} : null;
          return route.fulfill({json:{status:'success',value,logLines:[]}});
        }
        const fn=path.split(':')[1];
        const db=({'Bearer fixture':signed,['Bearer '+secondToken]:second,'Bearer third':third} as any)[req.headers().authorization] ?? t;
        const value=await db[req.url().endsWith('/mutation')?'mutation':'query'](api.social[fn],args[0]);
        return route.fulfill({json:{status:'success',value:value??null,logLines:[]}});
      });
      await page.goto(server.url+hash);
      if (!setup) return page;
      if(!hash) await page.locator('#friends').click();
      if (hash) {
        // An invited newcomer hears what the game is, picks a name and lands in the first game.
        await page.getByText('Guess how popular six Steam games got.').waitFor();
        if (hash.includes('~')) {
          await page.getByRole('heading',{name:'Lucia invited you to Cinema club'}).waitFor();
          await page.getByText('You’ll also be friends with Lucia. Group members can see your scores.').waitFor();
        } else await page.getByRole('heading',{name:'Join Cinema?'}).waitFor();
        expect(await page.locator('.googleButton').count()).toBe(0);
        await page.getByPlaceholder('Your display name').fill(name);
        await page.getByRole('button',{name:'Join and play'}).click();
        await page.locator('.reading #range').waitFor({state:'attached'});
        expect(new URL(page.url()).hash + new URL(page.url()).search).toBe('');
        if (name === 'Bobby') {
          await page.goBack();
          await page.locator('.home #start').waitFor();
          expect(new URL(page.url()).hash + new URL(page.url()).search).toBe('');
          expect(await page.locator('#social[open]').count()).toBe(0);
          await page.goForward();
          await page.locator('.reading #range').waitFor({state:'attached'});
        }
        await page.goto(server.url+'?home');
        await page.locator('#friends').click();
        await page.locator('.socialTabs').getByText(/^Cinema/).click();
        await page.locator('#social .player.self').waitFor();
        return page;
      }
      await page.getByText('Save your progress').waitFor();
      expect(await page.evaluate(()=>document.activeElement?.id)).toBe('socialBody');
      await page.getByText('Continue as guest').click();
      expect(await page.getByText('Friends can see your scores.').count()).toBe(0);
      const displayName = page.getByPlaceholder('Your display name');
      await displayName.press('Enter');
      expect(await displayName.evaluate(input=>input.matches(':invalid'))).toBe(true);
      await displayName.fill(name);
      await displayName.press('Enter');
      await page.getByText('Today’s Daily').waitFor();
      return page;
    }
    const a=await visit('Alice');
    await a.getByText('Invite friends to compare scores.').waitFor();
    const checkHeader = async page => {
      const gear=await page.locator('.socialHeading .socialIcon').boundingBox();
      const close=await page.locator('#closeSocial').boundingBox();
      expect(gear.y).toBeCloseTo(close.y);
      expect(gear.width).toBe(close.width);
      expect(gear.x + gear.width).toBeLessThanOrEqual(close.x);
    };
    await checkHeader(a);
    expect(await a.locator('.socialHeading .profileName').isVisible()).toBe(false);
    expect(await a.locator('#friends .navName').innerText()).toBe('Alice');
    expect(await a.locator('#friends .guestLabel').isVisible()).toBe(true);
    // Reopening shows the last board at once, even while the server hasn't answered.
    let release = () => {};
    const held = new Promise<void>(done=>{ release = done; });
    await a.route('**/api/**',async route=>{ await held; await route.fallback(); });
    await a.locator('#closeSocial').click();
    await a.locator('#friends').click();
    expect(await a.locator('.inviteActions').count()).toBe(1);
    expect(await a.locator('.bone').count()).toBe(0);
    release();
    expect(await a.locator('.socialTabs,.standing,.groupForm,.googleButton').count()).toBe(0);
    await a.getByText('+ Create group').click();
    expect(await a.locator('.inviteActions,.dailyHeading,.standing').count()).toBe(0);
    expect(await a.getByPlaceholder('Group name').evaluate(e=>e===document.activeElement)).toBe(true);
    await a.getByRole('button',{name:'Cancel'}).click();
    await a.getByRole('button',{name:'Invite friends'}).waitFor();
    await a.getByRole('button',{name:'Invite friends'}).hover();
    const friendPreview = await a.locator('#copyPreview').innerText();
    await a.getByRole('button',{name:'Invite friends'}).click();
    expect(await a.evaluate(()=>navigator.clipboard.readText())).toBe(friendPreview);
    const friendMessage = await a.evaluate(()=>navigator.clipboard.readText());
    expect(friendMessage).toMatch(/^Add me on Flopcast and we can compare scores every day:\nhttp.*\/\?invite=friend-[a-f0-9]{32}$/);
    const friendUrl = new URL(friendMessage.split('\n').at(-1)!);
    for (const path of [friendUrl.search, '#' + friendUrl.searchParams.get('invite')]) {
      const recipient = await visit('', path, false);
      await recipient.getByRole('heading', { name: 'Alice invited you to Flopcast' }).waitFor();
      await recipient.close();
    }
    await a.getByText('+ Create group').click();
    await a.getByPlaceholder('Group name').fill('Cinema');
    await a.getByRole('button',{name:'Create group',exact:true}).click();
    const addGroup=a.locator('.groupNav').getByRole('button',{name:'Create group'});
    await addGroup.click();
    await a.getByPlaceholder('Group name').waitFor();
    await a.getByRole('button',{name:'Cancel'}).click();
    expect(await a.locator('.inviteActions button').count()).toBe(1);
    expect(await addGroup.innerText()).toBe('+');
    await a.getByText('1 member',{exact:true}).waitFor();
    await a.getByText('Alice (you)').waitFor();
    await a.getByText('Copy group invite',{exact:true}).hover();
    const groupPreview = await a.locator('#copyPreview').innerText();
    await a.getByText('Copy group invite',{exact:true}).click();
    expect(await a.evaluate(()=>navigator.clipboard.readText())).toBe(groupPreview);
    const [message,url]=(await a.evaluate(()=>navigator.clipboard.readText())).split('\n');
    expect(message).toBe('Join my Flopcast group “Cinema” and see who wins each day:');
    expect(url).toMatch(/\/\?invite=group-[a-f0-9]{32}~[a-f0-9]{32}$/);
    // Links copied before they carried a sender still join the group, without a friendship.
    const b=await visit('Bobby',new URL(url).search.split('~')[0]);
    await b.getByText('Alice',{exact:true}).waitFor();
    await a.getByRole('button',{name:'Settings'}).click();
    expect(await a.locator('.settingsSection h3').allTextContents()).toEqual(['Account','Privacy','Group']);
    await a.goBack();
    await a.getByRole('button',{name:'Settings'}).waitFor();
    await a.goForward();
    await a.getByRole('button',{name:'Back to Friends'}).waitFor();
    const rename=a.getByRole('button',{name:'Rename group'});
    await rename.click();
    const groupName=a.getByPlaceholder('Group name');
    expect(await groupName.inputValue()).toBe('Cinema');
    await groupName.fill('Discard this');
    await a.getByRole('button',{name:'Cancel'}).click();
    expect(await rename.evaluate(b=>b===document.activeElement)).toBe(true);
    await rename.click();
    expect(await groupName.inputValue()).toBe('Cinema');
    await groupName.fill('Cinema club');
    await groupName.press('Enter');
    await a.locator('.socialTabs .selected').filter({hasText:'Cinema club'}).waitFor();
    await a.getByText('Bobby',{exact:true}).waitFor();
    await a.getByText('Copy group invite',{exact:true}).click();
    expect(await a.evaluate(()=>navigator.clipboard.readText())).toBe('Join my Flopcast group “Cinema club” and see who wins each day:\n'+url);
    const day = await b.evaluate(()=>JSON.parse(localStorage.flopcast).day);
    const apps=['1','2','3','4','5','6'];
    await t.run(async ctx=>{
      await ctx.db.insert('days',{day,apps,number:1,state:'open'});
      for(const app of apps) await ctx.db.insert('answers',{app,n:100,pct:null,after:'',langs:[],play:null,week:null,now:null});
    });
    await t.mutation(api.social.sync,{session:(await a.evaluate(()=>localStorage.flopcastGuest))!,rounds:[{day,apps,guesses:[1e4,1000,400,200,140,100]}]});
    await b.getByRole('button',{name:'Refresh'}).click();
    const row=b.locator('.standings .player:not(.self)');
    expect((await row.innerText()).split(/\s+/)).toEqual(['1','Alice','Organizer','270']);
    expect(await b.locator('.squares i').evaluateAll(all=>all.map(e=>(e as HTMLElement).dataset.tier))).toEqual(['0','1','2','3','4','5']);
    await row.click();
    // Points show before you play. Games, guesses and answers don't.
    await b.getByText('1-day streak · Best 270').waitFor();
    expect(await b.locator('.chips button').allTextContents()).toEqual(['+ Add friend','Cinema club · Organizer']);
    await b.getByText('Finish today’s Daily to compare guesses.').waitFor();
    expect(await b.getByRole('button',{name:'+ Add friend'}).count()).toBe(1);
    expect(await b.locator('#social tr').allInnerTexts()).toEqual(['0','15','30','50','75','100'].map((n,i)=>`Game ${i+1}\t+${n}`));
    await a.getByRole('button',{name:'Settings'}).click();
    // A guest's first sign-in asks nothing and keeps everything.
    await Promise.all([a.waitForEvent('load'),a.getByText('Mock Google').click()]);
    expect(await a.evaluate(()=>localStorage.flopcastGuest)).toBeUndefined();
    expect(await a.evaluate(()=>!!localStorage.flopcastAccount)).toBe(true);
    await b.getByRole('button',{name:'Back',exact:true}).click();
    await b.getByRole('button',{name:'Settings'}).click();
    expect(await b.getByRole('button',{name:'Rename group'}).count()).toBe(0);
    await b.getByText('Mock Google').click();
    await b.getByText('Welcome back, Alice').waitFor();
    await b.getByText('Add 1 group from this device?').waitFor();
    await Promise.all([b.waitForEvent('load'),b.getByText('Not mine',{exact:true}).click()]);
    expect(await b.evaluate(()=>!!localStorage.flopcastAccount)).toBe(true);
    await b.locator('#friends').click();
    await b.getByText('Signed in as Alice').waitFor();
    expect(await b.locator('#friends .profileInitial').innerText()).toBe('A');
    expect(await b.locator('#friends .guestLabel').count()).toBe(0);
    expect(await b.locator('#friends .navName').isVisible()).toBe(false);
    await b.setViewportSize({width:1200,height:800});
    expect(await b.locator('#friends .navName').innerText()).toBe('Alice');
    await b.setViewportSize({width:375,height:800});
    await b.getByRole('button',{name:'Settings'}).click();
    await b.getByRole('button',{name:'Edit name'}).click();
    const nameField=b.getByPlaceholder('Your display name');
    expect(await nameField.inputValue()).toBe('Alice');
    await nameField.fill('Lucia');
    await nameField.press('Enter');
    await b.getByText('Signed in as Lucia').waitFor();
    expect(await b.locator('#friends .profileInitial').innerText()).toBe('L');
    await b.getByRole('button',{name:'Settings'}).click();
    await Promise.all([b.waitForEvent('load'),b.getByText('Sign out',{exact:true}).click()]);
    expect(await b.evaluate(()=>!localStorage.flopcastAccount)).toBe(true);
    await b.locator('#friends').click();
    await b.getByRole('button',{name:'Settings'}).click();
    await b.getByText('Bobby (Guest)').waitFor();
    const edit=b.getByRole('button',{name:'Edit name'});
    await edit.click();
    await nameField.fill('Discard me');
    await b.getByRole('button',{name:'Cancel'}).click();
    expect(await edit.evaluate(b=>b===document.activeElement)).toBe(true);
    await edit.click();
    expect(await nameField.inputValue()).toBe('Bobby');
    await nameField.fill('Robin');
    await b.getByRole('button',{name:'Save',exact:true}).click();
    await b.getByText('Robin (Guest)').waitFor();
    await b.getByRole('button',{name:'Settings'}).click();
    expect(await b.locator('.settingsSection h3').allTextContents()).toEqual(['Account','Privacy','Friends']);
    expect(await b.locator('#friends .profileInitial').count()).toBe(0);
    const sharing = b.getByRole('switch',{name:'Share my guesses'});
    expect(await sharing.isChecked()).toBe(true);
    await sharing.click();
    await b.locator('.guessSharing input:enabled:not(:checked)').waitFor();
    await b.getByRole('button',{name:'Back to Friends'}).click();
    await b.getByRole('button',{name:'Settings'}).click();
    expect(await sharing.isChecked()).toBe(false);
    await sharing.press('Space');
    await b.locator('.guessSharing input:enabled:checked').waitFor();
    await b.getByRole('button',{name:'Back to Friends'}).click();
    await b.getByText('Cinema club').click();
    await b.getByText('Robin (you)').waitFor();
    expect(await b.locator('#social').evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true);

    await b.locator('#closeSocial').click();
    // Two guests sharing a group aren't friends until the recipient accepts.
    const finish = page=>page.evaluate(()=>{
      const save=JSON.parse(localStorage.flopcast);
      save.g=[100,100,100,100,100,100];
      localStorage.flopcast=JSON.stringify(save);
    });
    await finish(b);
    await b.reload();
    const recapBoard=b.locator('.socialRecap');
    // Results open on the group they joined.
    await recapBoard.locator('.player.self').waitFor();
    expect(await recapBoard.locator('.socialTabs [aria-pressed=true]').innerText()).toBe('Cinema club');
    expect(await recapBoard.locator('.player').count()).toBe(2);
    await recapBoard.getByText('Save your scores and streak').click();
    await b.locator('#social').getByRole('button',{name:'Mock Google'}).waitFor();
    await b.locator('#closeSocial').click();
    await recapBoard.getByRole('button',{name:'Friends',exact:true}).click();
    await recapBoard.getByRole('button',{name:'Invite friends'}).waitFor();
    expect(await recapBoard.locator('.socialTabs button').first().innerText()).toBe('Friends');
    expect(await recapBoard.locator('.groupNav .fullBoard').isVisible()).toBe(false);
    await b.locator('#challengeFriend').click();
    // In a group, the challenge invites them to it by default. Both choices are independently editable.
    const withGroup=b.getByRole('checkbox',{name:'Invite them to Cinema club'});
    expect(await withGroup.isChecked()).toBe(true);
    expect(await b.locator('.createChallengeGroup,.groupInvite select').evaluateAll(all=>all.filter(e=>e.checkVisibility()).length)).toBe(0);
    await b.locator('#copyResult').hover();
    const challengePreview = await b.locator('#copyPreview').innerText();
    await b.locator('#copyResult').click();
    expect(await b.evaluate(()=>navigator.clipboard.readText())).toBe(challengePreview);
    const copied=()=>b.evaluate(()=>navigator.clipboard.readText());
    const groupMessage=(await copied()).split('\n'), groupChallenge=groupMessage.at(-1)!;
    expect(groupMessage.at(-2)).toBe('Beat me and join “Cinema club”');
    expect(groupChallenge).toMatch(/~g[0-9a-f]{32}~[0-9a-f]{32}$/);
    // You can invite someone to the group without becoming friends.
    const befriend=b.getByRole('checkbox',{name:'Add them as a friend'});
    await befriend.uncheck();
    await b.locator('#copyResult').click();
    const groupOnly=(await copied()).split('\n').at(-1)!;
    expect(groupOnly).toMatch(/~g[0-9a-f]{32}$/);
    await b.locator('#closeChallenge').click();
    await b.locator('#challengeFriend').click();
    expect(await befriend.isChecked()).toBe(false);
    expect(groupChallenge).toMatch(/-Robin~g/);
    await withGroup.uncheck();
    expect(await befriend.isVisible()).toBe(true);
    await b.locator('#copyResult').click();
    expect(await copied()).not.toMatch(/~|Cinema/);
    await befriend.check();
    await b.locator('#copyResult').click();
    const challenge=(await copied()).split('\n').at(-1)!;
    expect(challenge).toBe(groupChallenge.replace(/~g[0-9a-f]{32}(?=~)/,''));
    expect(await copied()).not.toContain('Cinema club');
    await b.locator('#closeChallenge').click();
    await b.locator('#challengeFriend').click();
    expect(await withGroup.isChecked()).toBe(false);
    expect(await befriend.isChecked()).toBe(true);
    await withGroup.check();
    await b.locator('#closeChallenge').click();
    const c=await visit('Chris');
    await c.locator('#closeSocial').click();
    expect(await c.locator('#activity').isVisible()).toBe(false);
    await finish(c);
    await c.goto(server.url+new URL(challenge).search+new URL(challenge).hash);
    const add=c.getByRole('button',{name:'+ Add Robin as a friend'});
    await add.waitFor();
    expect(await c.locator('.socialRecap .player').count()).toBe(0);
    await add.click();
    await c.locator('.socialRecap .player.self').waitFor();
    expect(await c.locator('.socialRecap .player').count()).toBe(2);
    await c.reload();
    await c.locator('.socialRecap .player.self').waitFor();
    expect(await add.count()).toBe(0);
    await c.locator('#challengeFriend').click();
    await c.locator('.createChallengeGroup').click();
    await c.getByPlaceholder('Group name').fill('Indie club');
    // Cancel goes back to the challenge. So does creating the group, now with its invite included.
    await c.getByRole('button',{name:'Cancel'}).click();
    await c.locator('.dareBox .createChallengeGroup').click();
    await c.getByPlaceholder('Group name').fill('Indie club');
    await c.getByRole('button',{name:'Create group',exact:true}).click();
    const indie=c.getByRole('checkbox',{name:'Invite them to Indie club'});
    await indie.waitFor();
    expect(await indie.isChecked()).toBe(true);
    expect(await c.locator('#social').isVisible()).toBe(false);
    await c.locator('#copyResult').click();
    expect(await c.evaluate(()=>navigator.clipboard.readText())).toMatch(/\nBeat me and join “Indie club”\nhttp\S+~g[0-9a-f]{32}~[0-9a-f]{32}$/);
    await c.locator('#closeChallenge').click();
    await c.locator('.socialRecap').getByText('Indie club').click();
    await c.getByText('Only you so far').waitFor();
    expect(await c.locator('.groupNav .fullBoard').isVisible()).toBe(false);
    await c.getByRole('button',{name:'Copy invite'}).click();
    expect(await c.evaluate(()=>navigator.clipboard.readText())).toMatch(/\?invite=group-[0-9a-f]{32}~[0-9a-f]{32}$/);
    for (const name of ['Ella','Finn']) {
      const member=await visit(name,new URL(url).search);
      await member.locator('.socialTabs').getByText('Friends',{exact:true}).click();
      await member.locator('#social .player').getByText('Lucia').waitFor();
      expect(await member.locator('#social .player').count()).toBe(2);
      // Opening the link again goes straight to the group.
      await member.goto(server.url+new URL(url).search);
      await member.reload();
      await member.locator('.socialTabs .selected').filter({hasText:'Cinema club'}).waitFor();
      expect(new URL(member.url()).search).toBe('');
      await member.close();
    }
    await b.reload();
    await b.locator('.socialRecap .player.self').waitFor();
    expect(await recapBoard.locator('.organizer').count()).toBe(0);
    await b.locator('.socialRecap').getByText('Cinema club').click();
    await b.locator('.socialRecap .player').getByText('Lucia').waitFor();
    expect(await recapBoard.locator('.playerName:has(.organizer) b').allTextContents()).toEqual(['Lucia']);
    expect(await recapBoard.locator('.player').count()).toBe(3);
    await recapBoard.getByRole('button',{name:'4 members ›'}).click();
    await b.locator('#social').getByText('4 members',{exact:true}).waitFor();
    expect(await b.locator('#social .player b').allTextContents()).toEqual(['Robin (you)','Lucia','Ella','Finn']);
    expect(await b.locator('#social .waiting').allTextContents()).toEqual(['Yet to play','Yet to play']);
    await b.locator('#social .selected').filter({hasText:'Cinema club'}).waitFor();
    // A member who isn't friends with the sender yet is offered just that.
    await b.goto(server.url+new URL(url).search);
    await b.reload();
    await b.getByText('Add Lucia?').waitFor();
    expect(await b.getByRole('button',{name:'Add friend',exact:true}).count()).toBe(1);
    const d=await visit('', '', false);
    await d.locator('#start').waitFor();
    await finish(d);
    await d.goto(server.url+new URL(challenge).search+new URL(challenge).hash);
    await d.getByRole('button',{name:'+ Add Robin as a friend'}).click();
    await d.getByPlaceholder('Your display name').fill('Drew');
    await d.getByRole('button',{name:'Add friend',exact:true}).click();
    await d.locator('.socialRecap .player.self').waitFor();
    await d.evaluate(()=>{ const s=JSON.parse(localStorage.flopcast); s.g=[]; localStorage.flopcast=JSON.stringify(s); });
    await d.goto(server.url+'?home');
    await d.getByText('Robin played today').waitFor();
    await d.getByText('Robin played today').click();
    await d.locator('#social .standings').waitFor();
    // Add someone from a shared group, including before they've played.
    const e=await visit('Gabe','#'+new URL(url).searchParams.get('invite'));
    await e.locator('#social .player').getByText('Ella').click();
    await e.locator('#social h2').getByText('Ella').waitFor();
    await e.getByText('No Dailies finished yet').waitFor();
    const cinema=e.getByRole('button',{name:'Cinema club'});
    const menu=e.locator('.chipMenu:visible');
    const dailyTop=await e.locator('.playerTop').first().boundingBox();
    await cinema.click();
    await menu.waitFor();
    expect(await menu.locator('button').allTextContents()).toEqual(['See leaderboard']);
    const anchor=await cinema.boundingBox();
    expect((await menu.boundingBox()).y).toBeCloseTo(anchor.y+anchor.height+6,0);
    expect((await e.locator('.playerTop').first().boundingBox()).y).toBe(dailyTop.y);
    await e.keyboard.press('Escape');
    expect(await menu.count()).toBe(0);
    expect(await cinema.evaluate(button=>button===document.activeElement)).toBe(true);
    await cinema.click();
    await e.getByRole('button',{name:'+ Add friend'}).click();
    await e.locator('.chip').getByText('Friends').waitFor();
    // The browser's Back returns to the group, on the row they came from. Forward opens the page again.
    await e.goBack();
    await e.locator('#social .player:focus').getByText('Ella').waitFor();
    await e.goForward();
    await e.locator('#social h2').getByText('Ella').waitFor();
    await e.getByRole('button',{name:'Back',exact:true}).click();
    await e.locator('.socialTabs').getByText('Friends',{exact:true}).click();
    // Unfriending asks first.
    await e.locator('#social .player').getByText('Ella').click();
    await e.locator('.chip').getByText('Friends').click();
    e.once('dialog',d=>d.dismiss());
    await e.getByRole('button',{name:'Remove friend'}).click();
    e.once('dialog',d=>d.accept());
    await e.getByRole('button',{name:'Remove friend'}).click();
    // They still share a group, so the page stays.
    await e.getByRole('button',{name:'+ Add friend'}).waitFor();
    await e.getByRole('button',{name:'Back',exact:true}).click();
    await e.locator('.socialTabs').waitFor();
    expect(await e.locator('#social .player').getByText('Ella').count()).toBe(0);
    await e.close();

    // Someone with a profile sees the group first, with playing as the next step.
    const ivy=await visit('Ivy');
    await ivy.goto(server.url+new URL(url).search);
    await ivy.reload();
    await ivy.getByRole('button',{name:'Join group'}).click();
    await ivy.locator('#social .player.self').waitFor();
    expect(await ivy.locator('.inviteActions button').allTextContents()).toEqual(['Play today’s six']);
    await ivy.getByRole('button',{name:'Play today’s six'}).click();
    await ivy.locator('.reading #range').waitFor({state:'attached'});
    await ivy.close();
    // A newcomer with an account can sign in from the invitation.
    const jo=await visit('', '', false);
    await jo.goto(server.url+new URL(url).search);
    await jo.reload();
    await jo.getByRole('button',{name:'Already have an account? Sign in'}).click();
    await jo.getByRole('button',{name:'Mock Google'}).waitFor();
    await jo.getByRole('button',{name:'Continue as guest'}).click();
    await jo.getByRole('button',{name:'Join and play'}).waitFor();
    await jo.close();
    // Signing in to an account that exists can bring the guest's friends and groups along.
    const h=await visit('Hank',new URL(url).search);
    await h.getByRole('button',{name:'Settings'}).click();
    await h.getByText('Mock Google').click();
    await h.getByText('Add 1 group from this device?').waitFor();
    await Promise.all([h.waitForEvent('load'),h.getByRole('button',{name:'Add it'}).click()]);
    expect(await h.evaluate(()=>[!!localStorage.flopcastAccount,!!localStorage.flopcastGuest])).toEqual([true,false]);
    await t.run(async ctx=>{ expect((await ctx.db.query('profiles').collect()).some(p=>p.name==='Hank')).toBe(false); });
    await h.close();
    // Someone brand new only picks a name, and today's finished Daily comes with them.
    const fresh=await visit('', '', false);
    await fresh.locator('#start').waitFor();
    await finish(fresh);
    await fresh.goto(server.url+'?home');
    await fresh.evaluate(token=>{ (window as any).credential=token; },secondToken);
    await fresh.locator('#friends').click();
    await fresh.getByText('Mock Google').click();
    await fresh.getByText('What should we call you?').waitFor();
    expect(await fresh.getByPlaceholder('Your display name').inputValue()).toBe('Zoë');
    await fresh.getByPlaceholder('Your display name').fill('Nina');
    await Promise.all([fresh.waitForEvent('load'),fresh.getByRole('button',{name:'Continue'}).click()]);
    await t.run(async ctx=>{
      const nina=(await ctx.db.query('profiles').collect()).find(p=>p.name==='Nina')!;
      expect((await ctx.db.query('finishes').collect()).filter(f=>f.profile===nina._id)).toHaveLength(1);
    });
    await fresh.close();

    // A stranger who takes a group challenge plays first, then can join from the results.
    const kim=await visit('', '', false);
    await kim.locator('#start').waitFor();
    await finish(kim);
    const target=server.url+new URL(groupChallenge).search+new URL(groupChallenge).hash;
    await kim.goto(target);
    await kim.getByRole('button',{name:'Join Cinema club'}).click();
    await kim.getByPlaceholder('Your display name').fill('Kim');
    await kim.getByRole('button',{name:'Join group',exact:true}).click();
    await kim.getByText('You’re in Cinema club.').waitFor();
    await kim.locator('.socialRecap .player.self').waitFor();
    expect(await kim.locator('.socialRecap .socialTabs [aria-pressed=true]').innerText()).toBe('Cinema club');
    await kim.reload();
    await kim.locator('.socialRecap .player.self').waitFor();
    expect(await kim.locator('.challenger button').count()).toBe(0);
    // Someone new taking the dare signs in or picks a guest name, joins its group and plays straight away.
    const dare=new URL(groupChallenge).search+new URL(groupChallenge).hash;
    const mia=await visit('', dare, false);
    await mia.locator('.dareTerms').filter({hasText:'You’ll join Cinema club and become friends with Robin'}).waitFor();
    expect(await mia.locator('#hTitle').innerText()).toBe('Can you beat Robin?');
    await mia.locator('#start').click();
    await mia.getByRole('heading',{name:'Who’s taking the dare?'}).waitFor();
    // Signing in with an account comes back to the same dare. This one has already played today, so it gets the head-to-head.
    const away=await visit('', dare, false);
    await away.evaluate(token=>{ (window as any).credential=token; },secondToken);
    await away.locator('#start').click();
    await Promise.all([away.waitForEvent('load'),away.getByText('Mock Google').click()]);
    await away.locator('.recapping .duel').waitFor();
    expect(new URL(away.url()).search).toBe(new URL(groupChallenge).search);
    await away.close();
    await mia.getByRole('button',{name:'Continue as guest'}).click();
    await mia.getByPlaceholder('Your display name').fill('Mia');
    await mia.locator('#social').getByRole('button',{name:'Take the dare'}).click();
    await mia.locator('body.reading:not(.night)').waitFor();
    await t.run(async ctx=>{
      const mine=(await ctx.db.query('profiles').collect()).find(p=>p.name==='Mia')!;
      expect(mine.groups).toHaveLength(1);
    });
    await mia.close();
    // Accepting just a friend invite through Google resumes the same six without another Start.
    const friendDare = new URL(challenge).search + new URL(challenge).hash;
    const pat = await visit('', friendDare, false);
    await pat.evaluate(()=>{ (window as any).credential='third'; });
    await pat.locator('.dareTerms').filter({hasText:'become friends with Robin'}).waitFor();
    await pat.locator('#start').click();
    await pat.getByText('Mock Google').click();
    await pat.getByPlaceholder('Your display name').fill('Pat');
    await pat.getByRole('button',{name:'Continue',exact:true}).click();
    await pat.locator('body.reading').waitFor();
    expect(new URL(pat.url()).search).toBe(new URL(challenge).search);
    const session = await pat.evaluate(()=>JSON.parse(localStorage.flopcastAccount).session);
    const board = await t.query(api.social.board,{session,day});
    expect(board.groups).toHaveLength(0);
    expect(board.rows.some(row=>row.name==='Robin')).toBe(true);
    await pat.close();
    // Joining from an invitation without the friend part makes no friends.
    const lou=await visit('', '', false);
    await lou.locator('#start').waitFor();
    await finish(lou);
    await lou.goto(server.url+new URL(groupOnly).search+new URL(groupOnly).hash);
    await lou.getByRole('button',{name:'Join Cinema club'}).waitFor();
    expect(await lou.locator('.challenger small').innerText()).toBe('Members can see your scores.');
    await lou.getByRole('button',{name:'Join Cinema club'}).click();
    await lou.getByPlaceholder('Your display name').fill('Lou');
    await lou.getByRole('button',{name:'Join group',exact:true}).click();
    await lou.locator('.socialRecap .player.self').waitFor();
    await lou.locator('.socialRecap').getByRole('button',{name:'Friends',exact:true}).click();
    await lou.locator('.socialRecap .emptyBoard').waitFor();
    // The same choice applies to the group's own invite link.
    await lou.locator('#friends').click();
    await lou.locator('#social .socialTabs').getByText('Cinema club').click();
    await lou.locator('#social .withFriends').uncheck();
    await lou.getByText('Copy group invite',{exact:true}).click();
    expect(await lou.evaluate(()=>navigator.clipboard.readText())).toMatch(/\?invite=group-[0-9a-f]{32}$/);
    await lou.close();
    // With two groups, the challenge names the one you choose.
    await kim.locator('#friends').click();
    await kim.locator('#social .groupNav').getByRole('button',{name:'Create group'}).click();
    await kim.getByPlaceholder('Group name').fill('Second club');
    await kim.getByRole('button',{name:'Create group',exact:true}).click();
    await kim.getByText('Copy group invite',{exact:true}).waitFor();
    await kim.locator('#closeSocial').click();
    await kim.locator('#challengeFriend').click();
    const pick=kim.getByLabel('Group to invite them to');
    await pick.waitFor();
    expect(await pick.evaluate((s:HTMLSelectElement)=>s.selectedOptions[0].text)).toBe('Cinema club');
    await pick.selectOption('Second club');
    await kim.locator('#copyResult').click();
    expect(await kim.evaluate(()=>navigator.clipboard.readText())).toContain('Beat me and join “Second club”');
    expect(await kim.locator('.dareBox').evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true);
    await kim.close();

    const narrow=await visit('LongDisplayNameForMobile');
    expect(await narrow.locator('#friends .navName').evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true);
    await narrow.setViewportSize({width:320,height:640});
    await checkHeader(narrow);
    await narrow.getByText('LongDisplayNameForMobile (Guest)').waitFor();
    expect(await narrow.locator('#friends .navProfile').isVisible()).toBe(false);
    await narrow.close();
    const guest=await visit('', '', false);
    await guest.locator('#start').waitFor();
    expect(await guest.locator('#friends .navProfile').count()).toBe(0);
    await finish(guest);
    await guest.reload();
    await guest.locator('#challengeFriend').click();
    expect(await guest.locator('#withInvite').isChecked()).toBe(false);
    await guest.locator('#withInvite').check();
    expect(await guest.locator('#copyResult').isDisabled()).toBe(true);
    expect(await guest.locator('#shareResult').isDisabled()).toBe(true);
    const backgrounds = await guest.locator('.dareBox .go').evaluateAll(buttons => buttons.map(b => getComputedStyle(b).backgroundColor));
    expect(backgrounds[0]).toBe(backgrounds[1]);
    const create = guest.locator('.inviteOption .primary');
    expect(await create.evaluate(b => b.clientHeight)).toBeGreaterThanOrEqual(44);
    await guest.getByPlaceholder('Your display name').fill('Casey');
    await guest.getByRole('button',{name:'Create guest profile'}).click();
    await guest.locator('#copyResult').click();
    expect(await guest.evaluate(()=>navigator.clipboard.readText())).toMatch(/~[0-9a-f]{32}$/);
  } finally { server.close(); await browser.close(); }
},35000);
