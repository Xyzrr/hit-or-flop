// Every sound is made in code. Nothing plays until the player clicks.
export const Sound = (() => {
  let ac = null,
    out = null,
    noise = null,
    muted = false,
    motor = null;
  try {
    muted = localStorage.forecasterMuted === '1';
  } catch {}
  function wake() {
    try {
      if (!ac) {
        ac = new AudioContext();
        const k = ac.createDynamicsCompressor();
        k.threshold.value = -14;
        out = ac.createGain();
        out.gain.value = muted ? 0 : 0.85;
        out.connect(k).connect(ac.destination);
        noise = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
        const d = noise.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      ac.resume();
    } catch {
      ac = null;
    }
  }
  const go = f => {
    if (ac)
      try {
        f(ac.currentTime + 0.005);
      } catch {}
  };
  const env = (t, a, d, v) => {
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(v, t + a);
    g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
    g.connect(out);
    return g;
  };
  const osc = (t, type, f0, f1, d, v, a = 0.004) => {
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    o.connect(env(t, a, d, v));
    o.start(t);
    o.stop(t + a + d + 0.05);
  };
  const nz = (t, type, f0, f1, q, d, v, a = 0.003) => {
    const n = ac.createBufferSource(),
      f = ac.createBiquadFilter();
    n.buffer = noise;
    n.loop = true;
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    f.frequency.exponentialRampToValueAtTime(f1, t + a + d);
    n.connect(f).connect(env(t, a, d, v));
    n.start(t, Math.random());
    n.stop(t + a + d + 0.05);
  };
  const bell = (t, f, v = 0.35, d = 1.4) => {
    osc(t, 'sine', f, f * 0.999, d, v);
    osc(t, 'sine', f * 2.76, f * 2.75, d * 0.4, v * 0.35);
    osc(t, 'triangle', f * 5.4, f * 5.3, 0.08, v * 0.2);
  };
  const brass = (t, f, d, v = 0.2) => {
    for (const k of [1, 1.004]) {
      const o = ac.createOscillator(),
        l = ac.createBiquadFilter();
      o.type = 'sawtooth';
      o.frequency.value = f * k;
      l.type = 'lowpass';
      l.Q.value = 1;
      l.frequency.setValueAtTime(f * 1.5, t);
      l.frequency.linearRampToValueAtTime(f * 5, t + 0.06);
      l.frequency.linearRampToValueAtTime(f * 2.5, t + d);
      o.connect(l).connect(env(t, 0.02, d, v));
      o.start(t);
      o.stop(t + d + 0.1);
    }
  };
  const coin = t => {
    osc(t, 'square', 988, 988, 0.06, 0.07);
    osc(t + 0.07, 'square', 1319, 1319, 0.3, 0.07);
  };
  const clap = (t, n, len, v) => {
    for (let i = 0; i < n; i++) nz(t + Math.random() ** 0.7 * len, 'bandpass', 900 + Math.random() * 1400, 800, 1.4, 0.05, v);
  };
  return {
    wake,
    get muted() {
      return muted;
    },
    mute() {
      muted = !muted;
      if (out) out.gain.value = muted ? 0 : 0.85;
      try {
        localStorage.forecasterMuted = muted ? '1' : '0';
      } catch {}
      return muted;
    },
    tick: p =>
      go(t => {
        osc(t, 'triangle', 300 + p * 620, 260 + p * 560, 0.05, 0.28);
        nz(t, 'bandpass', 2400, 1600, 4, 0.025, 0.2);
      }),
    ovation: rank => go(t => {
      if (rank === 1) {
        for (const delay of [.28, .65, 1.1]) nz(t + delay, 'bandpass', 1500, 640, 1, .12, .39);
      }
      if (rank < 2) return;
      const length = rank >= 5 ? 1.9 : 1.2;
      clap(t + .13, [0, 0, 19, 52, 90, 135, 180][rank], length, .21);
      if (rank >= 3) bell(t + .08, 880, .22);
      if (rank >= 4) {
        nz(t + .12, 'bandpass', 750, 1450, 1.3, length, .18, .45);
        for (let i = 0; i < rank - 3; i++) {
          const start = t + .2 + i * .32;
          osc(start, 'sine', 720 + i * 85, 1540, .54, .046, .16);
          nz(start, 'lowpass', 1200, 60, 1, .45, .65);
        }
      }
    }),
    stamp: () =>
      go(t => {
        nz(t, 'lowpass', 1400, 120, 0.7, 0.16, 1.1);
        osc(t, 'sine', 150, 42, 0.24, 1);
        nz(t + 0.16, 'bandpass', 2600, 1200, 3, 0.07, 0.12);
      }),
    paper: () => go(t => nz(t, 'bandpass', 900, 3800, 0.8, 0.22, 0.3, 0.05)),
    start: () =>
      go(t => {
        bell(t, 1175, 0.3);
        bell(t + 0.16, 1568, 0.3);
      }),
    doors: () =>
      go(t => {
        bell(t, 1047, 0.28, 0.9);
        nz(t + 0.18, 'bandpass', 500, 240, 2, 0.34, 0.35, 0.08);
        osc(t + 0.55, 'sine', 110, 48, 0.16, 0.7);
      }),
    motorOn: () =>
      go(() => {
        Sound.motorOff();
        const n = ac.createBufferSource(),
          l = ac.createBiquadFilter(),
          g = ac.createGain(),
          n2 = ac.createBiquadFilter();
        n.buffer = noise;
        n.loop = true;
        l.type = 'bandpass';
        l.Q.value = 0.9;
        l.frequency.value = 480;
        n2.type = 'lowpass';
        n2.frequency.value = 1500;
        g.gain.value = 0.0001;
        n.connect(l).connect(n2).connect(g).connect(out);
        n.start();
        motor = { g, n, l };
      }),
    motor: v => {
      if (motor && ac) {
        const t = ac.currentTime;
        motor.g.gain.setTargetAtTime(0.05 + v * 0.5, t, 0.09);
        motor.l.frequency.setTargetAtTime(420 + v * 620 + Math.sin(t * 9) * 60, t, 0.08);
      }
    },
    motorOff: () => {
      if (motor && ac) {
        const m = motor,
          t = ac.currentTime;
        motor = null;
        m.g.gain.setTargetAtTime(0.0001, t, 0.12);
        m.n.stop(t + 0.9);
      }
    },
    count: p =>
      go(t => {
        osc(t, 'square', 420 + p * 900, 420 + p * 900, 0.035, 0.075);
        osc(t, 'triangle', 840 + p * 1800, 840 + p * 1800, 0.05, 0.1);
      }),
    hush: () =>
      go(t => {
        nz(t, 'highpass', 5200, 2600, 0.6, 0.32, 0.16, 0.05);
        osc(t, 'sine', 190, 120, 0.3, 0.12, 0.03);
      }),
    surge: () =>
      go(t => {
        clap(t, 9, 0.3, 0.14);
        nz(t, 'bandpass', 500, 1500, 1, 0.35, 0.35, 0.05);
      }),
    walk: n =>
      go(t => {
        const m = Math.min(34, 3 + Math.round(Math.log2(n + 1) * 2.4));
        for (let i = 0; i < m; i++)
          nz(t + 0.25 + (i / m) * 1.05 + Math.random() * 0.05, 'lowpass', 340 + Math.random() * 160, 140, 1, 0.05, 0.1 + (0.3 * i) / m);
      }),
    cricket: () =>
      go(t => {
        for (const k of [0, 0.42]) for (let i = 0; i < 3; i++) osc(t + k + i * 0.055, 'sine', 4300, 4250, 0.025, 0.05);
      }),
    bell: () => go(t => bell(t, 880, 0.22, 0.9)),
    burst: () =>
      go(t => {
        nz(t, 'lowpass', 2200, 90, 0.7, 0.6, 1.1);
        osc(t, 'sine', 120, 34, 0.5, 1);
        for (let i = 0; i < 7; i++) nz(t + 0.1 + Math.random() * 0.5, 'bandpass', 500 + Math.random() * 900, 300, 4, 0.06, 0.4);
      }),
    ding: () =>
      go(t => {
        bell(t, 1175, 0.36);
        bell(t + 0.18, 1568, 0.36);
      }),
    heart: v =>
      go(t => {
        osc(t, 'sine', 72, 40, 0.13, v);
        osc(t + 0.17, 'sine', 62, 36, 0.15, v * 0.8);
      }),
    whoosh: () =>
      go(t => {
        nz(t, 'bandpass', 500, 2600, 1.1, 0.4, 0.5, 0.07);
        osc(t + 0.05, 'sine', 420, 1000, 0.28, 0.09, 0.05);
      }),
    // Six landings, worst to best.
    land: [
      // The power cuts out, then a loose shutter hits the ground.
      () =>
        go(t => {
          nz(t, 'lowpass', 2400, 120, 1, 0.23, 0.65);
          osc(t, 'sawtooth', 130, 28, 0.68, 0.2);
          osc(t + 0.64, 'sine', 94, 31, 0.38, 0.9);
          nz(t + 0.64, 'bandpass', 730, 160, 2, 0.22, 0.55);
          nz(t + 0.91, 'bandpass', 650, 180, 2, 0.11, 0.2);
        }),
      () => go(t => osc(t, 'triangle', 262, 165, 0.32, 0.26)),
      () => go(t => osc(t, 'sine', 294, 294, 0.16, 0.22)),
      () => go(t => {
        bell(t, 660, 0.22);
        bell(t + 0.12, 880, 0.2);
      }),
      () =>
        go(t => {
          bell(t, 1175, 0.36);
          [392, 523, 659].forEach((f, i) => brass(t + 0.2 + i * 0.13, f, 0.14, 0.13));
          brass(t + 0.62, 784, 0.7, 0.15);
          brass(t + 0.62, 523, 0.7, 0.11);
          clap(t + 0.6, 50, 1.6, 0.16);
          coin(t + 1.2);
        }),
      () =>
        go(t => {
          for (let i = 0; i < 3; i++) bell(t + i * 0.2, 1319, 0.36, 1);
          osc(t + 0.55, 'sine', 90, 30, 0.7, 1);
          [523, 523, 523, 698, 784].forEach((f, i) => brass(t + [0.65, 0.8, 0.95, 1.1, 1.45][i], f, [0.1, 0.1, 0.1, 0.3, 0.3][i], 0.15));
          for (const f of [523, 659, 784, 1047]) brass(t + 1.8, f, 1.7, 0.11);
          for (let i = 0; i < 9; i++) nz(t + 0.8 + i * 0.33, 'lowpass', 2200, 120, 0.7, 0.4, 0.4);
          clap(t + 0.8, 170, 3.4, 0.2);
          for (let i = 0; i < 8; i++) coin(t + 1.9 + i * 0.16);
        }),
    ],
  };
})();
