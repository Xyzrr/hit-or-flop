import { languageGroups } from './languages.js';
import { setMarquee, lightMarquee } from './marquee.js';
import { dayNumber, isDone, play, resultMood, saveRound, saved, screenLight, sendGuesses, setMode, store } from './state.js';
import { $, bodyClass, calm, view, wait } from './dom.js';
import { Sound } from './sound.js';
import { height, num, outcome, valueAt } from './rules.js';
import { land } from './result.js';
import { camera, houseDim, scene } from './world/canvas.js';
import { boxes, cameraNow, showTotal } from './layout.js';
import { World } from './world/world.js';
import { beats } from './history.js';
import { Effects } from './world/effects.js';

function prepareResult() {
  play.page.stop();
  play.outcome = outcome(play.guess, play.game.count);
  scene.groups = languageGroups(play.game.facts?.langs, play.outcome.count);
  scene.arrivals = new Float64Array(play.outcome.count);
}

export function restoreResult() {
  prepareResult();
  land({ restored: true });
}

export async function commit() {
  if (play.mode !== 'read' || play.guess == null || bodyClass.contains('stamped')) return;
  Sound.wake();
  const my = ++play.token;
  prepareResult();
  play.startedAt = performance.now();
  play.run.g.push(play.guess);
  saveRound();
  saved.unsent.push({ app: play.game.id, reviews: play.guess });
  if (!play.free && !play.archived && isDone()) {
    const t = dayNumber();
    saved.streak = saved.last === t - 1 ? saved.streak + 1 : 1;
    saved.last = t;
  }
  if (!play.free && !play.archived && play.outcome.jackpot) saved.exact.push({ n: play.outcome.count, day: dayNumber() });
  store();
  sendGuesses();
  document.activeElement?.blur();
  $('ink').firstChild.textContent = num(play.guess);
  $('commit').className = '';
  $('sr').textContent = 'Revealing reviews.';
  if (calm) {
    land();
    return;
  }
  bodyClass.add('stamped');
  Sound.stamp();
  $('file').classList.add('jolt');
  await wait(520);
  $('file').classList.remove('jolt');
  if (my !== play.token) return;
  setMode('launch');
  bodyClass.add('stamped');
  void $('file').offsetWidth;
  bodyClass.add('away');
  scene.count = 0;
  const steps = beats(play.game, play.outcome.count);
  showWhen(steps[0].label);
  showLiked(null);
  setMarquee(play.guess);
  showCount(0);
  showTotal();
  boxes();
  World.live(true);
  World.go(cameraNow(), 920);
  await wait(820);
  if (my !== play.token) return;
  Sound.doors();
  const doors = performance.now();
  const illuminate = t => {
    if (my !== play.token) return;
    const k = Math.min(1, Math.max(0, (t - doors - 180) / 370));
    scene.lit = k * k * (3 - 2 * k);
    if (k < 1) requestAnimationFrame(illuminate);
  };
  requestAnimationFrame(illuminate);
  await wait(560);
  if (my !== play.token) return;
  climb(my, steps);
}

export const showCount = v => {
  if (scene.arrivals && v > scene.count) scene.arrivals.fill(performance.now(), scene.count, v);
  scene.count = v;
  if (play.mode === 'launch') lightMarquee(v, false);
  const t = num(v);
  $('count').textContent = t;
  $('unit').textContent = v === 1 ? 'review' : 'reviews';
};

export const showLiked = p => {
  scene.pct = p == null ? 1 : p / 100;
  const e = $('mood');
  e.hidden = p == null;
  e.textContent = p == null ? '' : p + '% of';
};

// Keep the time and the capacity warning in one place above the count.
function showWhen(label) {
  const e = $('when');
  e.textContent = label;
  e.className = 'pop';
}

function call(text) {
  const e = $('when');
  if (e.textContent === text) return;
  e.className = 'capacity';
  e.textContent = text;
}

function climb(my, steps) {
  const mark = height(play.guess);
  let i = -1,
    p = 0,
    s = 0,
    h0 = 0,
    h1 = 0,
    dur = 0,
    wait = 0,
    last = performance.now(),
    beat = 0,
    step = 0,
    ended = 0,
    lull = 0;
  Sound.motorOn();
  const travel = view.phone ? 0.8 : 1.05;
  const begin = () => {
    const x = steps[++i],
      any = x.to > x.from;
    scene.last = i === steps.length - 1 ? 1 : 0;
    p = 0;
    h0 = height(x.from);
    h1 = height(x.to);
    // Give an empty period a short pause, then roll across before changing the label or dimming.
    dur = any ? 0.6 + (h1 - h0) * 3.5 : 2.1;
    wait = any ? travel + 0.25 : 0.55;
    // Space the rush out so late groups have time to cross the screen.
    if (x.to - x.from > 40) dur = Math.max(dur, 1.65);
    scene.walk = any ? { from: x.from, n: x.to - x.from, dur, travel } : null;
    scene.step = -wait / dur;
    showWhen(x.label);
    if (i) Sound.bell();
    if (any) Sound.walk(x.to - x.from);
  };
  begin();

  const frame = t => {
    if (my !== play.token) {
      Sound.motorOff();
      return;
    }
    const dt = Math.min(0.034, (t - last) / 1000);
    last = t;
    let v = 0;
    if (ended) {
      scene.moving = false;
      // Only dim after the final arrival. A lull can still hide another rush.
      scene.dim = Math.min(houseDim(play.outcome), scene.dim + dt * 2.5);
      if ((ended -= dt) <= 0) {
        Sound.motorOff();
        return play.outcome.jackpot ? jackpot(my) : land({ emptyFinish: !scene.walk });
      }
    } else if (wait > 0) {
      scene.moving = false;
      if ((wait -= dt) <= 0 && steps[i].to > steps[i].from) Sound.surge();
      scene.step = -Math.max(0, wait) / dur;
    } else if (lull > 0) {
      scene.moving = false;
      if ((lull -= dt) <= 0) begin();
    } else {
      const rise = h1 - h0;
      // Briefly slow the whole crowd as the last seats fill, even on a near miss.
      const remaining = 1 - p;
      const speed = Math.min(1, Math.sqrt(remaining / 0.18));
      const distance = Math.abs(mark - s);
      const pace = play.guess >= 10 && rise > 0.08 ? 0.42 + 0.58 * Math.min(1, distance / 0.045) : 1;
      if (scene.walk) p = Math.min(1, p + speed * pace * dt / dur);
      else {
        p = Math.min(1, p + dt / dur);
        scene.tumbleweed = p < 1 ? -30 + (view.width + 60) * p : null;
      }
      scene.step = p;
      const x = steps[i];
      const s1 = x.to - x.from > 40 ? height(x.from + (x.to - x.from) * p * p) : h0 + rise * p;
      v = (s1 - s) / dt;
      s = s1;
      scene.moving = rise > 0;
      if (p >= 1) {
        if (i === steps.length - 1) {
          // Hold the final empty seat for a beat before an exact sellout.
          ended = 0.9;
          if (play.outcome.miss) {
            // Let the room go quiet before showing the score.
            Sound.motorOff();
            resultMood(play.outcome);
            if (play.outcome.tier === 0) {
              scene.lit = screenLight(play.outcome);
              if (!play.outcome.low) Sound.cricket();
            } else if (!play.outcome.low) ended = 0.45;
          }
          if (play.outcome.exact && scene.count < play.guess) {
            scene.lastSeat = t;
            ended += 0.32;
          }
          if (play.outcome.tier >= 4) scene.wave = t + (scene.lastSeat ? 320 : 0);
          Sound.hush();
        } else {
          lull = scene.walk ? 1.15 : 0.35;
          Sound.hush();
          Sound.cricket();
        }
      }
    }
    const x = steps[i],
      val = ended
        ? play.outcome.count - (scene.lastSeat && t < scene.wave ? 1 : 0)
        : s >= h1 - 1e-9 && p >= 1
          ? x.to
          : Math.max(scene.count, Math.min(x.to, Math.floor(valueAt(s) + 1e-6)));
    if (val !== scene.count) {
      showCount(val);
      const multiple = val / Math.max(1, play.guess);
      if (val > play.guess) {
        const milestone = [1000, 100, 50, 20, 10, 5, 3, 2].find(n => multiple >= n);
        call(milestone && play.guess ? milestone + '× your guess' : 'Over capacity');
      }
    }
    if (ended && val === play.outcome.count) {
      const gap = play.guess - val;
      call(!gap ? 'Exact hit!' : gap > 0 ? num(gap) + (gap === 1 ? ' empty seat' : ' empty seats') :
        num(-gap) + ' over capacity');
    }
    if (ended && val === play.outcome.count && scene.marquee === 1) lightMarquee(val, true);
    if (!ended && s * 26 > step + 1) {
      step = Math.floor(s * 26);
      Sound.count(s);
    }
    Sound.motor(Math.min(1, v / 0.36));
    const d = mark - s,
      ov = val - play.guess;
    if (!scene.burst && ov > 6 && outcome(play.guess, val).tier < 3) burst();
    if (!ended && Math.abs(d) < 0.1 && !scene.burst && t - beat > (Math.abs(d) < 0.04 ? 430 : 620)) {
      beat = t;
      Sound.heart(0.55);
    }
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}

function burst() {
  scene.burst = true;
  scene.burstAt = performance.now();
  Sound.burst();
  const b = World.venue();
  if (scene.seats) {
    Effects.smoke(b.x + b.w, camera.g - b.h * 0.27, 12, 1);
    Effects.smoke(b.x, camera.g - b.h * 0.27, 12, -1);
  }
}

// The exact review count, on a game with 100 or more. The whole party takes off.
async function jackpot(my) {
  const { count, effect, name } = play.outcome;
  const jack = $('jack');
  jack.firstChild.textContent = num(count);
  jack.lastChild.textContent = name;
  if (effect === 'freeze') {
    World.live(false);
    $('panel').style.visibility = 'hidden';
    jack.className = 'freeze';
    await wait(1000);
    if (my !== play.token) return;
    jack.classList.add('reveal');
    await wait(650);
    if (my !== play.token) return;
    jack.className = '';
    World.live(true);
    Effects.fireworks(view.width / 2, view.height * 0.25);
    Effects.confetti(240, view.width / 2, -20, view.width);
  } else {
    await wait(300);
    if (my !== play.token) return;
    Sound.heart(0.9);
    await wait(460);
    if (my !== play.token) return;
  }
  scene.party = true;
  showCount(count);
  scene.flame = true;
  Sound.land[5]();
  Sound.whoosh();
  const C = camera,
    gx = C.vx,
    b0 = C.vx;
  for (let i = 0; i < 9; i++) setTimeout(() => my === play.token && Effects.smoke(gx, C.g, 16), i * 130);
  const anim = (ms, f) =>
    new Promise(res => {
      const t0 = performance.now(),
        go = () => {
          if (my !== play.token) return res();
          const k = Math.min(1, (performance.now() - t0) / ms);
          f(k);
          k < 1 ? requestAnimationFrame(go) : res();
        };
      go();
    });
  await anim(950, k => {
    C.vx = b0 + (Math.random() - 0.5) * 7;
    C.up = 2;
  });
  if (my !== play.token) return;
  C.vx = b0;
  await anim(1500, k => (C.up = 2 + view.height * 1.5 * k ** 3));
  if (my !== play.token) return;
  $('panel').style.visibility = 'hidden';
  if (effect === 'freeze') jack.lastChild.textContent = 'To the exact review.';
  jack.className = 'on';
  Effects.fireworks(view.width / 2, view.height * 0.16);
  await wait(2250);
  $('panel').style.visibility = '';
  if (my !== play.token) return;
  jack.className = '';
  await anim(820, k => (C.up = view.height * 1.5 * (1 - k) ** 2));
  if (my !== play.token) return;
  C.up = 0;
  Sound.stamp();
  Effects.smoke(gx, C.g, 30);
  land();
}

export const skip = (explicit = false) => {
  if (play.mode === 'launch' && (explicit || performance.now() - play.startedAt > 900)) {
    $('panel').style.visibility = '';
    land();
  }
};

$('skip').onclick = () => skip(true);

addEventListener('pointerdown', e => {
  if (!e.target.closest?.('#mute, #skip')) skip();
});
