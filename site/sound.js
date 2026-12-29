// Every sound is made in code. Nothing plays until the player clicks.
const Snd=(()=>{
let ac=null,out=null,noise=null,muted=false,motor=null;try{muted=localStorage.forecasterMuted==='1'}catch{}
function wake(){try{if(!ac){ac=new AudioContext();const k=ac.createDynamicsCompressor();k.threshold.value=-14;out=ac.createGain();out.gain.value=muted?0:.85;out.connect(k).connect(ac.destination);
  noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}ac.resume()}catch{ac=null}}
const go=f=>{if(ac)try{f(ac.currentTime+.005)}catch{}};
const env=(t,a,d,v)=>{const g=ac.createGain();g.gain.setValueAtTime(.0001,t);g.gain.linearRampToValueAtTime(v,t+a);g.gain.exponentialRampToValueAtTime(.0001,t+a+d);g.connect(out);return g};
const osc=(t,type,f0,f1,d,v,a=.004)=>{const o=ac.createOscillator();o.type=type;o.frequency.setValueAtTime(f0,t);o.frequency.exponentialRampToValueAtTime(f1,t+a+d);o.connect(env(t,a,d,v));o.start(t);o.stop(t+a+d+.05)};
const nz=(t,type,f0,f1,q,d,v,a=.003)=>{const n=ac.createBufferSource(),f=ac.createBiquadFilter();n.buffer=noise;n.loop=true;f.type=type;f.Q.value=q;f.frequency.setValueAtTime(f0,t);f.frequency.exponentialRampToValueAtTime(f1,t+a+d);n.connect(f).connect(env(t,a,d,v));n.start(t,Math.random());n.stop(t+a+d+.05)};
const bell=(t,f,v=.35,d=1.4)=>{osc(t,'sine',f,f*.999,d,v);osc(t,'sine',f*2.76,f*2.75,d*.4,v*.35);osc(t,'triangle',f*5.4,f*5.3,.08,v*.2)};
const brass=(t,f,d,v=.2)=>{for(const k of[1,1.004]){const o=ac.createOscillator(),l=ac.createBiquadFilter();o.type='sawtooth';o.frequency.value=f*k;l.type='lowpass';l.Q.value=1;l.frequency.setValueAtTime(f*1.5,t);l.frequency.linearRampToValueAtTime(f*5,t+.06);l.frequency.linearRampToValueAtTime(f*2.5,t+d);o.connect(l).connect(env(t,.02,d,v));o.start(t);o.stop(t+d+.1)}};
const coin=t=>{osc(t,'square',988,988,.06,.07);osc(t+.07,'square',1319,1319,.3,.07)};
const clap=(t,n,len,v)=>{for(let i=0;i<n;i++)nz(t+Math.random()**.7*len,'bandpass',900+Math.random()*1400,800,1.4,.05,v)};
return{wake,get muted(){return muted},mute(){muted=!muted;if(out)out.gain.value=muted?0:.85;try{localStorage.forecasterMuted=muted?'1':'0'}catch{}return muted},
tick:p=>go(t=>{osc(t,'triangle',300+p*620,260+p*560,.05,.28);nz(t,'bandpass',2400,1600,4,.025,.2)}),
stamp:()=>go(t=>{nz(t,'lowpass',1400,120,.7,.16,1.1);osc(t,'sine',150,42,.24,1);nz(t+.16,'bandpass',2600,1200,3,.07,.12)}),
paper:()=>go(t=>nz(t,'bandpass',900,3800,.8,.22,.3,.05)),
start:()=>go(t=>{bell(t,1175,.3);bell(t+.16,1568,.3)}),
doors:()=>go(t=>{bell(t,1047,.28,.9);nz(t+.18,'bandpass',500,240,2,.34,.35,.08);osc(t+.55,'sine',110,48,.16,.7)}),
motorOn:()=>go(t=>{Snd.motorOff();const n=ac.createBufferSource(),l=ac.createBiquadFilter(),g=ac.createGain(),n2=ac.createBiquadFilter();n.buffer=noise;n.loop=true;l.type='bandpass';l.Q.value=.9;l.frequency.value=480;n2.type='lowpass';n2.frequency.value=1500;g.gain.value=.0001;n.connect(l).connect(n2).connect(g).connect(out);n.start();motor={g,n,l}}),
motor:v=>{if(motor&&ac){const t=ac.currentTime;motor.g.gain.setTargetAtTime(.05+v*.5,t,.09);motor.l.frequency.setTargetAtTime(420+v*620+Math.sin(t*9)*60,t,.08)}},
motorOff:()=>{if(motor&&ac){const m=motor,t=ac.currentTime;motor=null;m.g.gain.setTargetAtTime(.0001,t,.12);m.n.stop(t+.9)}},
floor:p=>go(t=>{osc(t,'square',420+p*900,420+p*900,.035,.075);osc(t,'triangle',840+p*1800,840+p*1800,.05,.1)}),
hush:()=>go(t=>{nz(t,'highpass',5200,2600,.6,.32,.16,.05);osc(t,'sine',190,120,.3,.12,.03)}),
surge:()=>go(t=>{clap(t,9,.3,.14);nz(t,'bandpass',500,1500,1,.35,.35,.05)}),
bus:()=>go(t=>{nz(t,'lowpass',260,120,1,.75,.5,.25);osc(t,'sawtooth',62,48,.8,.1,.2)}),
brake:()=>go(t=>{nz(t,'highpass',2600,4200,.8,.34,.2,.02);nz(t+.3,'bandpass',700,300,2,.12,.3)}),
pass:()=>go(t=>{nz(t,'bandpass',420,1100,.8,.3,.4,.3);nz(t+.55,'bandpass',900,220,.8,.6,.3,.02)}),
cricket:()=>go(t=>{for(const k of[0,.42])for(let i=0;i<3;i++)osc(t+k+i*.055,'sine',4300,4250,.025,.05)}),
bell:()=>go(t=>bell(t,880,.22,.9)),
burst:()=>go(t=>{nz(t,'lowpass',2200,90,.7,.6,1.1);osc(t,'sine',120,34,.5,1);for(let i=0;i<7;i++)nz(t+.1+Math.random()*.5,'bandpass',500+Math.random()*900,300,4,.06,.4);clap(t+.1,14,.6,.12)}),
lift:()=>go(t=>{for(let i=0;i<3;i++)osc(t+i*.28,'triangle',392*[1,1.25,1.5][i],392*[1,1.25,1.5][i],.2,.22);nz(t,'bandpass',300,700,2,1,.2,.2)}),
ding:()=>go(t=>{bell(t,1175,.36);bell(t+.18,1568,.36)}),
heart:v=>go(t=>{osc(t,'sine',72,40,.13,v);osc(t+.17,'sine',62,36,.15,v*.8)}),
whoosh:()=>go(t=>{nz(t,'bandpass',500,2600,1.1,.4,.5,.07);osc(t+.05,'sine',420,1000,.28,.09,.05)}),
// Six landings, worst to best.
land:[
()=>go(t=>{osc(t,'sine',130,38,.5,.8);[233,220,208].forEach((f,i)=>brass(t+.35+i*.3,f,.24,.13));brass(t+1.25,185,.9,.15);coin(t+2.2)}),
()=>go(t=>{osc(t,'sine',150,46,.32,.7);brass(t+.3,233,.26,.14);brass(t+.62,196,.6,.14);coin(t+1.3)}),
()=>go(t=>{bell(t,784,.3,.8);osc(t+.3,'triangle',392,392,.18,.3);osc(t+.5,'triangle',440,440,.3,.3);coin(t+.9)}),
()=>go(t=>{bell(t,988,.34);[523,659,784].forEach((f,i)=>osc(t+.22+i*.13,'triangle',f,f,.24,.32));coin(t+.75);clap(t+.5,14,.9,.12)}),
()=>go(t=>{bell(t,1175,.36);[392,523,659].forEach((f,i)=>brass(t+.2+i*.13,f,.14,.13));brass(t+.62,784,.7,.15);brass(t+.62,523,.7,.11);clap(t+.6,50,1.6,.16);coin(t+1.2)}),
()=>go(t=>{for(let i=0;i<3;i++)bell(t+i*.2,1319,.36,1);osc(t+.55,'sine',90,30,.7,1);[523,523,523,698,784].forEach((f,i)=>brass(t+[.65,.8,.95,1.1,1.45][i],f,[.1,.1,.1,.3,.3][i],.15));for(const f of[523,659,784,1047])brass(t+1.8,f,1.7,.11);for(let i=0;i<9;i++)nz(t+.8+i*.33,'lowpass',2200,120,.7,.4,.4);clap(t+.8,170,3.4,.2);for(let i=0;i<8;i++)coin(t+1.9+i*.16)})],
promo:()=>go(t=>{[392,494,587,784].forEach((f,i)=>brass(t+i*.12,f,i===3?.7:.1,.13));clap(t+.4,24,1,.12)}),
_ctx(c,o){ac=c;out=o;noise=ac.createBuffer(1,ac.sampleRate*2,ac.sampleRate);const d=noise.getChannelData(0);for(let i=0;i<d.length;i++)d[i]=Math.random()*2-1}};
})();
