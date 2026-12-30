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
          renderButton(host){const b=document.createElement('button');b.textContent='Mock Google';b.onclick=()=>callback({credential:'fixture'});host.append(b)}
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
        const db=req.headers().authorization === 'Bearer fixture'?signed:t;
        const value=await db[req.url().endsWith('/mutation')?'mutation':'query'](api.social[fn],args[0]);
        return route.fulfill({json:{status:'success',value:value??null,logLines:[]}});
      });
      await page.goto(server.url+hash);
      if (!setup) return page;
      if(!hash) await page.locator('#friends').click();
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
    await a.getByText('Copy group link',{exact:true}).click();
    const url=await a.evaluate(()=>navigator.clipboard.readText());
    expect(url).toMatch(/\/#group-[a-f0-9]{32}$/);
    const b=await visit('Bobby',new URL(url).hash);
    await b.getByText('Alice',{exact:true}).waitFor();
    await a.getByRole('button',{name:'Settings'}).click();
    expect(await a.locator('.settingsSection h3').allTextContents()).toEqual(['Account','Privacy','Group']);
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
    await a.getByText('Copy group link',{exact:true}).click();
    expect(await a.evaluate(()=>navigator.clipboard.readText())).toBe(url);
    const day = await b.evaluate(()=>JSON.parse(localStorage.flopcast).day);
    await t.run(async ctx=>{
      const alice=await ctx.db.query('profiles').filter(q=>q.eq(q.field('name'),'Alice')).unique();
      const apps=['1','2','3','4','5','6'];
      for(const app of apps) await ctx.db.insert('answers',{app,n:100,pct:null,after:'',langs:[],play:null,week:null,now:null});
      await ctx.db.insert('finishes',{profile:alice!._id,day,apps,guesses:[1e4,1000,400,200,140,100],score:270});
    });
    await b.getByRole('button',{name:'Refresh'}).click();
    const row=b.locator('.standings summary');
    expect((await row.innerText()).split(/\s+/)).toEqual(['1','Alice','270']);
    expect(await b.locator('.squares i').evaluateAll(all=>all.map(e=>(e as HTMLElement).dataset.tier))).toEqual(['0','1','2','3','4','5']);
    expect(await b.locator('.standings table').isVisible()).toBe(false);
    await row.click();
    // Points show before you play. Games, guesses and answers don't.
    expect(await b.locator('.standings tr').allInnerTexts()).toEqual(['0','15','30','50','75','100'].map((n,i)=>`Game ${i+1}\t+${n}`));
    await a.getByRole('button',{name:'Settings'}).click();
    await a.getByText('Mock Google').click();
    await Promise.all([a.waitForEvent('load'),a.getByText('Link my guest profile').click()]);
    expect(await a.evaluate(()=>!!localStorage.flopcastAccount)).toBe(true);
    await b.getByRole('button',{name:'Settings'}).click();
    expect(await b.getByRole('button',{name:'Rename group'}).count()).toBe(0);
    await b.getByText('Mock Google').click();
    await b.getByText('Sign in as Alice?').waitFor();
    await Promise.all([b.waitForEvent('load'),b.getByText('Keep separate',{exact:true}).click()]);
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
    await Promise.all([b.waitForEvent('load'),b.getByText('Sign out',{exact:true}).click()]);
    expect(await b.evaluate(()=>!localStorage.flopcastAccount)).toBe(true);
    await b.locator('#friends').click();
    await b.getByRole('button',{name:'Settings'}).click();
    await b.getByText('Bobby · Guest').waitFor();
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
    await b.getByText('Bobby (you)').waitFor();
    expect(await b.locator('#social').evaluate(d=>d.scrollWidth<=d.clientWidth)).toBe(true);

    await b.locator('#closeSocial').click();
    await t.run(async ctx => {
      await ctx.db.insert('days',{day,apps:['1','2','3','4','5','6'],number:1,state:'open'});
    });
    // Two guests sharing a group aren't friends until the recipient accepts.
    const finish = page=>page.evaluate(()=>{
      const save=JSON.parse(localStorage.flopcast);
      save.g=[100,100,100,100,100,100];
      localStorage.flopcast=JSON.stringify(save);
    });
    await finish(b);
    await b.reload();
    const recapBoard=b.locator('.socialRecap');
    await recapBoard.getByRole('button',{name:'Invite friends'}).waitFor();
    expect(await recapBoard.locator('.socialTabs button').first().innerText()).toBe('Friends');
    expect(await recapBoard.locator('[aria-pressed=true]').innerText()).toBe('Friends');
    expect(await recapBoard.locator('.fullBoard').isVisible()).toBe(false);
    await recapBoard.getByText('Cinema club').click();
    await recapBoard.locator('.player.self').waitFor();
    expect(await recapBoard.locator('.player').count()).toBe(2);
    await b.locator('#challengeFriend').click();
    await b.locator('#copyResult').click();
    const copied=()=>b.evaluate(()=>navigator.clipboard.readText());
    expect(await copied()).not.toContain('~');
    await b.locator('#withInvite').check();
    await b.locator('#copyResult').click();
    const challenge=(await copied()).split('\n').at(-1)!;
    expect(challenge).toMatch(/~[0-9a-f]{32}$/);
    expect(challenge).not.toContain('Bobby');
    await b.locator('#closeChallenge').click();
    await b.locator('#challengeFriend').click();
    expect(await b.locator('#withInvite').isChecked()).toBe(false);
    await b.locator('#closeChallenge').click();
    const c=await visit('Chris');
    await c.locator('#closeSocial').click();
    expect(await c.locator('#activity').isVisible()).toBe(false);
    await finish(c);
    await c.goto(server.url+new URL(challenge).search+new URL(challenge).hash);
    const add=c.getByRole('button',{name:'+ Add Bobby as a friend'});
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
    await c.getByRole('button',{name:'Create group',exact:true}).click();
    await c.getByText('Copy group link',{exact:true}).waitFor();
    await c.locator('#closeSocial').click();
    await c.locator('.socialRecap').getByText('Indie club').click();
    await c.getByText('Only you so far').waitFor();
    expect(await c.locator('.fullBoard').isVisible()).toBe(false);
    await c.getByRole('button',{name:'Copy invite link'}).click();
    expect(await c.evaluate(()=>navigator.clipboard.readText())).toMatch(/#group-[0-9a-f]{32}$/);
    for (const name of ['Ella','Finn']) {
      const member=await visit(name,new URL(url).hash);
      await member.close();
    }
    await b.reload();
    await b.locator('.socialRecap .player.self').waitFor();
    await b.locator('.socialRecap').getByText('Cinema club').click();
    await b.locator('.socialRecap .player').getByText('Alice').waitFor();
    expect(await recapBoard.locator('.player').count()).toBe(3);
    await recapBoard.getByRole('button',{name:'4 members ›'}).click();
    await b.locator('#social').getByText('4 members',{exact:true}).waitFor();
    expect(await b.locator('#social .player b').allTextContents()).toEqual(['Bobby (you)','Alice','Ella','Finn']);
    expect(await b.locator('#social .waiting').allTextContents()).toEqual(['Yet to play','Yet to play']);
    await b.locator('#social .selected').filter({hasText:'Cinema club'}).waitFor();
    const d=await visit('', '', false);
    await d.locator('#start').waitFor();
    await finish(d);
    await d.goto(server.url+new URL(challenge).search+new URL(challenge).hash);
    await d.getByRole('button',{name:'+ Add Bobby as a friend'}).click();
    await d.getByPlaceholder('Your display name').fill('Drew');
    await d.getByRole('button',{name:'Add friend',exact:true}).click();
    await d.locator('.socialRecap .player.self').waitFor();
    await d.evaluate(()=>{ const s=JSON.parse(localStorage.flopcast); s.g=[]; localStorage.flopcast=JSON.stringify(s); });
    await d.goto(server.url+'?home');
    await d.getByText('Bobby played today').waitFor();
    await d.getByText('Bobby played today').click();
    await d.locator('#social .standings').waitFor();

    const narrow=await visit('LongDisplayNameForMobile');
    expect(await narrow.locator('#friends .navName').evaluate(e=>e.scrollWidth>e.clientWidth)).toBe(true);
    await narrow.setViewportSize({width:320,height:640});
    await checkHeader(narrow);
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
},25000);
