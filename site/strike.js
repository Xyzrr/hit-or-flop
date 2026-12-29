// One six-game hunt, independent of filtering and browsing order.
const Strike = (() => {
  const get = id => document.getElementById(id);
  const dialog = get('strike'), canvas = get('battle'), ctx = canvas.getContext('2d');
  const harbor = new Image(), beast = new Image();
  harbor.src = 'harbor.webp';
  beast.src = 'beast.webp';
  const quiet = matchMedia('(prefers-reduced-motion: reduce)');
  const clamp = n => Math.max(0, Math.min(1, n));
  const hp = damage => Math.max(0, 400 - damage);
  const tiers = [['Direct hit', 100], ['Heavy hit', 75], ['Solid hit', 50], ['Graze', 30], ['Tremor', 15], ['Tremor', 5]];
  function score(last, pick, target) {
    const prior = last && last.turn < 6 ? last : { turn: 0, damage: 0 };
    const [name, points] = tiers[Math.min(5, Math.abs(target - pick))];
    return { turn: prior.turn + 1, damage: prior.damage + points, name, points, pick, target };
  }
  function status({ turn = 0, damage = 0 } = {}) {
    get('hunt').hidden = false;
    get('round').textContent = 'Kaiju  ·  ' + turn + ' / 6';
    get('hp').value = hp(damage);
    get('life').textContent = damage >= 400 ? 'Defeated' : hp(damage) + ' HP';
  }

  let audio;
  get('sound').onclick = () => {
    if (!window.AudioContext) return;
    audio ??= new AudioContext();
    audio.resume();
    const on = get('sound').ariaPressed !== 'true';
    get('sound').ariaPressed = String(on);
    get('sound').textContent = on ? 'Sound on' : 'Sound off';
    if (on) sweep(450, 900, .12);
  };
  function sweep(from, to, seconds) {
    if (!audio || get('sound').ariaPressed !== 'true') return;
    const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(from, now);
    osc.frequency.exponentialRampToValueAtTime(to, now + seconds);
    gain.gain.setValueAtTime(.17, now);
    gain.gain.exponentialRampToValueAtTime(.001, now + seconds);
    osc.connect(gain).connect(audio.destination);
    osc.start(); osc.stop(now + seconds);
  }

  let selected, landed, frame, started, result, skipped, finished, finishTime, resolveClose, label, actual;
  function start(range, last, pick) {
    selected = pick;
    landed = false;
    result = null;
    skipped = quiet.matches;
    finished = false;
    label = range;
    get('hud').append(get('hunt'));
    status(last?.turn === 6 ? undefined : last);
    get('impact').textContent = 'Target locked';
    get('distance').textContent = range + ' reviews';
    get('advance').textContent = 'Skip';
    dialog.showModal();
    started = performance.now();
    if (!skipped) sweep(90, 640, .7);
    tick(started);
  }
  function resolve(battle, count) {
    result = battle;
    actual = count.toLocaleString('en-US');
    finishTime = Math.max(started + 1000, performance.now()) + 270 + 120 * Math.abs(battle.target - battle.pick);
    return new Promise(done => {
      resolveClose = done;
      if (skipped) tick(performance.now());
    });
  }
  function close() {
    cancelAnimationFrame(frame);
    dialog.close();
    get('page').before(get('hunt'));
    resolveClose?.();
    resolveClose = null;
  }
  function advance() {
    if (finished) return close();
    skipped = true;
    cancelAnimationFrame(frame);
    if (result) tick(performance.now());
    else get('advance').textContent = 'Waiting…';
  }
  dialog.oncancel = e => { e.preventDefault(); advance(); };
  get('advance').onclick = advance;
  function tick(now) {
    const age = skipped ? 5000 : now - started;
    const hit = !result ? -Infinity : skipped ? 2000 : now - finishTime;
    if (!landed && age >= 920) {
      landed = true;
      if (!skipped) sweep(125, 38, .32);
      get('impact').textContent = 'Scanning the horizon…';
    }
    paint(age, hit);
    if (hit >= 0 && !finished) {
      finished = true;
      const { name, points, turn, damage, target, pick } = result;
      const d = target - pick, n = Math.abs(d);
      const offset = d ? n + ' step' + (n === 1 ? '' : 's') + (d > 0 ? ' too low →' : ' too high ←') : 'Right range';
      const ending = turn === 6 ? ' · ' + damage + ' total · Kaiju ' + (damage >= 400 ? 'defeated' : 'survived') : '';
      get('impact').textContent = name + ' · ' + points + ' damage';
      get('distance').textContent = label + ' guessed · ' + actual + ' reviews · ' + offset + ending;
      get('advance').textContent = 'See results';
      if (!skipped) sweep(180 + points * 3, 35, .35 + points / 130);
    }
    if (finished) {
      const damage = result.damage - Math.round(result.points * (1 - clamp(hit / 650)));
      status({ turn: result.turn, damage });
    }
    if (!skipped && hit < 1350) frame = requestAnimationFrame(tick);
  }
  addEventListener('resize', () => { if (dialog.open && finished) paint(5000, 2000); });
  beast.onload = harbor.onload = () => { if (dialog.open && finished) paint(5000, 2000); };

  const cream = '#ffe5ae', ink = '#30131d';
  function oval(x, y, rx, ry, fill) {
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, 2 * Math.PI);
    if (fill) { ctx.fillStyle = fill; ctx.fill(); }
    else ctx.stroke();
  }
  function rocket(x, y, angle, size) {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.scale(size, size);
    ctx.fillStyle = ink;
    ctx.strokeStyle = cream;
    ctx.lineWidth = .035;
    const body = new Path2D('M0 -1 Q.23 -.8 .19 .32 L.4 .67 L.4 .86 L.15 .7 L-.15 .7 L-.4 .86 L-.4 .67 L-.19 .32 Q-.23 -.8 0 -1');
    ctx.fill(body); ctx.stroke(body);
    ctx.fillStyle = '#ed5124';
    ctx.fillRect(-.16, -.42, .32, .18);
    oval(0, .97, .14, .34, cream);
    ctx.restore();
  }
  function paint(age, hit) {
    const w = canvas.clientWidth, h = canvas.clientHeight, ratio = Math.min(devicePixelRatio, 2);
    if (!w || !h) return;
    if (canvas.width !== Math.round(w * ratio) || canvas.height !== Math.round(h * ratio)) {
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    const y = h * .73, size = Math.min(h * .57, w * .39);
    const at = index => w * (.18 + index * .64 / 6);
    const x = at(result?.pick ?? selected), power = (result?.points ?? 0) / 100;
    const recoil = hit >= 0 ? Math.sin(hit / 32) * Math.exp(-hit / 120) * power : 0;
    ctx.save();
    ctx.translate(0, recoil * 10);
    const width = Math.max(w, h * 1.65);
    ctx.fillStyle = '#9e3021'; ctx.fillRect(0, -15, w, h + 30);
    if (harbor.naturalWidth) ctx.drawImage(harbor, (w - width) * .24, -12, width, h + 24);
    const t = clamp(age / 920);
    const path = k => [w / 2 + (x - w / 2) * k, h * (1.1 - .37 * k - 1.45 * k * (1 - k))];
    ctx.globalAlpha = 1 - .84 * clamp((age - 900) / 650);
    for (let i = 0; i < t * 90; i++) {
      const k = i / 90, [a, b] = path(k), r = (1.1 - k) * h * .027;
      oval(a + Math.sin(i * 7) * r * .5, b, r, r, '#ffe3b878');
    }
    ctx.globalAlpha = 1;
    if (t < 1) {
      const [a, b] = path(t);
      rocket(a, b, Math.atan2(x - w / 2, h * (1.82 - 2.9 * t)), h * (.14 - .12 * t));
    } else {
      oval(x, y, size * .12, size * .022, ink);
      oval(x, y, size * .075, size * .009, '#fa6932');
      oval(x, y, size * .035, size * .006, cream);
      ctx.strokeStyle = '#ffe3abcc';
      ctx.lineWidth = 2;
      const reach = result ? Math.max(size * .22, Math.abs(at(result.target) - x)) : size * .22;
      for (const f of [1, .82, .62]) {
        const r = reach * f * clamp((age - 920) / (result ? finishTime - started - 920 : 500));
        oval(x, y, r, r * .085);
      }
    }
    if (hit >= -220 && beast.naturalWidth) {
      const bx = at(result.target);
      ctx.save();
      ctx.globalAlpha = clamp((hit + 220) / 220);
      ctx.translate(bx, y);
      ctx.scale(bx < x ? -1 : 1, 1);
      ctx.rotate(recoil * .17);
      oval(0, 0, size * .43, size * .035, '#2b101bbb');
      ctx.drawImage(beast, -size / 2, -size, size, size);
      ctx.restore();
    }
    function burst(a, b, time, strength) {
      if (time < 0 || time > 1200) return;
      const k = time / 1200;
      ctx.save();
      ctx.globalAlpha = 1 - k;
      for (let i = 0; i < 56; i++) {
        const theta = i * 2.4, r = size * strength * (.12 + .8 * k) * (.55 + .45 * Math.sin(i * 41));
        const px = a + r * Math.cos(theta), py = b + r * Math.sin(theta) + size * k * (k - .65);
        oval(px, py, 1 + i % 4, 1 + i % 3, i % 3 ? cream : ink);
      }
      ctx.beginPath();
      for (let i = 0; i < 32; i++) {
        const theta = i * Math.PI / 16, r = size * strength * (i % 2 ? .06 : .28 + .1 * Math.sin(i)) * (1 - clamp(k * 3));
        ctx.lineTo(a + r * Math.cos(theta), b + r * Math.sin(theta));
      }
      ctx.fillStyle = cream; ctx.fill();
      ctx.restore();
    }
    burst(x, y, age - 920, .5);
    if (hit >= 0) burst(at(result.target), y - size * .46, hit, power);
    ctx.restore();
    const base = h * .87;
    ctx.fillStyle = cream;
    ctx.strokeStyle = cream;
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(at(0), base); ctx.lineTo(at(6), base); ctx.stroke();
    for (let i = 0; i <= 6; i++) ctx.fillRect(at(i), base - 4, 1, 8);
    ctx.textAlign = 'center';
    ctx.font = 'italic ' + Math.max(12, Math.min(22, h * .045)) + 'px Georgia';
    ctx.fillRect(x - 1, base - 9, 3, 18);
    ctx.fillText('YOU', x, base + Math.min(30, h * .1));
    if (hit >= 0) {
      const target = at(result.target);
      ctx.fillRect(target - 1, base - 9, 3, 18);
      ctx.fillText('ACTUAL', target, base - 13);
    }
  }
  return { status, score, start, resolve, close };
})();
