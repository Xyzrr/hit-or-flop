import { test, expect, beforeEach, afterEach, vi } from 'vitest';
import { convexTest } from 'convex-test';
import { api } from '../convex/_generated/api';
import schema from '../convex/schema';
import { completed, restore } from '../site/account.js';
beforeEach(() => {
  vi.stubEnv('GOOGLE_TEST_EMAILS','tester@example.com');
  vi.stubEnv('GOOGLE_CLIENT_ID','mock');
});
afterEach(() => { vi.unstubAllEnvs(); });
const modules = import.meta.glob('../convex/**/*.*s');
const social = api.social;
const day = '2026-12-30', apps = ['1','2','3','4','5','6'];
const round = (n:number) => ({day,apps,guesses:apps.map(()=>n)});
const alice = { session:'a'.repeat(64), name:'Alice', invite:'1'.repeat(32) };
const bob = {session:'b'.repeat(64),name:'Bob',invite:'2'.repeat(32)};
const invite = '3'.repeat(32);
const identity = { issuer:'https://accounts.google.com', subject:'fixture',email:'tester@example.com',emailVerified:true };
const link = { ...alice, expected:null, next:'c'.repeat(64), choice:'link' as const };
async function fixture() {
  const t = convexTest(schema, modules);
  await t.run(async ctx=>{
    await ctx.db.insert('days',{day,apps,number:2,state:'open'});
    for (const app of apps) await ctx.db.insert('answers',{app,n:100,pct:null,after:'',langs:[],play:null,week:null,now:null});
  });
  for (const p of [alice,bob]) await t.mutation(social.register,p);
  await t.mutation(social.join,{session:bob.session,kind:'friend',token:alice.invite});
  return t;
}
test('editing a display name changes only the caller’s name',async()=>{
  const t=await fixture(), session=alice.session;
  const group=await t.mutation(social.makeGroup,{session,invite,name:'Team'});
  await t.mutation(social.join,{session:bob.session,kind:'group',token:invite});
  await t.mutation(social.sync,{session,rounds:[round(100)]});
  const before=await t.query(social.board,{session,day,group});
  const edit=(displayName:string)=>t.mutation(social.manage,{session,change:{displayName}});
  await expect(edit('   ')).rejects.toThrow(/2–24/);
  await expect(edit('a'.repeat(25))).rejects.toThrow(/2–24/);
  await edit('  Ana   María ');
  expect(await t.query(social.board,{session,day,group})).toEqual({...before,name:'Ana María',
    rows:before.rows.map(r=>r.self?{...r,name:'Ana María'}:r)});
  expect(await t.query(social.preview,{kind:'friend',token:alice.invite})).toBe('Ana María');
  const friends=await t.query(social.board,{session:bob.session,day});
  expect(friends.rows.map(r=>r.name)).toEqual(['Ana María','Bob']);
});

test('the group organizer follows ownership, independent of scores and friendships',async()=>{
  const t=await fixture(), session=bob.session;
  const group=await t.mutation(social.makeGroup,{session:alice.session,invite,name:'Team'});
  await t.mutation(social.join,{session,kind:'group',token:invite});
  await t.mutation(social.sync,{session,rounds:[round(100)]});
  const members=async()=>(await t.query(social.board,{session,day,group})).rows;
  expect((await members()).map(r=>[r.name,r.organizer])).toEqual([['Bob',false],['Alice',true]]);
  expect((await t.query(social.board,{session,day})).rows.some(r=>r.organizer)).toBe(false);
  await t.mutation(social.manage,{session:alice.session,change:{leave:group}});
  expect(await members()).toMatchObject([{name:'Bob',organizer:true}]);
});

test('a group link befriends whoever copied it, and nobody else',async()=>{
  const t=await fixture();
  const cara={session:'c'.repeat(64),name:'Cara',invite:'4'.repeat(32)}, dan={session:'d'.repeat(64),name:'Dan',invite:'5'.repeat(32)};
  for(const p of [cara,dan]) await t.mutation(social.register,p);
  const group=await t.mutation(social.makeGroup,{session:alice.session,invite,name:'Team'});
  const join=(session:string,from?:string)=>t.mutation(social.join,{session,kind:'group',token:invite,from});
  const friends=async(p:typeof alice)=>(await t.query(social.board,{session:p.session,day})).rows.filter(r=>!r.self).map(r=>r.name);
  await join(bob.session);
  await join(cara.session,bob.invite);
  await join(cara.session,bob.invite);
  expect(await friends(cara)).toEqual(['Bob']);
  expect((await friends(bob)).sort()).toEqual(['Alice','Cara']);
  expect(await friends(alice)).toEqual(['Bob']);
  // Your own link, and a reset code still leave you in the group.
  await join(cara.session,cara.invite);
  expect(await friends(cara)).toEqual(['Bob']);
  await t.mutation(social.manage,{session:bob.session,change:{rotate:'6'.repeat(32)}});
  expect(await join(dan.session,bob.invite)).toBe(group);
  expect(await friends(dan)).toEqual([]);
  expect((await t.query(social.board,{session:dan.session,day,group})).rows).toHaveLength(4);
});

test('group members can see a record and add each other, and strangers can’t',async()=>{
  const t=await fixture();
  const cara={session:'c'.repeat(64),name:'Cara',invite:'4'.repeat(32)};
  await t.mutation(social.register,cara);
  const people=(await t.query(social.board,{session:bob.session,day})).rows, id=people.find(r=>r.name==='Alice')!.id;
  const see=(p:typeof alice,on=day)=>t.query(social.player,{session:p.session,id,day:on});
  const add=(p:typeof alice,who=id)=>t.mutation(social.manage,{session:p.session,change:{add:who}});
  await expect(see(cara)).rejects.toThrow(/isn’t in/);
  await expect(add(cara)).rejects.toThrow(/same group/);
  expect(await see(bob)).toMatchObject({name:'Alice',friend:true,groups:[],today:null,best:null,recent:[],both:0});
  await t.run(async ctx=>{
    for(const [d,score] of [['2026-12-25',600],['2026-12-28',100],['2026-12-29',201]] as const)
      await ctx.db.insert('finishes',{profile:id,day:d,apps,guesses:round(1).guesses,score});
  });
  // Yesterday's finish keeps the streak alive. Missing a whole day ends it.
  expect(await see(bob)).toMatchObject({streak:2,best:600,end:'2026-12-29',recent:[
    {day:'2026-12-25',score:600,mine:null},{day:'2026-12-28',score:100,mine:null},{day:'2026-12-29',score:201,mine:null}]});
  // Days you both played count between you, unless the games changed in between.
  const me=(await t.query(social.board,{session:bob.session,day})).rows.find(r=>r.self)!.id;
  await t.run(async ctx=>{
    for(const [d,score,games] of [['2026-12-25',50,apps],['2026-12-28',300,apps],['2026-12-29',600,[...apps].reverse()]] as const)
      await ctx.db.insert('finishes',{profile:me,day:d,apps:[...games],guesses:round(1).guesses,score});
  });
  expect(await see(bob)).toMatchObject({wins:1,losses:1,both:2});
  expect((await see(bob)).recent.map(r=>r.mine)).toEqual([50,300,null]);
  expect(await see(bob,'2026-12-31')).toMatchObject({streak:0});
  const group=await t.mutation(social.makeGroup,{session:alice.session,invite,name:'Team'});
  await t.mutation(social.join,{session:cara.session,kind:'group',token:invite});
  expect(await see(cara)).toMatchObject({best:600,friend:false,both:0,groups:[{name:'Team',organizer:true,mine:false}]});
  const flags=async()=>(await t.query(social.board,{session:cara.session,day,group})).rows.map(r=>[r.name,r.friend]);
  expect(await flags()).toEqual([['Alice',false],['Cara',false]]);
  await add(cara);
  await add(cara);
  expect(await flags()).toEqual([['Alice',true],['Cara',false]]);
  expect((await t.query(social.board,{session:alice.session,day})).rows.map(r=>r.name).sort()).toEqual(['Alice','Bob','Cara']);
  await expect(t.mutation(social.manage,{session:alice.session,change:{add:id}})).rejects.toThrow(/same group/);
});

test('membership, invite rotation, early scores and guess visibility',async()=>{
  const t = await fixture(), session = bob.session;
  const group = await t.mutation(social.makeGroup,{session:alice.session,invite,name:'Team'});
  await expect(t.query(social.board,{session,day,group})).rejects.toThrow(/Join/);
  await t.mutation(social.join,{session,kind:'group',token:invite});
  await t.mutation(social.sync,{session:alice.session,rounds:[round(100)]});
  const read = async ()=>(await t.query(social.board,{session,day,group})).rows.find(r=>!r.self);
  for (const args of [{session,day}, {session,day,group}]) {
    const board = await t.query(social.board,args);
    expect(board.unlocked).toBe(false);
    expect(board.rows[0]).toMatchObject({self:false,done:true,score:600,points:Array(6).fill(100),guesses:null});
    expect(board.rows[1]).toMatchObject({self:true,done:false,score:null,points:null,guesses:null});
  }
  await t.mutation(social.sync,{session,rounds:[{...round(10),apps:[...apps].reverse()}]});
  expect(await read()).toMatchObject({score:600,guesses:null});
  await t.mutation(social.sync,{session,rounds:[round(10)]});
  expect(await read()).toMatchObject({score:600,guesses:round(100).guesses});
  await t.mutation(social.manage,{session:alice.session,change:{share:false}});
  expect(await read()).toMatchObject({guesses:null,points:Array(6).fill(100)});
  await expect(t.mutation(social.manage,{session,change:{group,name:'New name'}})).rejects.toThrow(/organizer/);
  await t.mutation(social.manage,{session:alice.session,change:{group,name:'New name'}});
  expect(await t.query(social.preview,{kind:'group',token:invite})).toBe('New name');
  expect(await read()).toMatchObject({score:600,guesses:null});
  await expect(t.mutation(social.manage,{session,change:{group,rotate:bob.invite}})).rejects.toThrow(/organizer/);
  await t.mutation(social.manage,{session:alice.session,change:{group,rotate:bob.invite}});
  expect(await t.query(social.preview,{kind:'group',token:invite})).toBeNull();
});
test('only the organizer can remove a member, who can’t return until the link is reset',async()=>{
  const t=await fixture(), cara={session:'c'.repeat(64),name:'Cara',invite:'4'.repeat(32)};
  await t.mutation(social.register,cara);
  const link='7'.repeat(32), group=await t.mutation(social.makeGroup,{session:alice.session,name:'Club',invite:link});
  expect(await t.query(social.preview,{kind:'group',token:link,session:bob.session})).toBe('Club');
  for (const p of [bob,cara]) await t.mutation(social.join,{session:p.session,kind:'group',token:link});
  expect(await t.query(social.preview,{kind:'group',token:link,session:bob.session})).toBeNull();
  const ids=await t.run(async ctx=>Object.fromEntries((await ctx.db.query('profiles').collect()).map(p=>[p.name,p._id])));
  const expel=(session:string,id:any,rotate?:string)=>t.mutation(social.manage,{session,change:{group,expel:id,...rotate && {rotate}}});
  await expect(expel(bob.session,ids.Cara)).rejects.toThrow(/organizer/);
  await expect(expel(alice.session,ids.Alice)).rejects.toThrow(/Already removed/);
  await expel(alice.session,ids.Bob);
  await expect(expel(alice.session,ids.Bob)).rejects.toThrow(/Already removed/);
  await expect(t.query(social.board,{session:bob.session,day:'2026-12-30',group})).rejects.toThrow(/Join this group/);
  expect((await t.query(social.board,{session:bob.session,day:'2026-12-30'})).groups).toEqual([]);
  await expect(t.mutation(social.join,{session:bob.session,kind:'group',token:link})).rejects.toThrow(/removed/);
  const board=await t.query(social.board,{session:cara.session,day:'2026-12-30',group});
  expect(board.rows.map(r=>r.name).sort()).toEqual(['Alice','Cara']);
  expect(board.groups[0].invite).toBe(link);
  await t.mutation(social.manage,{session:alice.session,change:{group,rotate:'8'.repeat(32)}});
  await t.mutation(social.join,{session:bob.session,kind:'group',token:'8'.repeat(32)});
  // A page still open from before resets the link as it removes someone.
  await expel(alice.session,ids.Bob,'9'.repeat(32));
  await expect(t.mutation(social.join,{session:bob.session,kind:'group',token:'8'.repeat(32)})).rejects.toThrow(/expired/);
  await t.mutation(social.join,{session:bob.session,kind:'group',token:'9'.repeat(32)});
});
test('challenge links carry nobody, the sender, or a group and the sender',async()=>{
  const { encode, decode, encodeFree, decodeFree }=await import('../site/rules.js');
  const g=[1,2,3,4,5,6], from='a'.repeat(32), group='b'.repeat(32);
  for (const [make,read] of [[encode(1,g),decode],[encodeFree(['1','2','3','4','5','6'],g),decodeFree]] as const) {
    const plain=read(make);
    expect(plain!.guesses).toEqual(g);
    expect(plain).not.toHaveProperty('invite');
    expect(read(make+'~'+from)).toEqual({...plain,invite:from});
    expect(read(make+'~'+group+'~'+from)).toBeNull();
    expect(read(make+'~g'+group+'~'+from)).toEqual({...plain,invite:from,group});
    expect(read(make+'~g'+group)).toEqual({...plain,group});
    expect(read(make+'~'+group+'~'+from+'~'+from)).toBeNull();
  }
  for (const name of ['Sam','Ana María','O’Neil-Ø (x)~g','🎮 李']) {
    for (const [make,read] of [[encode(1,g,name),decode],[encodeFree(['1','2','3','4','5','6'],g,name),decodeFree]] as const) {
      expect(make).toMatch(/^[\w%.-]+$/);
      expect(read(make+'~g'+group+'~'+from)).toMatchObject({name,guesses:g,group,invite:from});
    }
  }
});
test('verified promotion retains profile, friendships, ownership and history, revoking the previous session',async()=>{
  const t=await fixture(), g=t.withIdentity(identity), session=alice.session;
  await t.mutation(social.makeGroup,{session,invite,name:'Club'});
  await t.mutation(social.sync,{session,rounds:[round(100)]});
  const before=await t.query(social.board,{session,day});
  await expect(t.mutation(social.connect,link)).rejects.toThrow(/Google/);
  await expect(t.withIdentity({...identity,issuer:'other'}).mutation(social.connect,link)).rejects.toThrow(/Google/);
  const id=await g.mutation(social.connect,link);
  expect(id).toBe(before.rows.find(r=>r.self)?.id);
  await expect(t.query(social.history,{session})).rejects.toThrow(/expired/);
  expect(await t.query(social.board,{session:link.next,day})).toEqual({...before,linked:true});
  await t.mutation(social.logout,{session:link.next});
  await expect(t.query(social.history,{session:link.next})).rejects.toThrow(/expired/);
});
test('linking a guest uses the name chosen on that screen, or keeps the old one if it’s blank',async()=>{
  for(const [name,expected] of [[' New  name ','New name'],['','Alice']]){
    const t=await fixture(), g=t.withIdentity(identity);
    const id=await g.mutation(social.connect,{...link,name});
    expect(await g.query(social.account,{})).toMatchObject({id,name:expected});
    expect((await t.query(social.board,{session:bob.session,day})).rows.map(r=>r.name).sort()).toEqual([expected,'Bob'].sort());
  }
  const t=await fixture();
  await expect(t.withIdentity(identity).mutation(social.connect,{...link,name:'x'})).rejects.toThrow(/2–24/);
});
test('merging a guest moves friends, groups and best scores, then removes the guest',async()=>{
  const t=await fixture(), g=t.withIdentity(identity), next='d'.repeat(64);
  const cara={session:'c'.repeat(64),name:'Cara',invite:'4'.repeat(32)}, dan={session:'e'.repeat(64),name:'Dan',invite:'5'.repeat(32)};
  for(const p of [cara,dan]) await t.mutation(social.register,p);
  // Alice has the account. Bob is the guest, friends with Alice and Cara, and runs a group with Dan.
  const id=await g.mutation(social.connect,{...link,next:'f'.repeat(64)});
  await t.mutation(social.join,{session:cara.session,kind:'friend',token:bob.invite});
  const group=await t.mutation(social.makeGroup,{session:bob.session,invite,name:'Team'});
  await t.mutation(social.join,{session:dan.session,kind:'group',token:invite});
  await t.mutation(social.sync,{session:'f'.repeat(64),rounds:[round(10)]});
  await t.mutation(social.sync,{session:bob.session,rounds:[round(100)]});
  expect(await g.query(social.account,{session:bob.session})).toEqual({id,name:'Alice',days:[day],guest:{friends:1,groups:1}});
  const merge={...link,session:bob.session,next,expected:id,choice:'merge' as const};
  await expect(t.mutation(social.connect,merge)).rejects.toThrow(/Google/);
  await expect(g.mutation(social.connect,{...merge,session:'f'.repeat(64)})).rejects.toThrow(/sign in again/);
  expect(await g.mutation(social.connect,merge)).toBe(id);
  const mine=await t.query(social.board,{session:next,day});
  expect(mine.rows.map(r=>[r.name,r.score])).toEqual([['Alice',600],['Cara',null]]);
  expect(mine.groups).toMatchObject([{id:group,owner:true}]);
  expect((await t.query(social.board,{session:dan.session,day,group})).rows.map(r=>[r.name,r.organizer])).toEqual([['Alice',true],['Dan',false]]);
  expect((await t.query(social.board,{session:cara.session,day})).rows.map(r=>r.name)).toEqual(['Alice','Cara']);
  await expect(t.query(social.history,{session:bob.session})).rejects.toThrow(/expired/);
  expect(await g.query(social.account,{session:bob.session})).toMatchObject({guest:null});
  await t.run(async ctx=>{
    expect(await ctx.db.query('profiles').collect()).toHaveLength(3);
    expect(await ctx.db.query('finishes').collect()).toHaveLength(1);
  });
});
test('account race fails closed, explicit import keeps best score and separate guest access',async()=>{
  const t=await fixture(), g=t.withIdentity(identity);
  await t.mutation(social.sync,{session:alice.session,rounds:[round(10)]});
  await t.mutation(social.sync,{session:bob.session,rounds:[round(100)]});
  const id=await g.mutation(social.connect,link);
  const next='d'.repeat(64), args={...link,session:bob.session,next};
  await expect(g.mutation(social.connect,args)).rejects.toThrow(/changed/);
  expect(await g.query(social.account,{})).toMatchObject({id,name:'Alice'});
  await expect(g.mutation(social.connect,{...args,expected:id})).rejects.toThrow(/exists/);
  await g.mutation(social.connect,{...args,expected:id,choice:'separate'});
  expect(await t.query(social.history,{session:next})).toEqual([round(10)]);
  const sync={session:next,rounds:[round(100),round(10)],importing:true};
  await expect(t.mutation(social.sync,sync)).rejects.toThrow(/Google/);
  await g.mutation(social.sync,sync);
  for(const session of [next,bob.session]) expect(await t.query(social.history,{session})).toEqual([round(100)]);
  expect((await t.query(social.board,{session:bob.session,day})).name).toBe('Bob');
});
test('restore leaves guest copy and unfinished rounds intact',()=>{
  const yesterday='2026-12-29';
  const guest={day:yesterday,g:[2],lineups:{[yesterday]:apps},history:{}};
  const account=restore(guest,[round(100)],day);
  expect(account.history[yesterday]).toEqual([2]);
  expect(completed(account)).toEqual([round(100)]);
  expect(guest.g).toEqual([2]);
});

test('expired account sessions can reconnect and invalid rounds are reported without overwriting history',async()=>{
  const t=await fixture(), g=t.withIdentity(identity);
  const id=await g.mutation(social.connect,link);
  const session=link.next;
  expect(await g.mutation(social.sync,{session,importing:true,rounds:[round(100),{...round(10),apps:['missing']}]})).toEqual([day]);
  vi.useFakeTimers({now:Date.now()+31*86400000});
  try {
    await expect(t.query(social.history,{session})).rejects.toThrow(/expired/);
    const next='9'.repeat(64);
    await g.mutation(social.connect,{...link,expected:id,choice:'separate',next});
    expect(await t.query(social.history,{session:next})).toEqual([round(100)]);
    expect((await t.query(social.board,{session:next,day})).rows).toHaveLength(2);
  } finally { vi.useRealTimers(); }
});

test('Google testing requires a verified, listed account on both lookup and linking',async()=>{
  const t=await fixture();
  for(const claims of [{emailVerified:false},{email:'another@example.com'}]){
    const unlisted=t.withIdentity({...identity,...claims});
    const reason=claims.email?/testers/:/Verify/;
    await expect(unlisted.query(social.account,{})).rejects.toThrow(reason);
    await expect(unlisted.mutation(social.connect,link)).rejects.toThrow(reason);
  }
  vi.stubEnv('GOOGLE_TEST_EMAILS','');
  expect(await t.query(social.googleClient,{})).toBeNull();
  await expect(t.withIdentity(identity).mutation(social.connect,link)).rejects.toThrow(/testers/);
  expect((await t.query(social.board,{session:alice.session,day})).linked).toBe(false);
});

test('only the exact public setting opens Google sign-in, and closing it keeps guests and existing sessions',async()=>{
  const t=await fixture(), stranger=t.withIdentity({...identity,email:'another@example.com'});
  vi.stubEnv('GOOGLE_TEST_EMAILS','');
  for(const value of ['','true','Public','tester']){
    vi.stubEnv('GOOGLE_SIGN_IN',value);
    expect(await t.query(social.googleClient,{})).toBeNull();
    await expect(stranger.mutation(social.connect,link)).rejects.toThrow(/testers/);
  }
  vi.stubEnv('GOOGLE_SIGN_IN','public');
  expect(await t.query(social.googleClient,{})).toBe('mock');
  await stranger.mutation(social.connect,link);
  vi.stubEnv('GOOGLE_SIGN_IN','');
  await expect(stranger.query(social.account,{})).rejects.toThrow(/testers/);
  expect(await t.query(social.history,{session:link.next})).toEqual([]);
  expect(await t.query(social.history,{session:bob.session})).toEqual([]);
});

test('public sign-in still rejects missing, foreign and unverified identities',async()=>{
  const t=await fixture();
  vi.stubEnv('GOOGLE_TEST_EMAILS','');
  vi.stubEnv('GOOGLE_SIGN_IN','public');
  const {email:_,...noEmail}=identity;
  for(const who of [t,t.withIdentity({...identity,issuer:'https://evil.example'}),
    t.withIdentity({...identity,emailVerified:false}),t.withIdentity(noEmail)]){
    await expect(who.query(social.account,{})).rejects.toThrow(/Google/);
    await expect(who.mutation(social.connect,link)).rejects.toThrow(/Google/);
  }
  expect((await t.query(social.board,{session:alice.session,day})).linked).toBe(false);
});

test('public accounts are told apart by Google subject, never email, and keep their own history',async()=>{
  const t=await fixture();
  vi.stubEnv('GOOGLE_TEST_EMAILS','');
  vi.stubEnv('GOOGLE_SIGN_IN','public');
  await t.mutation(social.sync,{session:alice.session,rounds:[round(100)]});
  const first=t.withIdentity(identity), second=t.withIdentity({...identity,subject:'someone-else'});
  const id=await first.mutation(social.connect,link);
  expect(await second.query(social.account,{})).toBeNull();
  const next='e'.repeat(64);
  await expect(second.mutation(social.connect,{...link,session:undefined,next,expected:id,choice:'separate'})).rejects.toThrow(/changed/);
  const other=await second.mutation(social.connect,{...link,session:undefined,next,choice:'separate',name:'Other',invite});
  expect(other).not.toBe(id);
  expect(await t.query(social.history,{session:next})).toEqual([]);
  expect(await t.query(social.history,{session:link.next})).toEqual([round(100)]);
  // Another account can't import into this one, and a changed address still finds the same profile.
  await expect(second.mutation(social.sync,{session:link.next,rounds:[round(10)],importing:true})).rejects.toThrow(/Sign in again/);
  expect(await t.withIdentity({...identity,email:'renamed@example.com'}).query(social.account,{})).toMatchObject({id,name:'Alice'});
});

test('a burst of guests cannot block Google sign-in, and repeated sign-ins are limited',async()=>{
  const t=await fixture(), g=t.withIdentity(identity);
  vi.stubEnv('GOOGLE_SIGN_IN','public');
  await t.run(async ctx=>{
    for(const x of await ctx.db.query('signups').collect()) await ctx.db.delete(x._id);
    for(let shard=0;shard<16;shard++) await ctx.db.insert('signups',{shard,start:Date.now(),count:600});
  });
  await expect(t.mutation(social.register,{session:'f'.repeat(64),name:'Guest',invite})).rejects.toThrow(/Too many/);
  const connect=(n:number,expected:any)=>g.mutation(social.connect,{...link,session:undefined,invite,expected,
    next:String(n).padStart(64,'0'),choice:'separate'});
  const id=await connect(0,null);
  for(let i=1;i<20;i++) await connect(i,id);
  await expect(connect(20,id)).rejects.toThrow(/wait a minute/);
});

test('Free play shares deal order across account sessions without reviving stale repeats', async () => {
  const t = await fixture(), g = t.withIdentity(identity);
  const id = await g.mutation(social.connect, link);
  const phone = 'd'.repeat(64), laptop = link.next;
  await g.mutation(social.connect, { ...link, session: undefined, expected: id, choice: 'separate', next: phone });
  const sync = (session: string, seen = '', dealt?: string[]) =>
    t.mutation(social.syncFree, { session, seen, dealt });
  expect(await sync(laptop, '7,8')).toBe('7,8');
  await sync(laptop, '', apps);
  expect(await sync(phone, '1,7,9')).toBe('7,8,1,2,3,4,5,6,9');
  await sync(phone, '', ['7','8','10','11','12','13']);
  expect(await sync(laptop, '7,8,1,2,3,4,5,6')).toBe('1,2,3,4,5,6,9,7,8,10,11,12,13');
  expect(await t.query(social.history, { session: phone })).toEqual([]);
  await expect(sync(bob.session)).rejects.toThrow(/Sign in/);
  await expect(sync(phone, '1,wrong')).rejects.toThrow(/Invalid game/);
  await expect(sync(phone, '', Array(6).fill('7'))).rejects.toThrow(/Invalid history/);
  await t.mutation(social.logout, { session: phone });
  await expect(sync(phone)).rejects.toThrow(/Session expired/);
});

test('demo hint is claimed once per account and follows a linked guest', async () => {
  const t = await fixture();
  const signed = t.withIdentity(identity);
  await signed.mutation(social.connect, link);
  const session = link.next;
  expect(await t.mutation(social.claimDemoHint,{session})).toBe(true);
  expect(await t.mutation(social.claimDemoHint,{session})).toBe(false);
  const other = await fixture();
  await other.withIdentity(identity).mutation(social.connect,{...link,demoKnown:true});
  expect(await other.mutation(social.claimDemoHint,{session})).toBe(false);
});

test('archive excludes unopened and current dates and keeps catch-up scores out of streaks', async () => {
  const t = await fixture(), session = alice.session;
  const past = '2026-12-29';
  await t.run(async ctx => {
    await ctx.db.insert('days', { day:past, apps, number:1, state:'over' });
    await ctx.db.insert('days', { day:'2026-12-28', apps, number:0 });
  });
  expect(await t.query(api.daily.archive, { before:day })).toEqual({ days:[{ day:past, number:1, apps }], next:null });
  const older = { ...round(50), day:past, archived:true };
  await t.mutation(social.sync, { session, rounds:[older,round(100)] });
  const history = await t.query(social.history,{session});
  expect(history).toEqual([round(100),older]);
  const save = restore({},history,day);
  expect(save.streak).toBe(1);
  expect(completed(save)).toContainEqual(older);
  const id = (await t.query(social.board,{session,day})).rows.find(r=>r.self)!.id;
  expect((await t.query(social.player,{session,day,id})).streak).toBe(1);
});
