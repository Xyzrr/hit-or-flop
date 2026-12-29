{
const {TIERS,STOPS,CALLED,TOP,num,height,valueAt,nearest,outcome,encode,decode}=Rules,$=i=>document.getElementById(i),B=document.body.classList,V=World.S;
const PAGE='https://www.flopcast.io/',calm=matchMedia('(prefers-reduced-motion:reduce)').matches;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)),rnd=(a,b)=>a+Math.random()*(b-a),wait=ms=>new Promise(r=>setTimeout(r,ms));
const h=(t,c,s)=>{const e=document.createElement(t);if(c)e.className=c;if(s!=null)e.textContent=s;return e};

// ---- what's remembered: today's forecasts, floors from earlier days, streak, exact hits ----
// day: the day g belongs to. got: the floors from g, so a new day can add them to base without yesterday's games. unsent: guesses not in Convex yet.
const KEY='flopcast',today=()=>Date.parse(DAY.day)/864e5;
let S={player:'',day:'',g:[],got:0,base:0,streak:0,last:0,exact:[],unsent:[]};try{const o=JSON.parse(localStorage[KEY]||'null');if(o&&Array.isArray(o.g))S={...S,...o}}catch{}
S.player||=Data.player();
const save=()=>{try{localStorage[KEY]=JSON.stringify(S)}catch{}};
// The career: better guesses take you up more floors. Each job starts on its own floor.
const JOBS=[[0,'Unpaid intern'],[5,'Paid intern'],[12,'Assistant guesser'],[25,'Junior forecaster'],[45,'Forecaster'],[80,'Senior forecaster'],[140,'Head of hunches'],[240,'Director of guesses'],[400,'The oracle'],[700,'The boss']];
const TOPF=700,jobAt=e=>JOBS.findLastIndex(r=>e>=r[0]),a_=t=>/^the /i.test(t)?t.toLowerCase():(/^[aeiou]/i.test(t)?'an ':'a ')+t.toLowerCase(),fl=n=>`${num(n)} floor${n===1?'':'s'}`,at=n=>n?`Floor ${num(n)}`:'Basement';World.S.jobs=JOBS;

// ---- today's six games: { day, number, games }, and what's shown about each after its launch ----
let DAY=null,GAMES=[],FACTS={},sending=false;
async function send(){if(sending||!S.unsent.length)return;sending=true;const n=S.unsent.length,left=await Data.send(S.player,S.unsent.slice(0,n));S.unsent=[...left,...S.unsent.slice(n)];sending=false;save();if(!left.length&&S.unsent.length)send()}

// ---- the round being played ----
let run=null,rival=null,game=null,sheet=null,guess=null,out=null,mode='home',token=0,startedAt=0,W=0,HH=0,ph=false;
const isDone=()=>S.g.length>=6,result=g=>g.map((v,i)=>outcome(v,GAMES[i].count)),climbed=o=>o.reduce((a,b)=>a+b.up,0),called=o=>o.filter(x=>x.tier>=CALLED).length;
// The floor you're on. Until the lift has taken you up it leaves the last launch out, so nothing on screen gives the ending away.
const floorNow=(less=0)=>Math.min(TOPF,S.base+climbed(result(less?S.g.slice(0,-less):S.g)));
const setMode=m=>{mode=m;B.remove('home','reading','launching','landed','reporting','riding','peek','away','stamped');B.add({read:'reading',launch:'launching',result:'landed',report:'reporting',home:'home',ride:'riding'}[m]);B.toggle('night',m==='launch'||m==='result'||m==='ride')};

// ---- layout: one camera for each screen. The scale runs from C.lx for C.lw pixels, on the desk and on launch night alike ----
function camera(){const M=510,up=(s,n=4)=>Math.max(0,V.car-n)*World.FL*s; // up: how far the building has slid down, to keep your floor in view
  // The lift ride: close up on your floor, and it follows the lift.
  if(mode==='ride'){const t=ph?$('home').offsetHeight:0,z=V.zoom||1,s=(ph?(W-24)/250:clamp(Math.min(W*.46/250,HH/330),1.5,3.2))*z,mid=ph?62+(HH-t-62)*.6:HH*.6;return{g:mid+World.FL*s*(V.car-1)+World.FL*s*.3,lx:W+400,lw:900,ps:28,bx:ph?(W-250*s)/2:W-250*(s+s/z)/2-Math.max(24,W*.04),bs:s,n:1,up:0,vx:W*2,vw:400,vh:200}}
  if(mode==='home'){if(ph){const t=$('home').offsetHeight,s=clamp((HH-t-34-66)/(M+56),.35,1.1),g=HH-t-34-50*s+up(s);return{g,lx:W+60,lw:300,ps:18,bx:(W-250*s)/2,bs:s,n:0,up:0,vx:W*2,vw:400,vh:200}}
    const g=HH-Math.min(96,HH*.13),s=clamp((g-76)/M,.5,1.45);return{g:g+up(s),lx:W*.72+130*s+26,lw:900,ps:28,bx:Math.min(W-250*s-30,W*.72-125*s),bs:s,n:0,up:0,vx:W*2,vw:400,vh:200}}
  if(mode==='read'){if(ph)return{g:HH-146-SAFE,lx:28,lw:W-56,ps:13,vx:W/2,vw:W-90,vh:112,bx:-400,bs:.4,n:0,up:0};const g=HH<700?262:322;return{g,lx:W-330,lw:292,ps:15,vx:W-184,vw:296,vh:g-122,bx:-700,bs:.9,n:0,up:0}}
  if(mode==='report'){const g=HH-70,s=clamp((g-76)/M,.4,1.2);return{g:g+up(s),lx:W+400,lw:600,ps:20,bx:W>=1040?Math.max(24,(W-1130)/2):-600,bs:s,n:0,up:0,vx:W*2,vw:400,vh:200}}
  if(ph){const g=mode==='launch'?HH*.74:Math.max(250,HH-$('panel').offsetHeight-44);return{g,lx:20,lw:W-46,ps:21,vx:(shaft()+66+W-46)/2,vw:W-112-shaft(),vh:mode==='launch'?(g-250)/1.28:g-128,bx:-600,bs:.5,n:1,up:0}}
  const g=HH*.82,L=shaft()+Math.min((W-shaft())*.4,560);return{g,lx:0,lw:W,ps:clamp(HH*.042,24,42),vx:(L+W-clamp(HH*.042,24,42)*2.9)/2,vw:W-L-clamp(HH*.042,24,42)*2.9-16,vh:Math.min(g-150,(W-L)*.62),bx:-900,bs:1,n:1,up:0}}
let SAFE=0;
// How wide the lift shaft at the left edge is. On phones it's only there on launch night, so it never squeezes the forecast.
const shaft=()=>ph?(mode==='launch'||mode==='result'?50:0):['read','launch','result'].includes(mode)?(W>=1200?104:54):0;
function layout(ms=0){W=innerWidth;HH=innerHeight;ph=W<700;World.size();const m=$('memo');if(ph!==(m.parentNode===$('folder')))ph?$('folder').prepend(m):document.body.insertBefore(m,$('panel'));boxes();World.go(camera(),calm?0:ms);actors()}
function boxes(){const sw=shaft();V.strip=sw?{x:ph?6:10,w:sw-(ph?8:12),top:ph?62:66,bot:ph?camera().g-46:HH-16}:null;V.x0=ph?0:Math.max(0,sw-8);const p=$('panel').style,ho=$('home').style,f=$('file').style,r=$('report').style,c=$('commit').style,l=$('lane').style,g=camera();
  if(ph){ho.left=ho.right='18px';ho.top='';ho.bottom='18px';ho.width='';ho.translate='';f.left=f.right='8px';f.width='';f.top='62px';f.bottom=HH-g.g+158+'px';r.left=r.right=r.bottom='0';r.width='';r.top='56px'}
  else{const hx=Math.max(28,W*.075);ho.left=hx+'px';ho.right=ho.bottom='';ho.top='50%';ho.translate='0 -50%';ho.width=Math.min(620,camera().bx-hx-14)+'px';f.left=20+shaft()+'px';f.right='';f.width=W-384-shaft()+'px';f.top='66px';f.bottom='16px';const rx=W>=1040?g.bx+250*g.bs+44:Math.max(20,(W-720)/2);r.left=rx+'px';r.right='auto';r.width=Math.min(720,W-rx-24)+'px';r.top='64px';r.bottom='20px'}
  if(mode==='read'){const top=ph?148:g.vh+44;l.left=g.lx-16+'px';l.width=g.lw+32+'px';l.top=g.g-top+'px';l.height=top+62+'px';c.left=(ph?12:W-344)+'px';c.width=(ph?W-24:320)+'px';c.top=g.g+(ph?74:78)+'px';const m=$('memo').style;if(ph)m.left=m.width=m.top='';else{m.left=W-344+'px';m.width='320px';m.top=g.g+154+'px'}}
  if(mode==='launch'||mode==='result'){if(ph){p.left=p.right='0';p.width='';p.translate='';if(mode==='launch'){p.top='74px';p.bottom=''}else{p.top='';p.bottom='0'}}
    else{p.left=26+shaft()+'px';p.width=Math.min((W-shaft())*.4,560)-50+'px';p.right=p.bottom='';p.top=mode==='launch'?HH*.2+'px':'50%';p.translate=mode==='launch'?'':'0 -52%'}}}
// The boss and the number over the door sit on top of the canvas, so they follow the venue.
function actors(){const C=World.C,on=['read','launch','result'].includes(mode),b=World.venue();$('actor').hidden=$('sign').hidden=!on;if(!on)return;
  const big=mode!=='read',set=V.cap!=null,bh=C.ps*(big?4.3:3.6),x=set?clamp(b.x+b.w-bh*(big?.3:.45),2,W-bh-2):C.vx-bh/2,y=big&&V.cap!=null?C.g+C.ps*.5:C.g+2;$('actor').style.cssText=`width:${bh}px;height:${bh}px;transform:translate(${x}px,${y-bh*.965}px)`;
  const s=$('sign'),sw=s.offsetWidth,sh=s.offsetHeight;s.style.transform=`translate(${clamp((set?b.x+b.w/2:C.vx)-sw/2,4,W-sw-4)}px,${set?b.top-sh-3-C.up:C.g-bh-sh-4}px)`;
  $('knob').style.left=16+(guess==null?.46:height(guess))*C.lw+'px'}
World.onpaint=actors;

// ---- the bar: your job, the way to the next one, and today's six ----
// The floor to show while a launch is running or landing: where you were before it.
const before=()=>floorNow(1);
function bar(e=mode==='launch'||mode==='result'?before():floorNow()){$('title').textContent=JOBS[jobAt(e)][1];if(mode!=='ride')V.you=V.car=e}
const icon=()=>{$('mute').ariaLabel=Snd.muted?'Turn sound on':'Mute';$('mute').innerHTML=`<svg viewBox="0 0 24 24" fill="none" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path fill="currentColor" d="M3 9.5v5h4l5 4v-13l-5 4z"/>${Snd.muted?'<path d="m16 9 5 6m0-6-5 6"/>':'<path d="M16 9q2 3 0 6m3-9q4 6 0 12"/>'}</svg>`};
$('mute').onclick=e=>{e.stopPropagation();Snd.wake();Snd.mute();icon()};
const reset=()=>{Object.assign(V,{walk:null,cap:null,count:0,party:false,moving:false,flame:false,wave:false,weed:null,riding:false,burst:false,balloon:false,shake:0});World.C.up=0;World.clear();World.pose();World.look(0);$('report').hidden=true;$('panel').style.visibility='';$('jack').className='';$('actor').className=''};

// ---- home ----
const untilMidnight=()=>{const n=new Date(),m=new Date(n.getFullYear(),n.getMonth(),n.getDate()+1),t=Math.max(1,Math.round((m-n)/6e4));return t>=60?`${Math.floor(t/60)}h ${t%60}m`:`${t}m`};
function home(){token++;setMode('home');run=null;guess=null;out=null;reset();
  const o=result(S.g),e=floorNow(),j=jobAt(e),d=rival&&result(rival.guesses),nm=rival?.name||'A friend',fresh=!S.g.length&&!S.base;V.star=S.exact.length>0;$('home').classList.toggle('dare',!!d);
  $('hTitle').textContent=d?`${nm} climbed ${fl(climbed(d))}.`:'Flopcast';
  $('hText').textContent=d?'Guess how many Steam reviews the same six games got.':isDone()?`+${fl(climbed(o))} today`:fresh?'You’re the new intern at a game publisher. Guess how many Steam reviews each launch will get.':'';
  $('start').textContent=d&&isDone()?'See who won':d?'Take the dare':isDone()?'See your day':S.g.length?'Keep going':'Start';
  $('hNote').textContent=isDone()&&!d?`Next shift in ${untilMidnight()}`:'';V.wave=true;V.desk=false;bar();layout();World.live(!calm)}
$('start').onclick=()=>{if(!DAY)return boot();if(mode==='ride'){token++;return ride.next?.()}Snd.wake();Snd.start();if(isDone()){run={g:S.g,i:6};return report()}run={g:[...S.g],i:S.g.length};load()};

// ---- the desk: read the file, make the forecast ----
// The art for the venue's screen: Steam's header, or a screenshot with the game's name if the header fails or gives the answer away.
const art=g=>{const m=new Image(),shot=g.cover??g.shots?.[0]?.[1],show=()=>{m.onerror=null;m.title=g.name;if(shot)m.src=shot};m.onload=World.paint;m.onerror=show;if(g.cover||!g.art)show();else m.src=g.art;return m};
function load(i=run.i){token++;game=GAMES[i];guess=null;out=null;reset();setMode('read');V.desk=true;World.live(false);sheet=SteamPage.mount($('page'),game);$('folder').scrollTop=0;$('memoText').textContent=game.memo;$('memo').hidden=!game.memo;V.lit=0;V.art=art(game);$('tab').textContent=`${i+1} of 6`;
  $('commit').className='';$('sign').className='ask';$('signNum').textContent='?';$('go').disabled=true;$('lane').className='idle';$('range').min=0;$('range').max=STOPS.length-1;$('range').value=STOPS.indexOf(300);$('range').setAttribute('aria-valuetext','Not set');bar();layout();
  if(!calm){$('file').animate([{transform:'translateY(60px)',opacity:0},{transform:'none',opacity:1}],{duration:380,easing:'cubic-bezier(.2,.9,.3,1)'});Snd.paper()}
  const nx=GAMES[i+1];if(nx)for(const s of[nx.cover??nx.art,nx.video?nx.poster:nx.shots[0]?.[1]])if(s)new Image().src=s}
function aim(v,quiet){if(mode!=='read')return;v=clamp(Math.round(v),0,TOP);if(v===guess)return;guess=v;V.cap=v;$('sign').className='set';$('signNum').textContent=num(v);$('go').disabled=false;$('lane').className='';$('commit').className='set';
  $('range').value=STOPS.indexOf(nearest(height(v)));$('range').setAttribute('aria-valuetext',num(v)+' reviews');World.paint();if(!quiet){Snd.wake();Snd.tick(height(v))}}
const nudge=d=>aim((guess??300)+d);
for(const[id,d]of[['less',-1],['more',1]]){let t=0,n=0;const stop=()=>clearTimeout(t),rep=()=>{nudge(d*(n++>25?Math.max(1,Math.round(guess*.01)):1));t=setTimeout(rep,n===1?380:55)};$(id).onpointerdown=e=>{n=0;rep();e.preventDefault()};for(const ev of['pointerup','pointerleave','pointercancel'])$(id).addEventListener(ev,stop);$(id).onclick=e=>{if(e.detail===0)nudge(d)}}
{let drag=null,tap=false;const g=$('grab'),C=World.C;for(const[v,l]of[[10,'10'],[100,'100'],[1000,'1k'],[10000,'10k'],[100000,'100k']]){const e=h('span','',l);e.style.left=height(v)*100+'%';$('ticks').append(e)}
const hit=(e,id)=>{const b=$(id).getBoundingClientRect();return e.clientX>b.left-6&&e.clientX<b.right+6&&e.clientY>b.top-6&&e.clientY<b.bottom+6},to=e=>aim(nearest(clamp((e.clientX-drag.off-C.lx)/C.lw,0,1)));
g.onpointerdown=e=>{if(mode!=='read')return;g.setPointerCapture(e.pointerId);const x=C.lx+(guess==null?.46:height(guess))*C.lw,track=e.clientY>C.g+12&&!hit(e,'knob');drag={off:track?0:e.clientX-x,x:e.clientX,moved:track,sign:hit(e,'sign')};if(track)to(e);$('range').focus({preventScroll:true});e.preventDefault()};
g.onpointermove=e=>{if(!drag)return;if(!drag.moved&&Math.abs(e.clientX-drag.x)>4)drag.moved=true;if(drag.moved)to(e)};
g.onpointerup=()=>{tap=!!(drag&&drag.sign&&!drag.moved&&guess!=null);if(drag&&!drag.moved&&guess==null)aim(300);drag=null};g.onclick=()=>{if(tap)exact();tap=false};g.onpointercancel=()=>drag=null}
$('range').oninput=e=>aim(STOPS[+e.target.value]);
function exact(){$('exactIn').value=guess??'';$('exact').showModal();$('exactIn').select()}
$('exactIn').oninput=e=>e.target.value=e.target.value.replace(/\D/g,'');
$('exact').onclose=()=>{const v=$('exactIn').value;if(v!=='')aim(+v)};
$('exact').onclick=e=>{if(e.target===$('exact'))$('exact').close()};
$('go').onclick=e=>{e.stopPropagation();commit()};

// ---- launch night ----
async function commit(){if(mode!=='read'||guess==null||B.contains('stamped'))return;Snd.wake();const my=++token;out=outcome(guess,game.count);startedAt=performance.now();
  sheet.stop();run.g.push(guess);S.g=[...run.g];S.got=climbed(result(S.g));S.unsent.push({app:game.id,reviews:guess});if(isDone()){const t=today();S.streak=S.last===t-1?S.streak+1:1;S.last=t}if(out.jackpot)S.exact.push({n:out.count,day:today()});save();send();
  document.activeElement?.blur();$('ink').firstChild.textContent=num(guess);$('commit').className='';$('sr').textContent='Launch night.';
  if(calm){land();return}
  B.add('stamped');Snd.stamp();$('file').classList.add('jolt');await wait(680);$('file').classList.remove('jolt');if(my!==token)return;
  setMode('launch');V.desk=false;B.add('stamped');void $('file').offsetWidth;B.add('away');World.pose('meh');World.look(1);V.count=0;when('');mood(null);setCount(0);bar();boxes();World.live(true);World.go(camera(),1000);await wait(1150);if(my!==token)return;
  Snd.doors();await wait(560);if(my!==token)return;climb(my)}
const setCount=v=>{V.count=v;const t=num(v);$('count').textContent=t;$('big').style.setProperty('--len',Math.max(3,t.length));$('unit').textContent=v===1?'review':'reviews'},mood=p=>{V.pct=p==null?1:p/100;const e=$('mood');e.hidden=p==null;if(p!=null)e.lastChild.textContent=p+'%'},when=t=>{const e=$('when');e.textContent=t;e.className='';void e.offsetWidth;e.className='pop'+(t.length>12?' long':'')};
// Real reviews per week or month, from Steam. They can be a few off our count, so they're scaled to end on the exact number.
const MON=['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
const past=id=>{const H=FACTS[id]?.history;if(!H||!H.up?.length)return null;const n=H.up.map((x,i)=>x+(H.down[i]||0)),sum=n.reduce((a,b)=>a+b,0);return sum?{...H,n,sum}:null};
// Launch night plays in two beats: the first week, then everything since. Steam's history starts when the game could first be played:
// on release day or a day or two after, or earlier when it began in early access.
function beats(g,count){const H=past(g.id),one=[{label:'',pct:null,from:0,to:count}],out=Date.parse(g.out+' UTC');if(!H||isNaN(out))return one;
  const pct=FACTS[g.id].pct,d=Math.round((Date.parse(H.from)-out)/864e5),month=H.by==='month',f=new Date(H.from),o=new Date(out),same=f.getUTCFullYear()===o.getUTCFullYear()&&f.getUTCMonth()===o.getUTCMonth(),early=month?!same&&d<0:d<-1;
  if(!early&&(month?!same:d>2&&d<7))return one; // the first period isn't the first week, so don't call it that
  const none=!month&&d>=7,n=none?0:H.n[0],to=Math.round(n/H.sum*count),label=month&&!early&&o.getUTCDate()>3?`${MON[f.getUTCMonth()]} ${f.getUTCFullYear()}`:`First ${H.by}${early?' of early access':''}`;
  return[{label,pct:pct!=null&&n>=10?Math.round(H.n.length>1?H.up[0]/n*100:pct):null,from:0,to},{label:'Now',pct,from:to,to:count}]}
function climb(my){const steps=beats(game,out.count),mark=height(guess);let i=-1,p=0,s=0,h0=0,h1=0,dur=0,wait=0,last=performance.now(),beat=0,step=0,near=false,over=false,ended=0,lull=0;Snd.motorOn();
  // The path is empty before each beat, for as long either way, so the pause gives nothing away. How thick the crowd is when it comes into view does.
  const travel=ph?.8:1.05;
  const begin=()=>{const x=steps[++i],any=x.to>x.from;p=0;h0=height(x.from);h1=height(x.to);dur=any?.6+(h1-h0)*2.5:.3;wait=travel+.25;V.walk=any?{from:x.from,n:x.to-x.from,dur,travel}:null;V.step=-wait/dur;when(x.label);if(i)Snd.bell();else mood(null);if(any)Snd.walk(x.to-x.from)};begin();setTimeout(()=>{if(my===token)V.lit=1},420);
  const frame=t=>{if(my!==token){Snd.motorOff();return}const dt=Math.min(.034,(t-last)/1000);last=t;let v=0;
    if(ended){V.moving=false;if((ended-=dt)<=0){Snd.motorOff();return out.jackpot?jackpot(my):land()}}
    else if(wait>0){V.moving=false;if((wait-=dt)<=0&&steps[i].to>steps[i].from)Snd.surge();V.step=-Math.max(0,wait)/dur}
    else if(lull>0){V.moving=false;if((lull-=dt)<=0)begin()}
    else{let q=dt/Math.max(.02,dur);const d=mark-s,rise=h1-h0;if(rise>0&&d>-.004&&d<.022)q=Math.min(q,.07*dt/rise);if(rise>0&&p>.85&&rise>.05)q*=.45;p=Math.min(1,p+q);V.step=p;const s1=h0+rise*p;v=(s1-s)/dt;s=s1;V.moving=rise>0;if(p>=.5||h1===h0)mood(steps[i].pct);if(p>=1){if(i===steps.length-1){ended=.9;Snd.hush()}else{lull=1.15;Snd.hush();Snd.cricket()}}}
    const x=steps[i],val=ended?out.count:s>=h1-1e-9&&p>=1?x.to:Math.max(V.count,Math.min(x.to,Math.floor(valueAt(s)+1e-6)));if(val!==V.count)setCount(val);if(s*26>step+1){step=Math.floor(s*26);Snd.floor(s)}Snd.motor(Math.min(1,v/.36));
    const d=mark-s,ov=val-guess;
    if(!V.burst&&ov>6&&outcome(guess,val).tier<4)burst();
    else if(!over&&ov>0){over=true;World.pose('shock');Snd.whoosh()}
    else if(!over&&d<.07&&!near){near=true;World.pose('worry','panic')}else if(!over&&d<.25&&!near&&$('boss').className!=='worry')World.pose('worry');
    if(Math.abs(d)<.1&&!V.burst&&t-beat>(Math.abs(d)<.04?430:620)){beat=t;Snd.heart(.55)}
    requestAnimationFrame(frame)};requestAnimationFrame(frame)}
function burst(){V.burst=true;V.shake=16;Snd.burst();World.pose('shock');const b=World.venue();World.smoke(b.x+b.w,World.C.g-b.h*.35,26);World.smoke(b.x,World.C.g-b.h*.35,14);$('actor').classList.add('spun')}
// The result, on the same scale as the slider: where everyone's guesses fell, the real count, your handle where you left it, and the gap between.
const BARS=[0,15,30,60,120,250,500,1000,2000,4000,8000,15000,30000,60000,120000,250000];
function gap(o,rv){const e=$('how'),pc=v=>height(v)*100,a=pc(o.guess),b=pc(o.count),G=FACTS[game.id]?.guesses,bars=G?.bars||[],top=Math.max(4,...bars),all=bars.reduce((x,y)=>x+y,0),add=(tag,c,css,t)=>{const x=h(tag,c,t);Object.assign(x.style,css);e.append(x);return x};e.innerHTML='';
  bars.forEach((n,i)=>{if(n)add('s','',{left:pc(BARS[i])+'%',width:`calc(${pc(BARS[i+1])-pc(BARS[i])}% - 2px)`,height:n/top*40+'px'})});if(all)add('small','',{},`${num(all)} guess${all===1?'':'es'}`);
  add('u','',{left:Math.min(a,b)+'%',width:Math.abs(a-b)+'%'});add('i','real',{left:b+'%'});
  const mark=(c,p,t)=>{const m=add('i',c,{left:p+'%'}),l=h('span','',t);l.style.translate=`-${clamp(p,0,100)}% 0`;m.append(l)};if(rv)mark('pal',pc(rv.guess),`${(rival.name||'Friend').slice(0,10)} ${num(rv.guess)}`);mark('mine',a,`You ${num(o.guess)}`);e.ariaLabel=`You said ${num(o.guess)}. ${o.how}`}
// The numbers behind the launch. Sales use the site's rule of thumb: 30 to 50 copies for each review, sold at 60% of full price on average, before Steam's cut.
function stats(g,n){const F=FACTS[g.id]||{},H=past(g.id),e=$('stats'),price=parseFloat(String(g.price).replace(/[^0-9.]/g,''))||0,short=v=>v>=1e6?+(v/1e6).toPrecision(2)+'M':v>=1e3?+(v/1e3).toPrecision(2)+'k':num(+v.toPrecision(2)),range=(a,b,u='')=>`~${u}${short(a)}–${u}${short(b)}`,L=n?[[range(n*30,n*50),'copies sold']]:[];
  if(price&&n)L.push([range(n*18*price,n*30*price,'$'),'revenue']);const wk=F.week??(H?.by==='week'&&g.out&&H.from===new Date(Date.parse(g.out+' UTC')||0).toISOString().slice(0,10)?Math.round(H.n[0]/H.sum*100):null);if(wk!=null)L.push([wk+'%','in week one']);if(F.play!=null)L.push([F.play<1?Math.round(F.play*60)+' min':F.play+' hrs','typical playtime']);if(F.now!=null)L.push([num(F.now),'playing now']);
  e.innerHTML='';for(const[v,l]of L){const d=h('div');d.append(h('b','',v),h('span','',l));e.append(d)}
  const c=$('past');c.innerHTML='';if(!H)return;const m=Math.max(...H.n),day=k=>{const d=new Date(H.from),w=H.by==='week';w?d.setUTCDate(d.getUTCDate()+k*7):d.setUTCMonth(d.getUTCMonth()+k);return`${MON[d.getUTCMonth()]} ${w?d.getUTCDate()+', ':''}${d.getUTCFullYear()}`};const bars=h('div','bars');H.n.forEach((x,i)=>{const b=h('i');b.style.height=x?Math.max(2,x/m*38)+'px':'0';b.style.setProperty('--up',x?H.up[i]/x*100+'%':'0%');bars.append(b)});const k=h('div','ends');k.append(h('span','',day(0)),h('span','',`reviews per ${H.by}`),h('span','',day(H.n.length-1)));c.append(bars,k);bars.ariaHidden='true'}
const POSE=[o=>o.low?['shock']:['sulk'],o=>o.low?['shock']:['sulk'],()=>['meh'],()=>['glad'],()=>['joy'],()=>['joy']];
function land(){const my=++token,o=out,first=mode!=='result',i=run.i;Snd.motorOff();setMode('result');$('jack').className='';V.flame=false;V.moving=false;World.C.up=0;sheet.reveal();
  setCount(o.count);V.cap=o.guess;if(o.low&&o.tier<4)V.burst=true;$('signNum').textContent=num(o.guess);V.balloon=!o.low&&o.tier<3;V.walk=null;$('tier').textContent=o.jackpot?'Called it exactly':o.name;$('pay').textContent=`+${o.up}`;
  const rv=rival?outcome(rival.guesses[i],o.count):null;gap(o,rv);mood(FACTS[game.id]?.pct??null);stats(game,o.count);
  $('next').textContent=run.g.length>=6?'See your day':'Next game';$('steam').href=SteamPage.url(game);
  V.party=o.tier>=4;V.lit=1;World.pose(...POSE[o.tier](o));World.look(o.low?-1:0);
  bar();boxes();World.go(camera(),ph&&!calm&&first?450:0);World.live(!calm);
  $('sr').textContent=`${num(o.count)} reviews. You forecast ${num(o.guess)}. ${o.how} ${o.name}, ${o.up?'up '+fl(o.up):'no floors up'}.`;$('next').focus({preventScroll:true});
  if(!first)return;rise(before(),o.up,my);if(calm)return;if(!o.jackpot)Snd.land[o.tier]();if(o.tier<2&&!o.low){const go=t0=>{const t=performance.now()-t0;if(my!==token||t>5200){V.weed=null;return}V.weed=W+30-(W+80)*t/5200;requestAnimationFrame(()=>go(t0))};go(performance.now()+700)}
  setTimeout(()=>{if(my!==token)return;const b=$('boss').getBoundingClientRect(),n=[1,3,8,18,44,130][o.tier];if(o.tier===5){World.works(W/2,80);World.money(n,W/2,-20,W)}else if(o.tier>2)World.money(n,b.left+b.width/2,Math.max(20,b.top-190),300)},o.jackpot?100:350)}
// The exact review count, on a game with 100 or more. The whole party takes off.
async function jackpot(my){World.pose('shock');V.party=true;await wait(500);if(my!==token)return;Snd.heart(.9);await wait(700);if(my!==token)return;
  setCount(out.count);V.flame=true;Snd.land[5]();Snd.whoosh();const C=World.C,gx=C.vx,b0=C.vx;for(let i=0;i<9;i++)setTimeout(()=>my===token&&World.smoke(gx,C.g,16),i*130);
  const anim=(ms,f)=>new Promise(res=>{const t0=performance.now(),go=()=>{if(my!==token)return res();const k=Math.min(1,(performance.now()-t0)/ms);f(k);k<1?requestAnimationFrame(go):res()};go()});
  await anim(1250,k=>{C.vx=b0+(Math.random()-.5)*7;C.up=2});if(my!==token)return;C.vx=b0;World.pose('joy');await anim(1500,k=>C.up=2+HH*1.5*k**3);if(my!==token)return;
  $('panel').style.visibility='hidden';$('jack').firstChild.textContent=num(out.count);$('jack').className='on';World.works(W/2,HH*.16);await wait(3000);$('panel').style.visibility='';if(my!==token)return;
  $('jack').className='';await anim(1000,k=>C.up=HH*1.5*(1-k)**2);if(my!==token)return;C.up=0;Snd.stamp();World.smoke(gx,C.g,30);land()}
const skip=()=>{if(mode==='launch'&&performance.now()-startedAt>900){$('panel').style.visibility='';land()}};
addEventListener('pointerdown',e=>{if(!e.target.closest?.('#mute'))skip()});
const onward=()=>{run.i++;load()};
$('next').onclick=()=>{if(mode!=='result')return;Snd.wake();run.g.length>=6?ride(S.base,floorNow(),report):onward()};

// ---- the lift goes up beside the result, further the closer you were. Nothing waits for it ----
async function rise(a,d,my){const b=Math.min(TOPF,a+d),ja=jobAt(a),jb=jobAt(b),end=()=>{V.riding=false;V.you=V.car=b;bar(b);if(jb>ja){$('job').className='pop';if(!calm){const q=$('job').getBoundingClientRect();World.money(26,q.left+q.width/2,q.bottom+30,q.width)}$('sr').textContent+=` Promoted to ${JOBS[jb][1].toLowerCase()}.`}};
  $('job').className='';if(calm)return end();$('pay').textContent='+0';await wait(450);if(my!==token)return;V.riding=true;
  if(!d){V.jolt=9;Snd.floor(.05);await wait(700);if(my===token)V.riding=false;return}
  const ms=500+d*85,t0=performance.now();let last=a;await new Promise(res=>{const go=()=>{if(my!==token)return res();const k=Math.min(1,(performance.now()-t0)/ms),e=1-(1-k)**2.2,f=Math.floor(a+(b-a)*e+1e-6);V.car=a+(b-a)*e;if(f!==last){Snd.floor(.2+.7*(f-a)/d);last=f;$('pay').textContent='+'+(f-a);bar(f);V.car=a+(b-a)*e}k<1?requestAnimationFrame(go):res()};go()});if(my!==token)return;
  $('pay').textContent='+'+d;end();if(jb>ja)Snd.promo();else Snd.ding()}

// ---- the end of the shift: one big ride through the whole day's climb ----
async function ride(a,b,next){const my=++token,d=b-a;reset();setMode('ride');$('home').classList.remove('dare');ride.next=next;$('start').textContent='See your day';$('hText').textContent=$('hNote').textContent='';
  const done=()=>{const j=jobAt(b);V.riding=false;V.you=V.car=b;V.zoom=1;V.wave=d>0;Object.assign(World.C,camera());bar(b);$('hTitle').textContent='+'+fl(d);$('sr').textContent=`Up ${fl(d)} today, to ${at(b).toLowerCase()}. ${JOBS[j][1]}.`};
  $('hTitle').textContent='+0 floors';V.you=V.car=a;V.zoom=1;layout();World.live(!calm);bar(a);$('start').focus({preventScroll:true});if(calm)return done();
  await wait(350);if(my!==token)return;V.riding=true;Snd.lift();
  if(!d){await wait(700);if(my!==token)return;V.shake=9;Snd.floor(.05);await wait(500)}
  else{const ms=1300+Math.min(60,d)*42,t0=performance.now();let last=a;await new Promise(res=>{const go=()=>{if(my!==token)return res();const k=Math.min(1,(performance.now()-t0)/ms),e=k<.5?2*k*k:1-(-2*k+2)**2/2,f=Math.floor(a+d*e+1e-6);V.car=a+d*e;V.you=f;V.zoom=1-Math.min(.45,d*.04)*Math.sin(Math.PI*k);Object.assign(World.C,camera());
    if(f!==last){Snd.floor(.2+.7*(f-a)/d);if(jobAt(f)>jobAt(last))Snd.ding();last=f;$('hTitle').textContent='+'+fl(f-a);bar(f)}k<1?requestAnimationFrame(go):res()};go()})}
  if(my!==token)return;done();Snd.promo();if(d)World.works(World.C.bx+125*World.C.bs,HH*.25);await wait(2600);if(my===token)next()}

addEventListener('keydown',e=>{if($('exact').open||e.metaKey||e.ctrlKey||e.altKey)return;const k=e.key;
  if(mode==='launch'){if([' ','Enter','Escape'].includes(k)&&!e.repeat){e.preventDefault();skip()}return}
  if(mode!=='read')return;const inPage=$('folder').contains(e.target)&&e.target!==$('folder'),R=$('range'),free=e.target===R||e.target===document.body;
  if(k==='Enter'&&free&&!e.repeat){e.preventDefault();commit()}
  else if(['ArrowRight','ArrowLeft','ArrowUp','ArrowDown'].includes(k)&&(e.target===R||(e.target===document.body&&/t$/.test(k)))){e.preventDefault();aim(guess==null?300:STOPS[clamp(STOPS.indexOf(nearest(height(guess)))+(k==='ArrowUp'||k==='ArrowRight'?1:-1),0,STOPS.length-1)])}
  else if(/^\d$/.test(k)&&!inPage&&guess!=null){e.preventDefault();exact();$('exactIn').value=k}});

// ---- the end of the shift ----
function report(){const my=++token;reset();setMode('report');guess=null;
  const g=run.g,o=result(g),sum=climbed(o),n=called(o),R0=$('report'),them=rival&&result(rival.guesses),nm=rival?.name||'Your friend';R0.innerHTML='';R0.hidden=false;R0.scrollTop=0;
  if(them){const t=climbed(them),win=sum>t,tie=sum===t;R0.append(h('h1','',tie?'A dead heat.':win?'You win.':`${nm} wins.`));const d=h('div','duel');for(const[who,v,w]of[['You',sum,win],['and',null],[nm,t,!win&&!tie]]){if(v==null){d.append(h('span','','to'));continue}const c=h('div',w?'win':'');c.append(h('b','',v),h('span','',who));d.append(c)}R0.append(d)}
  else R0.append(h('h1','',`+${fl(sum)}`));
  GAMES.forEach((G,i)=>{const r=h('div','row'),im=new Image(),t=h('div'),x=o[i];im.src=G.art;im.alt='';const q=h('small','nums');q.append(h('b','',num(x.count)),h('i','',num(x.guess)));q.ariaLabel=`${num(x.count)} reviews. You said ${num(x.guess)}.`;t.append(h('b','',G.name),q);if(x.jackpot)t.append(h('small','star','★ Exact'));const e=h('em','','+'+x.up);if(them)e.append(h('span','their',`${nm.slice(0,12)} +${them[i].up}`));r.append(im,t,e);R0.append(r)});
  // the dare
  const box=h('div','dareBox'),jack=o.some(x=>x.jackpot);const open=h('button','go',them?'Challenge back':'Challenge a friend');box.append(open);R0.append(box);
  open.onclick=()=>{open.remove();const l=h('label','','Your name'),inp=h('input'),pre=h('p','note'),copy=h('button','go','Copy the dare');inp.id='dareName';inp.maxLength=14;inp.placeholder='Optional';inp.autocomplete='given-name';l.append(inp);
    const nmv=()=>inp.value.normalize('NFD').replace(/[^A-Za-z0-9]/g,'').slice(0,14),code=()=>encode(DAY.number,g,nmv()),text=()=>`Flopcast: +${fl(sum)}. Beat that.\n${o.map(x=>TIERS[x.tier][3]).join('')}${jack?'\n★ Exact hit':''}\n${PAGE}#${code()}`,draw=()=>pre.textContent=text();inp.oninput=draw;draw();
    copy.onclick=async()=>{try{await navigator.clipboard.writeText(text());copy.textContent='Copied. Now go and gloat.'}catch{const r=document.createRange();r.selectNodeContents(pre);getSelection().removeAllRanges();getSelection().addRange(r);copy.textContent='Selected. Press copy.'}};
    box.append(l,pre,copy);inp.focus()};
  if(S.exact.length)R0.append(h('p','star',`★ ${S.exact.length} exact hit${S.exact.length>1?'s':''}`));
  const f=h('div','foot');f.append(h('b','',`Next shift in ${untilMidnight()}`),h('p','','Not affiliated with Valve or Steam.'));R0.append(f);
  bar();V.wave=true;layout();World.live(!calm&&W>=1040);$('sr').textContent=`You went up ${fl(sum)}. You called ${n} of 6 launches.`}
// A dare is for one day's six games, so on any other day the link just opens the game.
const fromHash=()=>{const d=decode(location.hash);if(d)rival=d.day===DAY.number?d:null;return!!d};

// ---- starting up, and starting a new day ----
async function boot(){setMode('home');reset();const b=$('start');$('hTitle').textContent='Flopcast';$('hText').textContent=$('hNote').textContent='';b.hidden=true;V.you=V.car=Math.min(TOPF,S.base+S.got);$('title').textContent=JOBS[jobAt(V.car)][1];layout();
  try{const d=await Data.load(S.player);GAMES=d.games;FACTS=Object.fromEntries(GAMES.map(g=>[g.id,g.facts]));DAY=d}catch(e){console.error(e);b.textContent='Try again';b.hidden=false;$('hText').textContent='Couldn’t load today’s games.';layout();return}
  if(S.day!==DAY.day){S.base=Math.min(TOPF,S.base+S.got);S.g=[];S.got=0;S.day=DAY.day;save()}
  b.hidden=false;fromHash();home();send()}
// A page left open past midnight moves on to the new day, but never in the middle of a shift.
const newDay=()=>{if(DAY&&(mode==='home'||mode==='report')&&Data.today()!==DAY.day)location.reload()};
addEventListener('visibilitychange',()=>{if(!document.hidden)newDay()});setInterval(newDay,3e4);
icon();boot();addEventListener('hashchange',()=>{if(DAY&&fromHash())home()});let rz;addEventListener('resize',()=>{if($('exact').open)return;clearTimeout(rz);rz=setTimeout(layout,60)});document.fonts?.ready.then(()=>layout());
}
