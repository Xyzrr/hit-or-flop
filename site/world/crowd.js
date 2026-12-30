import { COATS } from './people.js';

// The same guest positions as the canvas renderer, batched for tiny sprites.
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
  const points = new Float32Array(MAXN * 4), palette = new Map();
  let used = 0;
  const vs = `#version 300 es
precision highp float;precision highp int;
layout(location=0) in vec4 guest;
uniform vec2 res, offset;
uniform float w, scale;
out vec3 coat,skin,hair;flat out float hat;out float px;
void main(){
 int i=int(guest.z);
 uint rgb=uint(guest.w);
 coat=vec3(rgb>>16u,(rgb>>8u)&255u,rgb&255u)/255.;
 vec3 S[4]=vec3[4](vec3(.953,.78,.643),vec3(.725,.471,.435),vec3(.486,.29,.22),vec3(.89,.647,.494));
 vec3 K[4]=vec3[4](vec3(.165,.039,.125),vec3(.478,.231,.133),vec3(.886,.627,.227),vec3(.29,.067,.251));
 skin=S[(i*7+(i>>3))%4];hair=K[(i*5+(i>>2))%4];hat=i%5==0?1.:0.;
 vec2 p=((guest.xy-vec2(0,w*.75))*scale+offset)/res*2.-1.;
 gl_Position=vec4(p.x,-p.y,0,1);
 px=w*scale;gl_PointSize=px*1.5;
}`;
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
      for (const u of ['res', 'offset', 'w', 'scale']) U[u] = gl.getUniformLocation(p, u);
      gl.bindVertexArray(gl.createVertexArray());
      gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
      gl.enableVertexAttribArray(0);
      gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 0, 0);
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
  // Call begin() each frame, then add() per guest and flush() once. A device that can't keep up loses sharpness, never people. A full floor is about 30,000.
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
  function add(x, y, look, color = COATS[look % 8]) {
    if (used >= points.length) return;
    if (!palette.has(color)) palette.set(color, parseInt(color.slice(1), 16));
    points[used++] = x;
    points[used++] = y;
    points[used++] = look;
    points[used++] = palette.get(color);
  }
  function flush(w, transform) {
    if (!used) return;
    const ratio = d / Math.min(devicePixelRatio || 1, 2);
    dirty = true;
    gl.uniform2f(U.res, cv.width, cv.height);
    gl.uniform2f(U.offset, transform.e * ratio, transform.f * ratio);
    gl.uniform1f(U.scale, transform.a * ratio);
    gl.uniform1f(U.w, w);
    gl.bufferData(gl.ARRAY_BUFFER, points.subarray(0, used), gl.STREAM_DRAW);
    gl.drawArrays(gl.POINTS, 0, used / 4);
    used = 0;
  }
  return {
    get on() {
      return !!gl;
    },
    size,
    begin,
    add, flush,
  };
})();
