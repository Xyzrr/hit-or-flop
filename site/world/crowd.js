// The big crowds, drawn by the graphics card so tens of thousands of people can move at once.
// Nobody is stored. Each person's place, clothes and step come from their number, so a frame costs one draw call.
export const Crowd = (() => {
  const cv = document.getElementById('crowd'),
    MAXN = 250000;
  let gl = null,
    U = {},
    W = 0,
    H = 0,
    d = 1,
    dirty = false,
    keep = 1,
    slow = 0,
    seen = 0,
    prev = 0;
  const vs = `#version 300 es
precision highp float;precision highp int;
uniform vec2 res;uniform float n,w,g,band,door,span,step,travel,t,hop,mode,xl,xr,mid,dpr,seed,near,cols,pitch,age,gate;out vec3 coat,skin,hair;flat out float hat;out float px;
float h(uint x){x^=x>>16u;x*=0x7feb352du;x^=x>>15u;x*=0x846ca68bu;x^=x>>16u;return float(x>>8u)/16777216.;}
void main(){uint i=uint(gl_VertexID),s=uint(seed)*7919u;float a=h(i*3u+1u+s),b=h(i*3u+2u+s),c=h(i*3u+3u+s),r=(float(i)+.5)/n,x,y;bool on=true;
 if(mode<.5){float D=span*((i==uint(n)-1u?1.:a)-step);x=door-D;float f=smoothstep(-.02,1.,D/min(door*.4,170.));y=g+w*.25+r*band*mix(.12,1.,f);on=on&&D>0.&&x>-w;}
 else {
   float row=floor(float(i)/cols), col=mod(float(i),cols);
   x=xl+(col+mod(row,2.)*.5+(a-.5)*.4)*pitch;
   float e=abs(x-mid), dist=abs(e-gate);
   float width=(min(dist,mid-gate-xl)+min(dist,xr-mid-gate)+2.*min(dist,gate))/(xr-xl);
   float order=width*.3+row/ceil(n/cols)*.7+(c-.5)*.06;
   float phase=clamp((age-.42*order)/.54,0.,1.);
   on=order<=near && phase>0.;
   float remaining=pow(1.-phase,3.);
   x+=sign(x-mid)*(gate-e)*remaining;
   y=g+w*(.25+row*.5*(1.-remaining)+b*.14)-sin(3.141593*phase)*min(36.,w*1.6);
 }
 float z=w*(.96+.08*r);y-=abs(sin(t*(9.+3.*c)+a*40.))*z*hop;
 vec2 p=vec2(x,y-z*.75)*dpr/res*2.-1.;gl_Position=on?vec4(p.x,-p.y,0,1):vec4(9,9,9,1);gl_PointSize=max(1.5,z*1.5*dpr);px=z*dpr;
 vec3 C[8]=vec3[8](vec3(.851,.169,.227),vec3(.114,.392,.439),vec3(1,.812,.247),vec3(.941,.553,.627),vec3(.40,.12,.36),vec3(1,.945,.902),vec3(.561,.878,.918),vec3(.725,.471,.435));vec3 S[4]=vec3[4](vec3(.953,.78,.643),vec3(.725,.471,.435),vec3(.486,.29,.22),vec3(.89,.647,.494));vec3 K[4]=vec3[4](vec3(.165,.039,.125),vec3(.478,.231,.133),vec3(.886,.627,.227),vec3(.29,.067,.251));
 coat=C[int(c*7.99)]*mix(.72,1.,r);skin=S[int(fract(c*37.)*3.99)]*mix(.8,1.,r);hair=K[int(fract(c*91.)*3.99)];hat=step_(fract(c*53.));}`.replace(
    'step_(fract(c*53.))',
    'fract(c*53.)<.2?1.:0.',
  );
  const fs = `#version 300 es
precision highp float;in vec3 coat,skin,hair;flat in float hat;in float px;out vec4 o;
float cap(vec2 p,float w,float a,float b,float r){vec2 q=abs(vec2(p.x,p.y-(a+b)*.5))-vec2(w-r,(b-a)*.5-r);return length(max(q,0.))+min(max(q.x,q.y),0.)-r;}
void main(){vec2 p=vec2((gl_PointCoord.x-.5)*30.,gl_PointCoord.y*30.);float e=clamp(20./px,.4,2.6);vec4 q=vec4(0);
 #define P(D,C){float k=clamp(.5-(D)/e,0.,1.);q=mix(q,vec4(C,1),k);}
 P(max(abs(abs(p.x)-2.1)-1.4,abs(p.y-26.)-4.),vec3(.196,.063,.165))
 P(cap(p,6.,11.,25.,5.),coat) P(length(p-vec2(0,7))-4.6,skin) P(max(length(p-vec2(0,6.2))-4.9,p.y-6.2),hair) if(hat>.5)P(max(abs(p.x)-7.,abs(p.y-6.)-1.),hair)
 if(q.a<.03)discard;o=vec4(q.rgb*q.a,q.a);}`;
  function init() {
    try {
      gl = cv.getContext('webgl2', { alpha: true, antialias: false, premultipliedAlpha: true });
      if (!gl) return;
      const p = gl.createProgram();
      for (const [k, s] of [
        [gl.VERTEX_SHADER, vs],
        [gl.FRAGMENT_SHADER, fs],
      ]) {
        const x = gl.createShader(k);
        gl.shaderSource(x, s);
        gl.compileShader(x);
        if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(x));
        gl.attachShader(p, x);
      }
      gl.linkProgram(p);
      if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(p));
      gl.useProgram(p);
      for (const u of [
        'res',
        'n',
        'w',
        'g',
        'band',
        'door',
        'span',
        'step',
        'travel',
        't',
        'hop',
        'mode',
        'xl',
        'xr',
        'mid',
        'dpr',
        'seed',
        'near',
        'cols',
        'pitch',
        'age',
        'gate',
      ])
        U[u] = gl.getUniformLocation(p, u);
      gl.bindVertexArray(gl.createVertexArray());
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    } catch (e) {
      console.warn('crowd', e.message);
      gl = null;
    }
  }
  init();
  cv.addEventListener('webglcontextlost', e => {
    e.preventDefault();
    gl = null;
  });
  cv.addEventListener('webglcontextrestored', () => {
    init();
    size();
  });
  function size() {
    W = innerWidth;
    H = innerHeight;
    d = Math.min(devicePixelRatio || 1, keep < 1 ? 1 : 2);
    cv.width = Math.round(W * d);
    cv.height = Math.round(H * d);
    if (gl) gl.viewport(0, 0, cv.width, cv.height);
  }
  // Call begin() each frame, then draw() for each group. A device that can't keep up loses sharpness, never people. A full floor is about 30,000.
  function begin(t, busy) {
    if (!gl) return;
    if (dirty) {
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      dirty = false;
    }
    if (busy && seen && t - prev < 200) {
      slow += ((t - prev > 30 ? 1 : 0) - slow) * 0.08;
      if (slow > 0.6 && ++seen > 24 && keep === 1 && d > 1) {
        keep = 0.75;
        size();
      }
    } else if (!busy) slow = 0;
    if (busy && !seen) seen = 1;
    prev = t;
  }
  function draw(o) {
    if (!gl || !(o.n > 0)) return;
    const n = Math.min(MAXN, Math.round(o.n));
    dirty = true;
    gl.uniform2f(U.res, cv.width, cv.height);
    const v = { n, span: 0, step: 0, travel: 1, hop: 0, xl: 0, xr: 1, mid: 0, seed: 0, ...o, n, dpr: d };
    for (const k in v) if (U[k] && k !== 'res') gl.uniform1f(U[k], v[k]);
    gl.drawArrays(gl.POINTS, 0, n);
  }
  return {
    get on() {
      return !!gl;
    },
    size,
    begin,
    draw,
  };
})();
