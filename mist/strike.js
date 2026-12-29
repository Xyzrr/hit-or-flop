// The battlefield: the kaiju, the strike and its sounds. It only draws and plays. app.js decides what happened.
// Two canvases share one place. #back holds the sun, hills and city behind the Steam box. #front holds the fog, ground,
// kaiju and missile before it. The camera (cam) runs from 0, a strip along the bottom, to 1, the whole screen.
const Strike = (() => {
const calm = matchMedia('(prefers-reduced-motion:reduce)');
const front = document.getElementById('front'), back = document.getElementById('back'), deck = document.getElementById('deck');

/* ---------- Sound: one synth, one key (D minor pentatonic). Nothing is created before the player does something. ---------- */
let ac, out, noise, muted = false;
const N=[146.8,174.6,196,220,261.6,293.7,349.2,392,440,523.3,587.3,698.5,784,880];
function wake() {
  if (muted) return;
  try {
    if (!ac) {
      ac = new AudioContext();
      const k = ac.createDynamicsCompressor(); k.threshold.value = -14;
      out = ac.createGain(); out.gain.value = .5; out.connect(k).connect(ac.destination);
      noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
      const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    }
    ac.resume().catch(() => {});
  } catch { ac = null; }
}
function mute(on) { muted = on; if (out) out.gain.value = on ? 0 : .5; if (!on) { wake(); tone(N[5], .12, { vol: .12 }); } }
function env(at,peak,len,attack=.005){const e=ac.createGain();e.gain.setValueAtTime(.0001,at);e.gain.exponentialRampToValueAtTime(peak,at+attack);e.gain.exponentialRampToValueAtTime(.0001,at+len);e.connect(out);return e}
function tone(f,len,{to=f,type='triangle',vol=.25,at=0,attack}={}){if(!ac)return;const t=ac.currentTime+at,o=ac.createOscillator();o.type=type;o.frequency.setValueAtTime(f,t);o.frequency.exponentialRampToValueAtTime(to,t+len);o.connect(env(t,vol,len,attack));o.start(t);o.stop(t+len+.05);return o}
function hiss(len,from,to,vol=.3,at=0){if(!ac)return;const t=ac.currentTime+at,s=ac.createBufferSource(),f=ac.createBiquadFilter();s.buffer=noise;f.type='lowpass';f.frequency.setValueAtTime(from,t);f.frequency.exponentialRampToValueAtTime(to,t+len);s.connect(f).connect(env(t,vol,len));s.start(t);s.stop(t+len)}
const boom=(p,at=0)=>{tone(70+60*p,.35+.6*p,{to:34,type:'sine',vol:.35+.5*p,at});hiss(.25+.7*p,900+3000*p,90,.15+.4*p,at)};
const HIT=[()=>{tone(98,.4,{to:73,type:'sine',vol:.35});tone(N[0],.3,{vol:.1,at:.08})},
 ()=>{boom(.15);tone(N[3],.35,{vol:.2,at:.05})},
 ()=>{boom(.35);[3,5].forEach((n,i)=>tone(N[n],.5,{vol:.2,at:.05+i*.08}))},
 ()=>{boom(.6);[3,5,7].forEach((n,i)=>tone(N[n],.6,{vol:.2,at:.05+i*.07}))},
 ()=>{boom(.85);[5,7,8,10].forEach((n,i)=>tone(N[n],.8,{vol:.2,at:.05+i*.07}))},
 ()=>{boom(1);boom(.8,.16);[5,7,8,10,12,13].forEach((n,i)=>tone(N[n],1.3,{vol:.17,at:.1+i*.075}));[5,8,10,13].forEach(n=>tone(N[n]*2,1.8,{type:'sine',vol:.09,at:.65}))}];


/* ---------- Picture ---------- */
const x = front.getContext('2d');
let W = 0, H = 0, now = 0, last = 0, raf = 0, lively = 0, cam = 0, health = 1, ink = '#341d34';
// Where things are: the slider's ends, the strip's and the open ground's heights, the fog's height, the labels' distance below the ground.
let at = { left: 38, right: 300, wide: [38, 300], band: 78, ground: 300, top: 56, fog: 56, ticks: 64 };
const mix = (a, b, k = cam) => a + (b - a) * k;
// The ground runs from the near edge, where the slider is, to the far line, where the kaiju stands. Farther away, things are smaller
// and closer to the middle. In the strip there's no depth, so the two lines are one above the other.
const FAR = .76, field = () => H - at.ground - at.top, depth = () => Math.max(56, Math.min(170, field() * .3));
const near = () => mix(H - at.band, H - at.ground), GY = () => near() - mix(9, depth());
const Xn = t => { const a = mix(at.left, at.wide[0]); return a + t * (mix(at.right, at.wide[1]) - a); }, X = t => W / 2 + (Xn(t) - W / 2) * mix(1, FAR);
const TICKS = [[10, 'Under 10'], [100, '100'], [1000, '1k'], [10000, '10k'], [100000, '100k']];
const LOOK = { sun: '#fff1cf', far: '#ec8f38', near: '#d8742a', city: '#b4551c', lights: '#ffcf86' };
const fresh = () => ({ fog: 1, ring: null, foe: null, hurt: 0, mood: 1, shake: 0, flash: 0, crater: null, range: null, missile: null, smoke: 0, kick: 0, bits: [], lines: 0, marks: [], marksUp: 0, count: 0, aim: null });
let v = fresh(), tiers = [], along = t => t, busy = false, skip = false, token = 0;
// The ring is a "times off", kept as a logarithm. Its two sides are where a count that far off would be, so a line crossed is always a tier reached.
const side = (guess, log, m) => { const n = Math.max(guess, 10) * Math.exp(m * log); return m < 0 ? Math.min(along(n), along(guess)) : along(n); };
const line = i => Math.log(tiers[5 - i].limit);
const quiet = () => skip || calm.matches;

function size() {
  W = front.clientWidth; H = front.clientHeight;
  // Full sharpness costs too much on a big screen.
  const d = Math.min(devicePixelRatio || 1, W * H > 1e6 ? 1.5 : 2);
  front.width = W * d; front.height = H * d; x.setTransform(d, 0, 0, d, 0, 0);
  back.width = W; back.height = H;
  scenery(); kick();
}
function scenery() {
  const b = back.getContext('2d'), gy = H - at.ground - depth();
  b.clearRect(0,0,W,H);
  const light = b.createRadialGradient(W*.31,gy*.42,0,W*.31,gy*.42,W*.31);
  light.addColorStop(0,'#fff9e5'); light.addColorStop(.14,'#fff1ce88'); light.addColorStop(1,'#ffdfc000');
  b.fillStyle=light; b.fillRect(0,0,W,H);
  for (let i=0;i<3;i++) {
    const base=gy+15, unit=Math.min(360,gy*.69);
    const shade=b.createLinearGradient(0,base-unit,0,base);
    shade.addColorStop(0,['#de978d88','#b6708099','#744160cc'][i]);
    shade.addColorStop(1,'#a6658277');
    b.fillStyle=shade; b.beginPath(); b.moveTo(-50,H);
    for(let j=-10;j<310;j++){
      const u=j/300, a= Math.sin(u*14+i*3)*.26+Math.sin(u*7+i)*.2+.56;
      const peak=.83+.12*Math.sin(u*76+i)+.05*Math.sin(u*152);
      b.lineTo(u*W,base-Math.max(0,a)*unit*peak*(1-i*.23));
    }
    b.lineTo(W,H);b.fill();
  }
}
// The slider, the result and the scenery ride along with the ground.
function ride() {
  deck.style.transform = `translateY(${near() - (H - at.ground) + v.kick}px)`;
  back.style.transform = `translateY(${GY() - (H - at.ground - depth()) + v.kick * .5}px)`;
}
const blob = (a, b, r, c) => { x.fillStyle = c; x.beginPath(); x.arc(a, b, r, 0, 7); x.fill(); };
// Feet stay planted on the answer. Mane and head react independently.
function foe(px,py,s,mood,h){
  const dir = v.foe < v.crater ? -1 : 1;
  const kick = h * Math.sin((1-h)*6) * (mood+1)/6;
  const wave = calm.matches ? 0 : Math.sin(now/620);
  const path = (d,c) => { x.fillStyle=c; x.fill(new Path2D(d)); };
  x.save(); x.translate(px,py); x.scale(dir*s,s);
  path('M-32 -82 L-15 -78 L-23 -43 L-31 0 L-35 0 L-34 -43 Z M26 -73 L46 -74 L59 -44 L55 0 L51 0 L49 -40 Z','#74425f');
  path('M-52 -91 Q-34 -149 19 -122 Q65 -113 53 -75 L41 -48 L45 0 L39 0 L30 -48 L17 -68 Q-5 -63 -32 -75 L-45 -43 L-51 0 L-57 0 L-55 -48 Z','#46243e');
  x.translate(0,-95); x.rotate(.26*kick);
  for(let i=0;i<3;i++){
    x.save();x.translate(0,14*i); x.rotate(wave*.04+i*.06);
    path('M-51 9 Q-35 -55 14 -44 C53 -33 61 -68 97 -46 Q79 -52 69 -34 C55 -5 24 -19 15 -1 Q-7 21 -51 9', ['#955775','#713d5c','#532a47'][i]);x.restore();
  }
  x.translate(-40,1+wave*1.6);x.rotate(kick*.48);
  path('M-21 -15 Q-3 -54 35 -28 L42 -3 L20 26 L15 16 L2 36 L-6 24 L-16 28 L-27 8 Z','#412039');
  path('M-6 -18 Q-55 2 -85 -71 Q-62 9 -6 -14 M-13 -9 Q-55 12 -90 -31 Q-57 17 -13 -6','#fff1cf');
  blob(-17,1,1.9,'#ffdf8b');
  x.restore();
  if(h>0){
    x.save(); x.translate(px,py-85*s); x.globalAlpha=h*h;
    for(let i=0;i<18;i++){x.rotate(2.4);const r=(mood+1)*s*(9+i%7);path('M0 -3 L'+r+' 0 L0 3 Z','#ffe4a3');}
    x.restore();
  }
}
function lines(){
  if(v.ring==null)return;
  const a=X(side(v.aim,v.ring,-1)),b=X(side(v.aim,v.ring,1)),y=GY();
  x.save();x.strokeStyle='#fff1c5';x.lineWidth=2;
  x.shadowColor='#ffbc5e';x.shadowBlur=9;
  x.beginPath();x.ellipse((a+b)/2,y,(b-a)/2,Math.min(26,(b-a)*.14),0,0,7);x.stroke();
  for(const [px,m] of [[a,1],[b,-1]]){
    x.save();x.translate(px,y);x.scale(m,1);
    x.beginPath();x.moveTo(0,0);x.lineTo(0,-74);x.stroke();
    for(const dx of [-11,-19]){
      x.beginPath();x.moveTo(dx,-50);x.lineTo(dx+6,-44);x.lineTo(dx,-38);x.stroke();
    }
    x.restore();
  }
  x.restore();
}
function draw(t) {
  raf = 0;
  const dt = Math.min(50, t - last || 16); last = t; now = t;
  const gy = GY(), ny = near();
  x.clearRect(0, 0, W, H);
  if (at.hidden) return;
  x.save();
  if (v.shake > .3) x.translate((Math.random() - .5) * v.shake, (Math.random() - .5) * v.shake);
  v.shake *= Math.pow(.9, dt / 16);
  if (v.kick) { v.kick = v.kick < .4 ? 0 : v.kick * Math.pow(.84, dt / 16); ride(); }
  x.translate(0, v.kick);
  // Ground: darker near you, paler with distance, with lines that run away from the slider's numbers.
  const land = x.createLinearGradient(0, gy, 0, ny); land.addColorStop(0, '#955975'); land.addColorStop(1, '#502e49');
  x.fillStyle = land; x.fillRect(-30, gy, W + 60, ny - gy + 1);
  if (cam > 0) {
    x.save(); x.globalAlpha = cam; x.strokeStyle = '#f0afc02b'; x.lineWidth = 2; x.beginPath();
    for (const [n] of TICKS) { x.moveTo(X(along(n)), gy); x.lineTo(Xn(along(n)), ny); }
    for (const k of [.16, .42]) { x.moveTo(-30, gy + (ny - gy) * k); x.lineTo(W + 30, gy + (ny - gy) * k); }
    x.stroke(); x.restore();
  }
  x.fillStyle = ink; x.fillRect(-30, ny, W + 60, H);
  const guide = (t, c, w) => { x.strokeStyle = c; x.lineWidth = w; x.beginPath(); x.moveTo(X(t), gy); x.lineTo(Xn(t), ny + 5); x.stroke(); };
  const mine = v.crater ?? (v.aim != null ? along(v.aim) : null);
  if (mine != null) guide(mine, '#ff7a5c', 3);
  const tall = Math.max(.6, Math.min(1.6, (field() - depth() - 96) / 190)), s = mix(.36, Math.min(tall,W/570+.12));
  
  if (v.foe != null) {
    x.save(); x.beginPath(); x.rect(-30, -200, W + 60, gy + 234); x.clip(); x.fillStyle = '#0003'; x.beginPath(); x.ellipse(X(v.foe), gy + 4, 62 * s, 9 * s, 0, 0, 7); x.fill();
    foe(X(v.foe), gy + 2, s, v.mood, Math.max(0, v.hurt)); x.restore();
    guide(v.foe, '#ffdfa2', 5);
    const fx = Xn(v.foe), end = fx > W - 100, word = v.count < 10 ? 'Under 10' : v.count.toLocaleString('en-US');
    x.fillStyle = '#ffdfa2'; x.fillRect(fx - 2.5, ny, 5, 24);
    x.font = '600 16px Fredoka,Arial'; x.textAlign = end ? 'right' : 'left'; x.fillStyle = '#ffe3b0'; x.fillText(word, fx + (end ? -9 : 9), ny + 20);
  }
  x.font = '500 14px Fredoka,Arial'; x.fillStyle = '#ffe3b0';
  for (const [n, word] of TICKS) { x.textAlign = n === 10 ? 'left' : 'center'; x.fillText(word, n === 10 ? Xn(0) - 22 : Xn(along(n)), ny + mix(at.ticks, 46)); }
  if (v.crater != null) { x.fillStyle = '#39192d'; x.beginPath(); x.ellipse(X(v.crater), gy + 6, 24, 6, 0, 0, 7); x.fill(); }
  if (v.crater != null) {
    const a=X(v.crater);
    blob(a,gy,8,'#fff0d8');blob(a,gy,5,'#e55251');
    if (v.foe!=null && cam===1) {
      const b=X(v.foe),m=Math.sign(b-a);
      x.strokeStyle='#ffecce';x.lineWidth=2;x.beginPath();x.moveTo(a,gy+17);x.lineTo(b,gy+17);
      if(Math.abs(a-b)>12){x.lineTo(b-7*m,gy+11);x.moveTo(b,gy+17);x.lineTo(b-7*m,gy+23);}
      x.stroke();
      x.font='600 14px Fredoka,Arial';x.textAlign='center';x.fillStyle='#fff4df';
      x.fillText('You · '+v.aim.toLocaleString('en-US'),a,gy+39);
    }
  }
  if (v.range) { x.fillStyle = '#ee6258'; x.fillRect(X(v.range[0]), gy - 3, X(v.range[1]) - X(v.range[0]), 6); }
  // Fog: inside the ring it stays, outside it has cleared.
  if (v.fog > 0) {
    const f = mix(at.fog / 92, 1.3), step = 30 * f;
    x.save(); x.globalAlpha = v.fog; x.beginPath();
    if (v.ring != null) { const a = X(side(v.aim, v.ring, -1)); x.rect(a, -30, X(side(v.aim, v.ring, 1)) - a, gy + 30); } else x.rect(-30, -30, W + 60, gy + 30);
    x.clip();
    const haze=x.createLinearGradient(0,gy-120*f,0,gy);
    haze.addColorStop(0,'#ffdcc800');haze.addColorStop(1,'#ffddd6ed');
    x.fillStyle=haze;x.fillRect(0,gy-120*f,W,120*f);
    for(let i=0;i<36;i++)blob((i*W/36+now*.009)%W,gy-(10+i*19%82)*f,1.3,'#fff3d888');
    x.restore();
  }
  if (v.aim != null && v.crater == null && cam < 1) { x.globalAlpha = 1 - cam; x.fillStyle = '#ee6258'; x.fillRect(X(mine) - 1.5, gy - at.fog + 12, 3, at.fog - 12); x.globalAlpha = 1; }
  if (v.ring != null) lines();
  if (v.aim != null && v.crater == null) {
    const k = mix(Math.min(1, at.fog / 62), 1), px = X(along(v.aim)), b = Math.sin(now / 220) * 2;
    x.save(); x.globalAlpha = 1; x.translate(px, gy); x.scale(k, k); x.strokeStyle = '#ee6258'; x.lineWidth = 5; x.beginPath(); x.arc(0, -40, 17 + b, 0, 7);
    x.moveTo(0, -66); x.lineTo(0, -47); x.moveTo(0, -33); x.lineTo(0, 0); x.moveTo(-28, -40); x.lineTo(-8, -40); x.moveTo(8, -40); x.lineTo(28, -40); x.stroke(); x.restore();
  }
  if (v.smoke > 0 && v.path) {
    // Smoke: wide by you, thin in the distance.
    x.save(); x.fillStyle = '#fff4df';
    for (let k = 0, end = v.missile ?? 1; k <= end; k += .0035 + k * .02) { const [a, b, c] = v.path(k); x.globalAlpha = v.smoke * Math.min(.8, .3 + k); x.beginPath(); x.arc(a + Math.sin(k * 90) * 3 * c, b, (6 + 4 * (end - k)) * c ** .85, 0, 7); x.fill(); }
    x.restore();
    if (v.missile == null) v.smoke -= dt / 420;
  }
  if (v.missile != null) {
    const [a, b, c] = v.path(v.missile), [d, e] = v.path(Math.min(1, v.missile + .012)), [f, g] = v.path(Math.max(0, v.missile - .012)), k = v.missile, behind = Math.max(0, 1 - k * 1.7);
    x.save(); x.translate(a, b); x.rotate(Math.atan2(e - g, d - f)); x.scale(c * (1 - behind * .45), c);
    // Fins, body, nose. Early on you see it from behind, so it's short and the engine shows.
    x.fillStyle = '#ee6258'; x.beginPath(); x.moveTo(-6, -7); x.lineTo(-23, -18); x.lineTo(-19, 0); x.lineTo(-23, 18); x.lineTo(-6, 7); x.fill();
    x.fillStyle = ink; x.beginPath(); x.moveTo(24, 0); x.quadraticCurveTo(12, -10, -16, -9); x.lineTo(-16, 9); x.quadraticCurveTo(12, 10, 24, 0); x.fill();
    x.fillStyle = '#ee6258'; x.beginPath(); x.moveTo(24, 0); x.quadraticCurveTo(18, -5, 11, -6.6); x.lineTo(11, 6.6); x.quadraticCurveTo(18, 5, 24, 0); x.fill();
    x.fillStyle = '#ee6258'; x.fillRect(-21, -2, 15, 4);
    for (const [q, w] of [['#47434f', 9], ['#ff9f2e', 6.5], ['#fff4df', 3.6]]) { x.fillStyle = q; x.beginPath(); x.ellipse(-16 - behind * 1.5, 0, (.25 + behind * .75) * w, w, 0, 0, 7); x.fill(); }
    x.restore();
  }
  // Every guess is a dot, stacked where it landed.
  if (v.marksUp > 0 && cam < .1) { const gap = mix(Math.min(8, at.fog / Math.max(1, v.most)), Math.min(9, 110 / Math.max(1, v.most))); for (const m of v.marks) { const px = X(m.t), py = gy - 6 - m.n * gap * v.marksUp; blob(px, py, 5, '#fff4df'); blob(px, py, 3.6, m.me ? '#ee6258' : ink); } }
  v.bits = v.bits.filter(b => b.life > 0);
  for (const b of v.bits) { b.x += b.vx * dt; b.y += b.vy * dt; b.vy += .0011 * dt; b.life -= dt; blob(b.x, b.y, Math.max(0, b.r * Math.min(1, b.life / 300)), b.c); }
  if (v.flash > 0) { x.globalAlpha = Math.min(1, v.flash); x.fillStyle = '#fff'; x.fillRect(-30, -30, W + 60, H + 60); x.globalAlpha = 1; v.flash -= dt / 260; }
  if (v.hurt > 0) v.hurt -= dt / (v.mood === 5 ? 1500 : 900);
  x.restore();
  if (busy || v.kick || v.smoke > 0 && v.path || v.shake > .3 || v.flash > 0 || v.hurt > 0 || v.bits.length || !calm.matches && t < lively) kick();
}
function kick() { if (!raf) raf = requestAnimationFrame(draw); }
// Fog drifts and the kaiju breathes for a while after something happens, then the loop stops so it doesn't drain a laptop.
function stir(ms) { lively = Math.max(lively, performance.now() + ms); kick(); }
function burst(px, n, p, cols) {
  if (calm.matches) return;
  for (let i = 0; i < n; i++) { const a = -Math.PI * Math.random(), s = (.15 + Math.random() * .55) * p; v.bits.push({ x: px, y: GY() - 14, vx: Math.cos(a) * s, vy: Math.sin(a) * s - .1 * p, r: 3 + Math.random() * 7 * p, life: 500 + Math.random() * 900 * p, c: cols[i % cols.length] }); }
}

/* ---------- The strike ---------- */
const wait = (ms, step) => new Promise(ok => {
  const t0 = performance.now(), mine = token, f = t => {
    if (mine !== token) return ok();
    const k = quiet() ? 1 : Math.max(0, Math.min(1, (t - t0) / ms));
    step?.(k); kick(); k < 1 ? requestAnimationFrame(f) : ok();
  };
  requestAnimationFrame(f);
});
const smooth = k => k < .5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2;
async function camera(to, ms = 380) { const from = cam; if (from !== to) await wait(ms, k => { cam = from + (to - from) * smooth(k); ride(); }); }
// guess and count are places on the line, 0 to 1. level is 0 to 5, off how many times off. say(points, name) shows the damage so far.
async function fire({ guess, count, level, off, say, hit }) {
  busy = true; skip = false;
  const mine = ++token, gone = () => mine !== token, tx = along(guess), stops = tiers.map((_, i) => i < 5 ? line(i + 1) : 0);
  v = { ...fresh(), aim: guess, smoke: 1 };
  // The missile leaves from your hands: bottom middle, right by the camera, whatever the aim. It flies at a steady speed away
  // from you, so on screen it starts huge and fast and ends small and slow. Gives x, y and size.
  const START = .075;
  v.path = k => {
    const z = START + (1 - START) * k, fy = H - at.ground - depth(), top = at.top + 34, x1 = W / 2 + (at.wide[0] + tx * (at.wide[1] - at.wide[0]) - W / 2) * FAR, rise = 1 - (1 - k) ** 2.2;
    const y = H + 60 + (fy - H - 60) * Math.min(1, k * 1.0 / z) - Math.sin(Math.PI * Math.min(1, rise)) * (fy - top) * .82;
    return [W / 2 + (x1 - W / 2) * k ** 1.35 / z, y, .62 / z * Math.min(1, .62 + W / 2600)];
  };
  if (!quiet()) { boom(.55); hiss(.32, 3200, 300, .28); tone(1250, .85, { to: 520, type: 'sine', vol: .13, attack: .03, at: .04 }); v.kick = 16; }
  // 1. The launch kicks, the box lifts away and the missile flies, all at once.
  await Promise.all([camera(1), wait(860, k => v.missile = k)]);
  if (gone()) return;
  v.missile = null; v.crater = tx;
  if (!quiet()) { boom(.3); v.shake = 8; burst(X(tx), 14, .6, [ink, '#fff4df', LOOK.near]); }
  // 2. The ring closes in. The longer it finds nothing, the closer the kaiju must be.
  const g = Math.max(guess, 10), edge = Math.log(Math.max(250000 / g, g / 2)) + .3, mineR = Math.log(off); v.ring = edge;
  await wait(420, k => v.lines = k);
  let from = edge;
  for (let i = 0; i <= level; i++) {
    const last = i === level, to = last ? Math.min(mineR, from) : stops[i], start = from;
    if (from <= stops[i] && !last) continue;
    if (!skip) say(tiers[5 - i].points);
    if (!quiet()) tone(N[2 + i * 2], .22, { vol: .14 + .03 * i });
    const ms = last && i < 5 ? 700 + 300 * (start - to) / (start - stops[i] || 1) : 420 + i * 70;
    if (!quiet()) tone(N[1 + i * 2], ms / 1000 + .05, { to: N[3 + i * 2], type: 'sawtooth', vol: .035 + .01 * i, attack: .05 });
    await wait(ms, k => v.ring = start + (to - start) * (i === 5 ? k * k : last ? 1 - (1 - k) ** 3 : 1 - (1 - k) * (1 - k)));
    if (gone()) return;
    from = to;
    if (!last) await wait([90, 140, 220, 360, 620][i]);
    if (gone()) return;
  }
  if (level === 5) await wait(450);
  if (gone()) return;
  // 3. Impact.
  const p = level / 5;
  if (ac && !muted) HIT[level]();
  Object.assign(v, { ring: null, fog: 0, lines: 1, foe: along(count), count, hurt: 1, mood: level });
  if (!calm.matches) { v.shake = skip ? 0 : 4 + p * p * 34; v.flash = level === 5 ? .5 : p * .25; burst(X(v.foe), 10 + level * level * 5, .5 + p * .9, level === 5 ? ['#fff', '#ffe3b0', '#ee6258', '#17a398'] : ['#fff4df', '#ee6258', ink]); }
  v.marks = [{ t: tx, n: 0, me: true }]; v.marksUp = 1; v.most = 1;
  busy = false; cam = 1; ride(); stir(20000);
  hit();
}
return {
  wake, mute, stir, size, fire,
  setup(o) { tiers = o.tiers; along = o.along; muted = o.muted; },
  place(o) { Object.assign(at, o); ride(); scenery(); kick(); },
  get busy() { return busy; },
  skip() { skip = true; },
  tick(n) { tone(N[2] * (1 + along(n) * 2), .05, { vol: .06 }); },
  aim(n) { v.aim = n; stir(1500); },
  // Straight to a still picture: aiming, or a finished game.
  aiming(n, move) { token++; busy = false; v = { ...fresh(), aim: n }; stir(1500); return move ? camera(0) : (cam = 0, ride()); },
  done({ from, to = from, count, level }) { token++; busy = false; const mid = (along(from) + along(to)) / 2; v = { ...fresh(), fog: 0, aim: from, crater: mid, range: to > from ? [along(from), along(to)] : null, lines: to > from ? 0 : 1, foe: along(count), count, mood: level, marks: [{ t: mid, n: 0, me: true }], marksUp: 1, most: 1 }; stir(8000); },
  view(open, move) { if (move && !calm.matches) { stir(1000); return camera(open ? 1 : 0); } cam = open ? 1 : 0; ride(); kick(); },
  // Other guesses: places on the line. Yours is already there.
  marks(list) {
    const h = {}, me = v.marks.find(m => m.me); if (!me) return;
    v.marks = [...list.map(t => ({ t })), me].map(m => { const k = Math.round(m.t * 60); h[k] = (h[k] ?? -1) + 1; return { ...m, n: h[k] }; });
    v.most = Math.max(...Object.values(h)) + 1;
    const mine = token; wait(500, k => { if (mine === token) v.marksUp = k; });
  },
  // For a run of games against one kaiju: its health, 0 to 1, and how it looks. blow makes it flinch.
  kaiju(o) { if (o.health != null) health = o.health; if (o.mood != null) v.mood = o.mood; if (o.blow) v.hurt = 1; stir(1500); },
};
})();
