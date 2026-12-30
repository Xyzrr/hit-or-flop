// Draws the world on one canvas: the party you book for each launch, and everyone who turns up.
// A seat for each review you forecast, a guest for each one the game got.
const World=(()=>{
const {height}=Rules,$=i=>document.getElementById(i);
const walrus=`<svg class="walrus" viewBox="0 0 120 116" aria-hidden="true"><g class="hop">
<path class="arm l" d="M30 78Q14 84 15 98"/><circle class="hand l" cx="15" cy="99" r="7"/>
<path class="suit" d="M24 116C20 70 32 34 60 34S100 70 96 116Z"/><path fill="#fff6ec" d="M46 74h28L60 104Z"/><path class="tie" fill="#ffcf3f" d="M56 76h8l4 24-8 10-8-10Z"/>
<path class="skin" d="M31 56C30 34 43 25 60 25s30 9 29 31c0 16-13 24-29 24S31 72 31 56Z"/>
<path class="hat" d="M36 28c1-15 11-22 24-22s23 7 24 22c-8-3-16-4-24-4s-16 1-24 4Z"/><path class="brim" d="M27 30c10-6 22-8 33-8s23 2 33 8"/>
<ellipse class="mouth" cx="60" cy="74" rx="8" ry="7"/>
<path class="tusk" d="M47 67c0 11 1 18 4 23 3-5 4-12 4-22Zm18 1c0 10 1 17 4 22 3-5 4-12 4-23Z"/>
<ellipse class="muzzle" cx="48" cy="61" rx="15" ry="11"/><ellipse class="muzzle" cx="72" cy="61" rx="15" ry="11"/><path class="nose" d="M53 50q7-4 14 0-1 7-7 7t-7-7Z"/>
<g class="eyes"><circle cx="45" cy="43" r="6.5" fill="#fff"/><circle cx="75" cy="43" r="6.5" fill="#fff"/><g class="pupils"><circle cx="45" cy="43" r="3.2"/><circle cx="75" cy="43" r="3.2"/></g></g>
<path class="lids" d="M37 43q8-11 16 0m14 0q8-11 16 0"/>
<path class="brow l" d="M37 33q7-4 14-1"/><path class="brow r" d="M69 32q7-3 14 1"/>
<path class="arm r" d="M90 78Q106 84 105 98"/><circle class="hand r" cx="105" cy="99" r="7"/>
<g class="sweat"><path d="M24 40q-6 9 0 11 6-2 0-11Z"/><path d="M98 34q-6 9 0 11 6-2 0-11Z"/><path d="M103 52q-6 9 0 11 6-2 0-11Z"/></g></g></svg>`;
$('walrus').innerHTML=walrus;
const cv=$('world');let c=cv.getContext('2d');let W=0,H=0;
// Camera: g ground line, lx/lw the slider, vx/vw/vh the middle and biggest size of the venue, ps size of a person on the street, n night 0..1, up lift-off in px.
// z zooms the finished scene in, everything together, with the point (ax, g) staying where it is. Within a scene that's the only thing that may change how big people look.
// S.res is the zoom to draw people sharply for.
const C={g:500,lx:0,lw:300,ps:14,n:0,up:0,vx:0,vw:300,vh:150,gb:9999,z:1,ax:0},S={cap:null,count:0,flame:false,party:false,moving:false,burst:false,balloon:false,shake:0,walk:null,step:0,last:0,size:20,res:1};
let from=null,to=null,t0=0,dur=0,raf=0,live=false;
const mix=(a,b,t)=>a+(b-a)*t,hex=h=>[1,3,5].map(i=>parseInt(h.slice(i,i+2),16)),memo={};
const col=(d,n)=>{const k=d+n+C.n.toFixed(2);if(memo[k])return memo[k];const a=hex(d),b=hex(n);return memo[k]=`rgb(${a.map((v,i)=>Math.round(mix(v,b[i],C.n)))})`};
const R=(x,y,w,h,f,r=0)=>{c.fillStyle=f;if(r){c.beginPath();c.roundRect(x,y,w,h,r);c.fill()}else c.fillRect(x,y,w,h)},O=(x,y,r,f)=>{c.fillStyle=f;c.beginPath();c.arc(x,y,r,0,7);c.fill()},L=(p,s,w)=>{c.strokeStyle=s;c.lineWidth=w;c.lineCap='round';c.beginPath();p.forEach(([x,y],i)=>i?c.lineTo(x,y):c.moveTo(x,y));c.stroke()};
// ---- people ----
const COATS=['#d92b3a','#1d6470','#ffcf3f','#f08da0','#4a1140','#fff1e6','#8fe0ea','#b9786f'],SKIN=['#f3c7a4','#b9786f','#7c4a38','#e3a57e'],HAIR=['#2a0a20','#7a3b22','#e2a03a','#4a1140'];let sheets=new Map();
function people(size,back){const d=Math.min(devicePixelRatio||1,2),z=Math.max(3,Math.round(size*d*S.res)),key=back?-z:z;let q=sheets.get(key);if(q)return q;if(sheets.size>60)sheets.clear();q=[];for(let i=0;i<24;i++){const m=document.createElement('canvas');m.width=z;m.height=Math.ceil(z*1.5);const g=m.getContext('2d');g.scale(z/20,z/20);
  g.fillStyle='#32102a';g.fillRect(6.5,23,2.8,7);g.fillRect(10.7,23,2.8,7);g.fillStyle=COATS[i%8];g.beginPath();g.roundRect(4,11,12,14,5);g.fill();g.fillStyle=SKIN[(i*7+(i>>3))%4];g.beginPath();g.arc(10,7,4.6,0,7);g.fill();g.fillStyle=HAIR[(i*5+(i>>2))%4];g.beginPath();back?g.arc(10,6.4,4.9,0,7):g.arc(10,6.2,4.8,Math.PI,0);g.fill();if(back){g.fillStyle=SKIN[(i*7+(i>>3))%4];g.fillRect(8.2,10,3.6,2);g.fillStyle=HAIR[(i*5+(i>>2))%4]}if(i%5===0){g.fillRect(4,5,14,2)}q.push(m)}sheets.set(key,q);return q}
const rnd=i=>{const x=Math.sin(i*127.1+311.7)*43758.5;return x-Math.floor(x)};
// ---- the venue ----
// Five kinds of place, but every seat plan is made from the exact forecast. Up to about a thousand seats, each seat you see is one seat.
// Past that the stands show the crowd in proportion, and the front row stays exact: the first eight guests, and the last eight seats to fill.
const typeOf=n=>n<32?0:n<317?1:n<3163?2:n<31623?3:4,KINDS=[{lo:1,hi:31,wall:'#f6c7b1',step:'#e9b09c',seat:'#c0566f',shell:'#ee7d92'},{lo:32,hi:316,wall:'#6b2350',step:'#571a42',seat:'#a5476a',shell:'#b4395a'},{lo:317,hi:3162,wall:'#8f1f3c',step:'#7a1832',seat:'#c74058',shell:'#f0b7a6'},{lo:3163,hi:31622,wall:'#3f1c5c',step:'#33154c',seat:'#6d4390',shell:'#5fb0bf'},{lo:31623,hi:250000,wall:'#2c5563',step:'#234753',seat:'#4a7f8d',shell:'#f3c9cf'}];
let box={x:0,w:0,h:0,top:0},plan=null,planKey='';
function layout(n,w,h,cap=.36){const k=[n,Math.round(w),Math.round(h),S.res].join('|');if(k===planKey||plan?.n===n&&plan.res===S.res&&from&&plan.N>600)return plan;planKey=k;const cell=W<700?3.4:Math.max(4.2,W/300),max=Math.max(100,w*h/cell**2/1.1),N=Math.min(n,Math.floor(max));
  let a=Math.min(Math.sqrt(w*h/Math.max(1,N)),h*cap,w*.3,C.ps*1.3);while(Math.floor(w/a)*Math.floor(h/a)<N)a*=.985;
  let cols=Math.floor(w/a),rows=Math.ceil(N/cols);if(rows>1&&N/cols<3){cols=Math.ceil(N/rows)}const px=Math.min(w/cols,a*1.35),py=Math.min(h/rows,a*1.25),X=new Float32Array(N),Y=new Float32Array(N),o=new Float32Array(N);
  for(let i=0;i<N;i++){const row=Math.floor(i/cols),inRow=row===rows-1?N-row*cols:cols;X[i]=(i%cols-(inRow-1)/2)*px;Y[i]=-row*py;o[i]=row/rows+Math.abs(X[i]/w-(W<700?.12:.27))*1.1+rnd(i+n%97)} // the first guests sit at the front, on the walrus's side
  const order=Uint32Array.from(X.keys()).sort((p,q)=>o[p]-o[q]),rank=new Uint32Array(N);order.forEach((i,j)=>rank[i]=j);
  return plan={n,N,res:S.res,a:Math.min(a,px,py*1.15),py,px,rows,cols,X,Y,order,rank,w,h,still:N>600?stills(w,h):null}}
// Past 600 seats, whoever has sat down is stamped on a still picture, so only new arrivals cost anything. Two pictures, so half can bounce while the other half lands.
function stills(w,h){const d=Math.min(devicePixelRatio||1,2)*S.res,pad=14,mk=()=>{const m=document.createElement('canvas');m.width=Math.ceil((w+pad*2)*d);m.height=Math.ceil((h+pad*2)*d);const g=m.getContext('2d');g.setTransform(d,0,0,d,(w/2+pad)*d,(h+pad)*d);return m};return{pad,seats:mk(),who:[mk(),mk()],done:0,painted:false,pct:null}}
function drawStill(P,K,fill,w,h,drop,t){const S0=P.still,a=P.a,g0=S0.seats.getContext('2d'),kx=w/P.w,ky=h/P.h,put=(m,dy=0)=>c.drawImage(m,(-P.w/2-S0.pad)*kx,(-P.h-S0.pad)*ky-drop-dy,(P.w+S0.pad*2)*kx,(P.h+S0.pad*2)*ky);
  if(!S0.painted){S0.painted=true;g0.fillStyle=K.seat;for(let i=0;i<P.N;i++)g0.fillRect(P.X[i]-a*.3,P.Y[i]-a*.42,a*.62,a*.34)}
  if(fill<S0.done||S0.pct!==S.pct&&S.pct!=null){if(fill<S0.done||S0.pct!=null||S0.done===0){for(const m of S0.who){const g=m.getContext('2d');g.save();g.setTransform(1,0,0,1,0,0);g.clearRect(0,0,m.width,m.height);g.restore()}S0.done=0}S0.pct=S.pct}
  if(fill>S0.done){const keepC=c,G=S0.who.map(m=>m.getContext('2d')),list=P.order.subarray(S0.done,fill);if(a<4.500){for(const i of list){const g=G[i&1],v=Math.floor(rnd(i*1.7+3)*24),sad=rnd(i*2.3+11)>(S.pct??1);g.globalAlpha=sad?.42:1;g.fillStyle=COATS[v%8];g.fillRect(P.X[i]-a*.45,P.Y[i]-a*.62,a*.9,a*.6);g.fillStyle=v%3?HAIR[(v*5+(v>>2))%4]:SKIN[v%4];g.fillRect(P.X[i]-a*.3,P.Y[i]-a*1.05,a*.6,a*.5)}}
    else for(const i of list.slice().sort((p,q)=>q-p)){c=G[i&1];sit(P,P.X[i],P.Y[i],a*1.05,i,0)}c=keepC;S0.done=fill}
  put(S0.seats);const b=S.party||S.moving?Math.max(1,a*.28):0;S0.who.forEach((m,q)=>put(m,b*Math.abs(Math.sin(t/(S.party?150:110)+q*1.57))))}
const clampN=(x,a,b)=>Math.max(a,Math.min(b,x));
// Guests who didn't like the game sit there, dimmed and still: as many as gave it a thumbs down.
function sit(p,x,y,a,k,hop,squash){const sad=rnd(k*2.3+11)>(S.pct??1);if(sad){hop=0;c.globalAlpha=.42}const q=people(a,true),m=q[Math.floor(rnd(k*1.7+3)*24)];c.drawImage(m,0,0,m.width,m.height*.78,x-a/2,y-a*1.13-hop,a,a*1.17);c.globalAlpha=1}
function party(t){if(S.cap==null||C.vx>W*1.6)return;const n=S.cap,ty=typeOf(Math.max(1,n)),K=KINDS[ty],f=clampN(Math.log(Math.max(1,n)/K.lo)/Math.log(K.hi/K.lo),0,1),w=C.vw*(ty?.7+.3*f:.42+.5*f),h=C.vh*(ty?.74+.26*f:.62+.3*f),x=C.vx-w/2,over=Math.max(0,S.count-n),lift=S.burst?h*.02:0,jig=S.burst&&(S.moving||S.party)?Math.sin(t/40)*2.5:0,roof=h*[.26,.13,.2,.2,.08][ty];
  const wt=clampN(h*.045,4,14),bulge=over>0&&!S.burst?Math.min(8,over)*.5:0;box={x,w,h,top:C.g-h-lift};
  c.save();c.translate(C.vx,C.g-C.up);
  if(S.flame){const fl=h*.55+16*Math.sin(t/25),g=c.createLinearGradient(0,0,0,fl);g.addColorStop(0,'#fff');g.addColorStop(.3,'#ffd968');g.addColorStop(.75,'#ff7a4d');g.addColorStop(1,'#ff7a4d00');c.fillStyle=g;for(const k of[-.3,0,.3]){c.beginPath();c.roundRect(w*k-w*.09,2,w*.18,fl*(k?.8:1),[0,0,40,40]);c.fill()}}
  const wall=h-roof,iw=w-wt*2,ih=wall*.86,L0=-w/2,trim='#fff4ea';
  // the room
  if(ty<4)R(L0+wt/2,-wall-lift,w-wt,wall+lift,K.wall);decor(ty,w,wall,h,wt,t,f);
  const sc=screenBox(ty,w,wall),seatH=(wall-sc.top-sc.h)*(ty===4?1.02:ty===3?.95:.9),P=layout(n,iw*.95,seatH,ty===0?.62:.36),drop=ty===0?h*.03:h*.02;
  screen(ty,w,wall);
  // the stands
  if(ty>1)for(let r=P.rows-1;r>=0;r--){const y=-r*P.py-drop,sw=ty===4?w*(.9+.1*(r+1)/P.rows):iw;R(-sw/2,y-P.py*.14,sw,P.py+1,r%2?K.step:K.wall)}
  const got=Math.min(S.count,n),fill=P.N===n?got:Math.floor(got/n*P.N),a=P.a,bob=S.party?a*.2:0;
  S.size=P.a*iw*.95/P.w;
  if(P.still)drawStill(P,K,fill,iw*.95,seatH,drop,t);
  else for(let i=P.N-1;i>=0;i--){const X=P.X[i],y=P.Y[i]-drop,k=P.rank[i],row=Math.floor(i/P.cols);
    if(k<fill){const fresh=S.moving&&k>fill-1-Math.max(3,P.N*.03);sit(P,X,y,a,i,fresh?a*.22*Math.abs(Math.sin(t/60+i)):bob*Math.abs(Math.sin(t/150+i*2.1)))}
    if(ty===0||a>9){R(X-a*.36,y-a*.5,a*.72,a*.42,K.seat,a*.14);if(a>20){R(X-a*.3,y-a*.1,a*.07,a*.12,'#5e1a40');R(X+a*.23,y-a*.1,a*.07,a*.12,'#5e1a40')}}else R(X-a*.3,y-a*.42,a*.6,a*.3,K.seat);
    if(ty<2&&a>9&&i%P.cols===0){const m=(row===P.rows-1?P.N-row*P.cols:P.cols),half=(m-1)/2*P.px+a*.56,th=a*.13;R(-half,y-a*.3,half*2,th,ty?'#d99f5c':'#fff4ea',2);R(-half+a*.12,y-a*.3+th,a*.09,a*.3-th,ty?'#8a5a34':'#e8c9b8');R(half-a*.21,y-a*.3+th,a*.09,a*.3-th,ty?'#8a5a34':'#e8c9b8')}}
  if(S.balloon&&S.count<n){const bx=w*.41,by=-wall*.5+Math.sin(t/700)*4,z=clampN(h*.05,7,18);L([[bx,by+z],[bx-z*.3,by+z*3],[bx+z*.2,by+z*5]],'#fff4ea',1.2);O(bx,by,z,'#d92b3a');O(bx-z*.35,by-z*.35,z*.2,'#ffb5bd')}
  shell(ty,K,w,wall,h,roof,wt,lift,jig,bulge,t);c.restore();
  if(C.ps>18||S.count)street(t,over)}
function decor(ty,w,wall,h,wt,t,f){const z=wall;
  if(ty===0){const u=clampN(z*.3,14,70);R(-w*.36,-z*.9,u*.95,u*.8,'#fff4ea');R(-w*.36+3,-z*.9+3,u*.95-6,u*.8-6,C.n>.5?'#3d1a4c':'#8fd3e0');R(-w*.36+u*.45,-z*.9,3,u*.8,'#fff4ea');const fh=z*.62,fw=Math.min(fh*.44,w*.16);R(w/2-wt-fw-4,-fh,fw,fh,'#cfe3dc',5);R(w/2-wt-fw-4,-fh*.64,fw,2.5,'#9dbdb4');R(w/2-wt-fw+2,-fh*.86,3,fh*.13,'#7fa39a');R(w/2-wt-fw+2,-fh*.56,3,fh*.16,'#7fa39a');
    }
  if(ty===1){const bw=w*.8,by=-z*.94,sh=z*.1;for(let r=0;r<2;r++){R(-bw/2,by+sh+r*sh*1.25,bw,2.5,'#d99f5c');for(let i=0;i<bw/8-1;i++){const hh=sh*(.55+.4*rnd(i+r*50));R(-bw/2+3+i*8,by+sh+r*sh*1.25-hh,4.4,hh,['#8fe0ea','#ffcf3f','#d92b3a','#7fc08f','#f0b7a6'][Math.floor(rnd(i*3+r)*5)],1)}}}
  if(ty===2){c.fillStyle='#d92b3a';for(const m of[-1,1]){c.beginPath();c.moveTo(m*w*.5,-z);c.lineTo(m*w*.2,-z);c.quadraticCurveTo(m*w*.26,-z*.8,m*w*.5,-z*.62);c.fill()}for(let i=0;i<9;i++){c.fillStyle=i%2?'#d92b3a':'#b81f30';c.beginPath();c.arc((i-4)*w*.108,-z,w*.056,0,Math.PI);c.fill()}}
  if(ty===3)for(let i=0;i<4;i++){const x=(i-1.5)*w*.24,s=Math.sin(t/900+i*1.8)*w*.1;c.fillStyle=['#ffd96830','#ff8fa330','#8fe0ea30','#ffd96830'][i];c.beginPath();c.moveTo(x-3,-z);c.lineTo(x+3,-z);c.lineTo(x+s+w*.09,0);c.lineTo(x+s-w*.09,0);c.fill()}}
function shell(ty,K,w,wall,h,roof,wt,lift,jig,bulge,t){const X=w/2,col1=K.shell,top=-wall-lift+jig,trim='#fff4ea',dh=clampN(h*.26,20,C.ps*2.4),dw=dh*.55;
  if(ty<4){for(const m of[-1,1]){if(!S.burst){c.fillStyle=col1;c.beginPath();const o=X+bulge;c.moveTo(m*(X-wt),0);c.lineTo(m*X,0);c.quadraticCurveTo(m*(o+bulge),-wall/2,m*X,-wall);c.lineTo(m*(X-wt),-wall);c.quadraticCurveTo(m*(o+bulge-wt),-wall/2,m*(X-wt),0);c.fill();if(m<0){R(-X-1,-dh,wt+2,dh,'#ffd968')}}
      else{c.fillStyle=col1;c.beginPath();c.moveTo(m*(X-wt),-wall*.99-lift);c.lineTo(m*X,-wall*.99-lift);c.lineTo(m*X,-wall*.78);c.lineTo(m*(X-wt*.4),-wall*.72);c.lineTo(m*(X-wt),-wall*.8);c.fill();for(let i=0;i<9;i++){const z=wt*(.5+rnd(i*5+m)*.9);c.save();c.translate(m*(X+rnd(i+m*9)*w*.12-w*.02),-z*.4);c.rotate(rnd(i*3)*3);R(-z/2,-z/3,z,z*.66,i%3?col1:trim);c.restore()}}}
    c.save();c.translate(0,top);if(lift)c.rotate(jig*.004+.02*Math.min(1,lift/30));
    if(ty===0){c.fillStyle='#b4395a';R(X*.3,-roof*1.22,w*.07,roof*.7,'#d9657e');c.beginPath();c.moveTo(-X-wt,2);c.lineTo(-X*.55,-roof);c.lineTo(X*.55,-roof);c.lineTo(X+wt,2);c.fill();R(-X-wt,-2,w+wt*2,Math.max(4,wt*.5),trim,2)}
    if(ty===1){R(-X-3,-roof,w+6,roof,'#d9657e');R(-X-6,-roof-4,w+12,6,trim,2);const m=Math.max(6,Math.round(w/26));for(let i=0;i<m;i++){c.fillStyle=i%2?trim:'#d92b3a';c.beginPath();c.roundRect(-X-3+i*(w+6)/m,-2,(w+6)/m,roof*.55,[0,0,6,6]);c.fill()}}
    if(ty===2){c.fillStyle='#f0b7a6';c.beginPath();c.moveTo(-X-wt,-roof*.32);c.lineTo(0,-roof*1.02);c.lineTo(X+wt,-roof*.32);c.fill();c.fillStyle='#d9657e';c.beginPath();c.moveTo(-X*.72,-roof*.36);c.lineTo(0,-roof*.84);c.lineTo(X*.72,-roof*.36);c.fill();R(-X-wt,-roof*.36,w+wt*2,roof*.38,trim,2);const m=Math.round(w/22);for(let i=0;i<=m;i++)O(-X+i*w/m,-roof*.16,Math.max(1.6,wt*.2),(i+Math.floor(t/260))%2?'#ffcf3f':'#d92b3a')}
    if(ty===3){c.fillStyle='#5fb0bf';c.beginPath();c.moveTo(-X-wt,2);c.quadraticCurveTo(-X*.5,-roof*1.25,0,-roof*1.02);c.quadraticCurveTo(X*.5,-roof*1.25,X+wt,2);c.fill();for(const k of[-.6,-.2,.2,.6])L([[X*k,0],[X*k*.8,-roof*.86]],'#8fd3e0',2.5);R(-X-wt,-2,w+wt*2,Math.max(4,wt*.5),trim,2)}
    if(ty){const f=[0,.52,.3,.44][ty]*roof;c.font=`${f}px "Yeseva One",Georgia,serif`;c.textAlign='center';c.fillStyle=ty===3?'#32102a':'#fff4ea';c.fillText([0,'Bar','Theater','Arena'][ty],0,[0,-roof*.36,-roof*.46,-roof*.34][ty])}
    c.restore();
    if(ty===2&&!S.burst)for(const m of[-1,1]){R(m*X-(m>0?wt*1.5:-wt*.1),-wall,wt*1.4,wall,trim);if(m<0)R(-X+wt*.2,-dh,wt*1.1,dh,'#5e1a40')}}
  else{for(const m of[-1,1]){const lx=m*X*.97;L([[lx,0],[lx,-h-lift]],'#e6a3ae',Math.max(2,wt*.45));R(lx-h*.07,-h-lift-h*.05,h*.14,h*.085,trim,2);for(let i=0;i<6;i++)O(lx-h*.05+(i%3)*h*.05,-h-lift-h*.03+(i>2?h*.04:0),h*.014,'#ffcf3f');if(C.n>.4){c.fillStyle='#fff4ea16';c.beginPath();c.moveTo(lx,-h);c.lineTo(-m*X*.5,0);c.lineTo(-m*X*.05,0);c.fill()}
      c.fillStyle=col1;c.beginPath();if(S.burst){c.moveTo(m*X*1.01,-wall*.9);c.lineTo(m*X*.94,-wall*.9);c.lineTo(m*X*.95,-wall*.62);c.lineTo(m*X*1.0,-wall*.7)}else{c.moveTo(m*X*.93,0);c.lineTo(m*X*.98,0);c.lineTo(m*X*1.02,-wall*.93);c.lineTo(m*X*.97,-wall*.93)}c.fill()}}
  R(-X-wt,-1,w+wt*2,3,trim)}
// The game itself, on whatever screen the place has. Everyone faces it, and it lights up when the doors open.
const AR=460/215;
function screenBox(ty,w,wall){const top=wall*[.09,.08,.13,.1,-.06][ty],h=Math.min(wall*[.46,.46,.48,.46,.5][ty],w*.8/AR);return{top,h,w:h*AR}}
// A screenshot doesn't say which game it is, so the name goes along the bottom, on two lines if it's long.
function caption(name,x,y,w,h){let f=h*.17,lines=[name];const font=()=>c.font=`${f}px "Yeseva One",Georgia,serif`,wide=()=>Math.max(...lines.map(l=>c.measureText(l).width));font();
  if(wide()>w*.9&&name.includes(' ')){const at=[...name.matchAll(/ /g)].map(m=>m.index).sort((a,b)=>Math.abs(a-name.length/2)-Math.abs(b-name.length/2))[0];lines=[name.slice(0,at),name.slice(at+1)];f*=.85;font()}
  if(wide()>w*.9){f*=w*.9/wide();font()}
  const lh=f*1.15,bh=lh*lines.length+f*.9,g=c.createLinearGradient(0,y+h-bh,0,y+h);g.addColorStop(0,'#1b082600');g.addColorStop(.35,'#1b0826cc');g.addColorStop(1,'#1b0826f2');c.fillStyle=g;c.fillRect(x,y+h-bh,w,bh);
  c.textAlign='center';c.fillStyle='#fff4ea';lines.forEach((l,i)=>c.fillText(l,x+w/2,y+h-f*.42-lh*(lines.length-1-i)))}
function screen(ty,w,wall){const{top,h,w:sw}=screenBox(ty,w,wall),x=-sw/2,y=-wall+top,b=Math.max(2,h*.045),m=S.art,lit=S.lit||0,ink='#1b0826';
  if(lit&&C.n>.3){const g=c.createRadialGradient(0,y+h/2,h*.3,0,y+h/2,sw*.95);g.addColorStop(0,`rgba(255,244,234,${.34*lit})`);g.addColorStop(1,'#fff4ea00');c.fillStyle=g;c.fillRect(-w/2,y-h*.4,w,h*2.1)}
  if(ty===4)for(const k of[-.32,.32])R(sw*k-b,y+h,b*2,wall*.2,'#8a5a78');
  if(ty===3)for(const k of[-.4,.4])L([[sw*k,-wall],[sw*k,y]],'#8fd3e0',Math.max(1.2,b*.5));
  if(ty===1)R(-b*1.5,-wall,b*3,top,ink);
  R(x-b,y-b,sw+b*2,h+b*2,ty===2?'#ffcf3f':ink,ty===2?1:b*1.4);
  if(S.ambient){R(x,y,sw,h,'#32102a');c.font=`${h*.78}px "Yeseva One",Georgia,serif`;c.textAlign='center';c.fillStyle='#ffd968';c.fillText('?',0,y+h*.78)}else if(m?.complete&&m.naturalWidth){const a=m.naturalWidth/m.naturalHeight,cw=a>AR?m.naturalHeight*AR:m.naturalWidth,ch=a>AR?m.naturalHeight:m.naturalWidth/AR;c.imageSmoothingQuality='high';c.drawImage(m,(m.naturalWidth-cw)/2,(m.naturalHeight-ch)/2,cw,ch,x,y,sw,h);if(m.title)caption(m.title,x,y,sw,h)}else{R(x,y,sw,h,'#32102a');if(m?.title)caption(m.title,x,y,sw,h)}
  if(lit<1)R(x,y,sw,h,`rgba(27,8,38,${(C.n>.5?.62:.16)*(1-lit)})`);
  if(ty===0){c.fillStyle='#cfe3dc';c.beginPath();c.moveTo(x-b,y+h+b);c.lineTo(-x+b,y+h+b);c.lineTo(-x+b*3.4,y+h+b*3.2);c.lineTo(x-b*3.4,y+h+b*3.2);c.fill();R(x-b*5,y+h+b*3.2,sw+b*10,Math.max(2,b*1.1),'#fff4ea')}}
// Outside: everyone walks in from the left. Up to 40 are drawn one by one and reach the door as the count ticks up. S.walk is {from,n,dur,travel}; S.step runs from below 0 to 1, when the last one is in.
// Everyone in a launch is one size: a seat in the venue you booked. A big crowd covers more of the floor, and once the floor is full nobody is added.
const floorH=()=>Math.max(20,Math.min(H-C.g,C.gb||1e4)),PACK=.3;
function walkers(t){const k=S.walk,w=S.size,door=box.x,P=Math.max(60,door),span=P/k.travel*k.dur,seen=Math.min(1,k.travel/k.dur),G=floorH(),n=Math.min(k.n,Math.ceil(P*G/(PACK*w*w)/seen)),band=clampN(PACK*w*w*n*seen/P,w*.9,Math.max(w*.9,G-w*.25));
  if(n>300&&Crowd.on){Crowd.draw({mode:0,n,w,g:C.g,band,door,span,step:S.step,t:t/1000,hop:.17,seed:1+k.from%50});return}
  const q=people(w),m=Math.min(n,900),one=m===k.n&&m<=40,rows=one?(m<=8?1:m<=40&&2):0,h0=height(k.from),h1=height(k.from+k.n),put=(i,u,y)=>{const d=span*(u-S.step);if(d<=0||d>P+w)return;const f=Math.min(1,.15+d/(P*.35));c.drawImage(q[Math.floor(rnd(i+k.from+.5)*24)],door-d-w*.4,C.g+w*.25+y*f-w*1.5-Math.abs(Math.sin(t/85+i*1.9))*w*.17,w,w*1.5)};
  if(one)for(let r=0;r<rows;r++)for(let i=r;i<m;i+=rows)put(i,(height(k.from+i+1)-h0)/(h1-h0),r*w*.45);else for(let i=0;i<m;i++)put(i,i===m-1?1:rnd(i*7+1),i/m*band)}
// Whoever didn't fit packs the floor in rows from edge to edge, nearest the venue first, until it's full.
// The far left stays clear for the next arrivals until they're walking in, so the floor never gives away what's coming.
// S.last is 1 in the last beat and 2 once it has landed.
function flood(t,over){const w=S.size,door=box.x,burst=S.burst,xl=burst?-w*.5:door*.6,xr=burst?W+w*.5:door-w*.5,pitch=w*.62,cols=Math.max(1,Math.ceil((xr-xl)/pitch)),rows=burst?Math.ceil(floorH()/(w*.5))+1:Math.min(8,Math.ceil(floorH()/(w*.5))),n=cols*rows,q=Math.min(1,over/n),
    // the floor fills back row first (.7), a little deeper in the middle (.3); this is its share of the crowd turned back into a cut-off
    near=q>=1?2:q<.2143?Math.sqrt(.42*q):q<.7857?.7*q+.15:1-Math.sqrt(.42*(1-q)),mid=burst?C.vx:xr,clip=S.last>1?-1e4:S.last&&S.walk?door*.6-(door*.6+w)*clampN(S.step*2,0,1):door*.6,hop=S.moving||S.party?.22:0;
  if(Crowd.on&&n>300)return Crowd.draw({mode:1,n,w,g:C.g,xl,xr,mid,near,cols,pitch,clip,t:t/1000,hop,seed:60});
  const Q=people(w);for(let i=0;i<n;i++){const row=Math.floor(i/cols),x=xl+((i%cols)+(row&1?.5:0)+(rnd(i*3+1)-.5)*.4)*pitch,e=Math.abs(x-mid),a=(Math.min(mid+e,xr)-Math.max(mid-e,xl))/(xr-xl);if(x<clip||a*.3+row/rows*.7+(rnd(i*5+2)-.5)*.06>near)continue;c.drawImage(Q[Math.floor(rnd(i+.5)*24)],x-w/2,C.g+w*(.25+row*.5)-w*1.5-Math.abs(Math.sin(t/90+i*1.3))*w*hop,w,w*1.5)}}
function street(t,over){if(C.up>=1)return;if(S.ambient){const k=S.walk;S.step=(t/1000%(k.dur+k.travel*1.050)-k.travel)/k.dur}if(S.walk)walkers(t);if(S.burst||over>30)flood(t,over);else if(over>0){const w=S.size,q=people(w);for(let k=0;k<over;k++)c.drawImage(q[Math.floor(rnd(k+.5)*24)],box.x-w*1.3-Math.floor(k/3)%8*w*.6,C.g+w*(.25+k%3*.34)-w*1.5-(S.party?w*.2*Math.abs(Math.sin(t/140+k)):0),w,w*1.5)}}
function sky(){R(0,0,W,H,col('#fbd5cb','#2b1038'));const m=Math.min(W,900)*.05+16,mx=W<700?W-40:W*.93,my=W<700?96:118;O(mx,my,m,col('#fff4ea','#f6b9c2'));
  for(const[seed,hh,st,a,b]of[[7,.56,74,'#f6bfb9','#3d1a4c'],[91,.3,96,'#f0a6a8','#4b2057']]){c.fillStyle=col(a,b);let x=-20,k=seed;while(x<W+20){k=(k*9301+49297)%233280;const h=(Math.min(C.g,H*.87)-60)*hh*(.45+k/233280),w=st*(.7+(k%97)/97);c.fillRect(x,C.g-h,w+1,h);x+=w}}
  R(0,C.g,W,H-C.g,col('#7a1f46','#1b0826'));R(0,C.g,W,Math.max(3,C.ps*.16),col('#a23a5f','#5a2350'))}
function paint(t=performance.now()){if(from){const k=Math.min(1,(t-t0)/dur),e=k<.5?4*k*k*k:1-(-2*k+2)**3/2;for(const i in to)C[i]=mix(from[i],to[i],e);if(k>=1)from=null}
  const d=Math.min(devicePixelRatio||1,2);c.setTransform(d,0,0,d,0,0);c.save();if(S.shake>0){S.shake-=.4;c.translate((Math.random()-.5)*S.shake,(Math.random()-.5)*S.shake)}c.translate(C.ax,C.g);c.scale(C.z,C.z);c.translate(-C.ax,-C.g);sky();Crowd.begin(t,S.walk&&!S.ambient&&S.step<1);party(t);if(S.weed!=null){const x=S.weed,y=C.g+C.ps*.7-14-Math.abs(Math.sin(t/160))*14;c.save();c.translate(x,y);c.rotate(t/130);for(let i=0;i<7;i++){c.strokeStyle='#d99f5c';c.lineWidth=1.8;c.beginPath();c.ellipse(0,0,14,5+i*1.3,i*.52,0,7);c.stroke()}c.restore()}c.restore();api.onpaint?.();}
function loop(t){paint(t);raf=live||from?requestAnimationFrame(loop):0}
const wake=()=>{if(!raf)raf=requestAnimationFrame(loop)};
const api={S,C,venue:()=>box,typeOf,size(){const d=Math.min(devicePixelRatio||1,2);W=innerWidth;H=innerHeight;cv.width=W*d;cv.height=H*d;sheets.clear();Fx.fxSize();Crowd.size()},go(o,ms){if(ms){from={};to=o;for(const i in o)from[i]=C[i];t0=performance.now();dur=ms}else{from=null;Object.assign(C,o)}wake()},live(v){live=v;wake()},paint:wake,get moving(){return!!from}};
const Fx=(()=>{
// Money, confetti and fireworks, on one canvas over everything. Runs only while something is in the air.
const fx=$('fx'),g=fx.getContext('2d');let bits=[],raf=0,last=0,FW=0,FHh=0;
function fxSize(){const d=Math.min(devicePixelRatio||1,2);FW=innerWidth;FHh=innerHeight;fx.width=FW*d;fx.height=FHh*d;g.setTransform(d,0,0,d,0,0)}
function run(t){const dt=Math.min(.04,(t-last)/1000||.016);last=t;g.clearRect(0,0,FW,FHh);
  bits=bits.filter(p=>p.life>0&&p.y<FHh+40);for(const p of bits){if(p.wait>0){p.wait-=dt;continue}p.life-=dt;p.vy+=p.g*dt;p.vx*=1-p.drag*dt;p.vy*=1-p.drag*dt;p.x+=p.vx*dt+(p.sway?Math.sin(p.a+=dt*p.sway)*46*dt:0);p.y+=p.vy*dt;p.r+=p.vr*dt;
    g.save();g.translate(p.x,p.y);g.rotate(p.r);g.globalAlpha=Math.min(1,p.life*2);const k=p.flip?Math.cos(p.r*2.3+p.a):1;
    if(p.kind==='bill'){g.scale(1,Math.max(.18,Math.abs(k)));g.fillStyle='#a9dcae';g.fillRect(-17,-8,34,16);g.fillStyle='#2f7a52';g.fillRect(-14,-5.5,28,11);g.fillStyle='#a9dcae';g.beginPath();g.arc(0,0,4,0,7);g.fill()}
    else if(p.kind==='spark'){g.fillStyle=p.c;g.beginPath();g.arc(0,0,p.s,0,7);g.fill()}
    else{g.scale(1,Math.max(.15,Math.abs(k)));g.fillStyle=p.c;g.fillRect(-4,-6,8,12)}g.restore()}
  if(bits.length)raf=requestAnimationFrame(run);else{raf=0;g.clearRect(0,0,FW,FHh)}}
const kick=()=>{if(!raf){last=performance.now();raf=requestAnimationFrame(run)}};
const Q=Math.random;
function money(n,x,y,wide){for(let i=0;i<n;i++)bits.push({kind:'paper',c:['#ffd968','#ff8fa3','#fff1e6','#8fe0ea'][i%4],x:x+(Q()-.5)*wide,y:y-Q()*40,vx:(Q()-.5)*60,vy:Q()*30,g:n===1?70:150,drag:1.1,r:(Q()-.5)*1.2,vr:(Q()-.5)*3,sway:2+Q()*2,a:Q()*6,flip:1,life:7,wait:n>20?Q()*2.2:Q()*.5});kick()}
function works(x,y){const c=['#ffd968','#ff8fa3','#fff1e6','#ff5d5d'];for(let b=0;b<6;b++){const bx=x+(Q()-.5)*Math.min(FW*.8,620),by=y+Q()*170,w=.4+b*.38,col=c[b%4];for(let i=0;i<34;i++){const a=i/34*6.283,v=150+Q()*130;bits.push({kind:'spark',c:col,s:2.6,x:bx,y:by,vx:Math.cos(a)*v,vy:Math.sin(a)*v,g:90,drag:1.7,r:0,vr:0,a:0,life:1.25,wait:w})}}
  for(let i=0;i<90;i++)bits.push({kind:'paper',c:c[i%4],x:Q()*FW,y:-20-Q()*60,vx:0,vy:40,g:90,drag:.9,r:Q()*6,vr:(Q()-.5)*6,sway:2+Q()*3,a:Q()*6,flip:1,life:6,wait:.3+Q()*2.4});kick()}
function smoke(x,y,n){for(let i=0;i<n;i++)bits.push({kind:'spark',c:['#fff1e6','#f3c9cf','#ffd968'][i%3],s:7+Q()*16,x:x+(Q()-.5)*90,y,vx:(Q()-.5)*420,vy:-Q()*70,g:-30,drag:2,r:0,vr:0,a:0,life:.7+Q()*.9,wait:0});kick()}
const clear=()=>{bits=[]};
return{money,works,smoke,clear,fxSize}})();
const pose=(...k)=>{$('walrus').className=k.join(' ')},look=d=>$('walrus').style.setProperty('--look',d);
return Object.assign(api,Fx,{pose,look});
})();
