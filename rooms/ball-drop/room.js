// ── Ball Drop: a one-button Rube Goldberg machine ─────────────────────────────
// Registers window.Rooms['ball-drop'] = { title, mount(el), pause(), resume() }.
// No dependencies. The simulation (createSim) never touches the DOM, so it can
// be run and tested in Node. Nothing animates until Drop is pressed.
(function () {
  'use strict';

  const W = 360, H = 600;      // world units; the canvas is scaled to fit
  const STEP = 1 / 240;        // fixed timestep, so every screen plays the same run
  const GRAVITY = 720;
  const MAX_SPEED = 700;
  const BALL_R = 9;
  const START = { x: 30, y: 40 };

  // ── Layout ────────────────────────────────────────────────────────────────
  const seg = (ax, ay, bx, by, opts) =>
    Object.assign({ ax, ay, bx, by, r: 3, rest: 0.35 }, opts);

  function layout() {
    return {
      segments: [
        seg(0, 0, 0, H, { wall: true }),
        seg(W, 0, W, H, { wall: true }),
        seg(0, -3, W, -3, { wall: true }),
        seg(8, 66, 250, 112),                  // ramp A, rolls right
        seg(352, 212, 118, 264),               // ramp B, rolls left
        seg(0, 392, 152, 448),                 // funnel, left side
        seg(300, 376, 190, 448),               // funnel, right side
        seg(0, 516, 222, 566),                 // ramp C, rolls to the dominoes
        seg(236, 418, 236, 538),               // backboard, so the ball can't skip the dominoes
        seg(222, 566, 238, 576),
        seg(238, 576, W, 576),                 // floor
      ],
      // Holds the ball until Drop.
      gate: seg(18, 52, 46, 57),
      // Keeps the ball out of the fallen dominoes.
      stopper: seg(251, 550, 251, 576, { r: 2, rest: 0.2 }),
      pegs: [
        [63, 280], [111, 280], [159, 280],
        [39, 312], [87, 312], [135, 312], [183, 312],
        [63, 344], [111, 344], [159, 344], [207, 344],
      ].map(([x, y]) => ({ x, y, r: 5, rest: 0.55, lit: false })),
      bumper: { x: 158, y: 510, r: 13, rest: 0.8, kick: 270, hit: -9 },
      bell: { x: 171, y: 461, r: 11, rung: -9 },
      spinner: { x: 292, y: 142, len: 30, arms: 4, r: 3, angle: 0.2, w: 0, hit: false },
      dominoes: Array.from({ length: 6 }, (_, i) => ({
        x: 251 + i * 17, y: 576, h: 30, th: 5, angle: 0, w: 0, falling: false,
      })),
      flag: { x: 348, y: 576, raised: 0 },
    };
  }

  const GOALS = ['spinner', 'pegs', 'bell', 'bumper', 'flag'];

  // ── Simulation ────────────────────────────────────────────────────────────
  function createSim(startX) {
    const L = layout();
    const ball = { x: startX === undefined ? START.x : startX, y: START.y, vx: 0, vy: 0, r: BALL_R, roll: 0 };
    const sim = Object.assign(L, {
      ball, time: 0, state: 'ready',           // ready | running | done | stuck
      goals: new Set(), trail: [], still: 0, doneAt: 0,
    });

    function closest(s, x, y) {
      const dx = s.bx - s.ax, dy = s.by - s.ay;
      const len = dx * dx + dy * dy;
      const t = len ? Math.max(0, Math.min(1, ((x - s.ax) * dx + (y - s.ay) * dy) / len)) : 0;
      return { x: s.ax + dx * t, y: s.ay + dy * t };
    }

    // Push the ball out of a point of radius `r` moving at (ux, uy).
    // Returns the contact normal and closing speed, or null if not touching.
    function collide(px, py, r, rest, ux, uy) {
      let nx = ball.x - px, ny = ball.y - py;
      const d = Math.sqrt(nx * nx + ny * ny), min = ball.r + r;
      if (d >= min) return null;
      if (d === 0) { nx = 0; ny = -1; } else { nx /= d; ny /= d; }
      ball.x = px + nx * min;
      ball.y = py + ny * min;
      const vn = (ball.vx - ux) * nx + (ball.vy - uy) * ny;
      if (vn >= 0) return { nx, ny, speed: 0 };
      const j = -(1 + (-vn < 40 ? 0 : rest)) * vn; // no micro-bouncing
      ball.vx += j * nx;
      ball.vy += j * ny;
      return { nx, ny, speed: -vn, j };
    }

    function hitSegment(s) {
      const p = closest(s, ball.x, ball.y);
      collide(p.x, p.y, s.r, s.rest, 0, 0);
    }

    function hitSpinner() {
      const sp = sim.spinner;
      for (let i = 0; i < sp.arms; i++) {
        const a = sp.angle + i * (Math.PI * 2 / sp.arms);
        const arm = { ax: sp.x, ay: sp.y, bx: sp.x + Math.cos(a) * sp.len, by: sp.y + Math.sin(a) * sp.len };
        const p = closest(arm, ball.x, ball.y);
        const rx = p.x - sp.x, ry = p.y - sp.y;
        const hit = collide(p.x, p.y, sp.r, 0.2, -sp.w * ry, sp.w * rx);
        if (hit && hit.j) {
          // Equal and opposite impulse turns the spinner.
          sp.w += -(rx * hit.ny - ry * hit.nx) * hit.j / 900;
          sp.w = Math.max(-18, Math.min(18, sp.w));
          sp.hit = true;
          sim.goals.add('spinner');
        }
      }
    }

    function hitPegs() {
      for (const peg of sim.pegs) {
        if (collide(peg.x, peg.y, peg.r, peg.rest, 0, 0)) peg.lit = true;
      }
      if (sim.pegs.filter(p => p.lit).length >= 2) sim.goals.add('pegs');
    }

    function hitBumper() {
      const b = sim.bumper;
      const hit = collide(b.x, b.y, b.r, b.rest, 0, 0);
      if (!hit) return;
      const vn = ball.vx * hit.nx + ball.vy * hit.ny;
      if (vn < b.kick) {
        ball.vx += (b.kick - vn) * hit.nx;
        ball.vy += (b.kick - vn) * hit.ny;
      }
      b.hit = sim.time;
      sim.goals.add('bumper');
    }

    function senseBell() {
      const b = sim.bell;
      const d = Math.hypot(ball.x - b.x, ball.y - b.y);
      if (d < ball.r + b.r && sim.time - b.rung > 0.6) {
        b.rung = sim.time;
        sim.goals.add('bell');
      }
    }

    function stepDominoes() {
      const ds = sim.dominoes;
      const first = ds[0];
      const touching = ball.x < first.x && ball.x + ball.r >= first.x - first.th - 1;
      if (!first.falling && touching && ball.y > first.y - first.h) {
        first.falling = true;
        first.w = 1.2;
      }
      for (let i = 0; i < ds.length; i++) {
        const d = ds[i], next = ds[i + 1];
        if (!d.falling) continue;
        // Resting angle: leaning on the next one, or flat for the last.
        const max = next ? Math.asin(17 / d.h) + next.angle * 0.72 : Math.PI / 2;
        d.w += Math.sin(d.angle + 0.1) * 30 * STEP;
        d.angle += d.w * STEP;
        if (next && !next.falling && d.angle >= Math.asin((17 - next.th) / d.h)) {
          next.falling = true;
          next.w = d.w * 0.8;
        }
        if (d.angle > max) { d.angle = max; d.w = 0; }
      }
      const last = ds[ds.length - 1];
      if (last.angle >= Math.PI / 2 - 0.01) {
        sim.flag.raised = Math.min(1, sim.flag.raised + STEP * 2.2);
        if (sim.flag.raised === 1 && sim.state === 'running') {
          sim.goals.add('flag');
          sim.state = 'done';
          sim.doneAt = sim.time;
        }
      }
    }

    sim.drop = function () {
      if (sim.state !== 'ready') return;
      sim.state = 'running';
      sim.gate = null;
    };

    // Advance one fixed step. Safe to keep calling after the run has ended.
    sim.step = function () {
      if (sim.state === 'ready') return;
      sim.time += STEP;

      const sp = sim.spinner;
      sp.angle += sp.w * STEP;
      sp.w *= 1 - 0.9 * STEP;
      if (Math.abs(sp.w) < 0.05) sp.w = 0;

      ball.vy += GRAVITY * STEP;
      ball.vx *= 1 - 0.08 * STEP;
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > MAX_SPEED) { ball.vx *= MAX_SPEED / speed; ball.vy *= MAX_SPEED / speed; }
      ball.x += ball.vx * STEP;
      ball.y += ball.vy * STEP;

      for (const s of sim.segments) hitSegment(s);
      if (sim.gate) hitSegment(sim.gate);
      hitSegment(sim.stopper);
      hitSpinner();
      hitPegs();
      hitBumper();
      senseBell();
      stepDominoes();
      ball.roll += ball.vx * STEP / ball.r;

      const last = sim.trail[sim.trail.length - 1];
      if (!last || Math.hypot(ball.x - last.x, ball.y - last.y) > 7) sim.trail.push({ x: ball.x, y: ball.y });

      if (sim.state === 'running') {
        sim.still = Math.hypot(ball.vx, ball.vy) < 6 && !sim.dominoes[0].falling ? sim.still + STEP : 0;
        if (sim.still > 1.5 || sim.time > 30) sim.state = 'stuck';
      }
    };

    // True while anything on screen is still moving.
    sim.busy = function () {
      if (sim.state === 'ready') return false;
      if (sim.state === 'running') return true;
      if (sim.state === 'stuck') return false;
      return sim.time - sim.doneAt < 2.5;
    };

    return sim;
  }

  // ── Drawing ───────────────────────────────────────────────────────────────
  function palette(el) {
    const css = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    const v = (name, fallback) => (css && css.getPropertyValue(name).trim()) || fallback;
    return {
      accent: v('--accent', '#06D6A0'), cyan: v('--cyan', '#1B9AAA'),
      pink: v('--pink', '#EF476F'), gold: v('--gold', '#FFC43D'),
      ink: v('--text-bright', '#16231a'), muted: v('--muted', '#6b7460'),
      border: v('--border', '#E3E8C9'), cream: v('--cream', '#F8FFE5'),
    };
  }

  function line(ctx, s, color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width || s.r * 2;
    ctx.beginPath();
    ctx.moveTo(s.ax, s.ay);
    ctx.lineTo(s.bx, s.by);
    ctx.stroke();
  }

  function dot(ctx, x, y, r, color) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function draw(ctx, sim, c, view) {
    ctx.clearRect(0, 0, W, H);
    ctx.lineCap = 'round';
    ctx.fillStyle = c.cream;
    ctx.fillRect(0, 0, W, H);

    if (view.showPath && sim.trail.length > 1) {
      ctx.setLineDash([2, 6]);
      ctx.strokeStyle = c.muted;
      ctx.lineWidth = 2;
      ctx.beginPath();
      sim.trail.forEach((p, i) => (i ? ctx.lineTo(p.x, p.y) : ctx.moveTo(p.x, p.y)));
      ctx.stroke();
      ctx.setLineDash([]);
    }

    for (const s of sim.segments) if (!s.wall) line(ctx, s, c.ink);
    if (sim.gate) line(ctx, sim.gate, c.pink, 6);

    // Start marker
    ctx.fillStyle = c.muted;
    ctx.font = '600 10px system-ui, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText('START', 48, 36);

    // Spinner
    const sp = sim.spinner;
    for (let i = 0; i < sp.arms; i++) {
      const a = sp.angle + i * (Math.PI * 2 / sp.arms);
      const ex = sp.x + Math.cos(a) * sp.len, ey = sp.y + Math.sin(a) * sp.len;
      line(ctx, { ax: sp.x, ay: sp.y, bx: ex, by: ey }, i % 2 ? c.cyan : c.pink, sp.r * 2);
    }
    dot(ctx, sp.x, sp.y, 6, c.ink);

    for (const p of sim.pegs) dot(ctx, p.x, p.y, p.r, p.lit ? c.pink : c.cyan);

    // Bell: a sensor the ball passes through
    const bell = sim.bell, since = sim.time - bell.rung;
    const ringing = bell.rung >= 0 && since < 0.8;
    ctx.save();
    ctx.translate(bell.x + 26, bell.y - 8);
    ctx.rotate(ringing ? Math.sin(since * 30) * 0.35 * (1 - since / 0.8) : 0);
    ctx.fillStyle = bell.rung >= 0 ? c.gold : c.border;
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(-9, 10);
    ctx.quadraticCurveTo(-7, -10, 0, -10);
    ctx.quadraticCurveTo(7, -10, 9, 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    dot(ctx, 0, 12, 2.5, c.ink);
    ctx.restore();
    if (ringing) {
      ctx.fillStyle = c.ink;
      ctx.font = '700 13px system-ui, sans-serif';
      ctx.fillText('ding!', bell.x + 40, bell.y - 12);
    }

    // Bumper
    const b = sim.bumper, pop = b.hit >= 0 ? Math.max(0, 1 - (sim.time - b.hit) / 0.25) : 0;
    dot(ctx, b.x, b.y, b.r + pop * 4, c.pink);
    dot(ctx, b.x, b.y, b.r * 0.55, b.hit >= 0 ? c.gold : c.cream);

    // Flag
    const f = sim.flag, top = f.y - 30 - f.raised * 56;
    line(ctx, { ax: f.x, ay: f.y, bx: f.x, by: f.y - 88 }, c.ink, 2.5);
    ctx.fillStyle = f.raised ? c.accent : c.border;
    ctx.beginPath();
    ctx.moveTo(f.x, top);
    ctx.lineTo(f.x - 26, top + 8);
    ctx.lineTo(f.x, top + 16);
    ctx.closePath();
    ctx.fill();

    // Dominoes, each pivoting on its bottom-right corner
    sim.dominoes.forEach((d, i) => {
      ctx.save();
      ctx.translate(d.x, d.y - 3);
      ctx.rotate(d.angle);
      ctx.fillStyle = [c.accent, c.cyan, c.pink][i % 3];
      ctx.fillRect(-d.th, -d.h, d.th, d.h);
      ctx.restore();
    });

    // Ball
    const ball = sim.ball;
    dot(ctx, ball.x, ball.y, ball.r, c.gold);
    ctx.strokeStyle = c.ink;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r - 1, 0, Math.PI * 2);
    ctx.moveTo(ball.x, ball.y);
    ctx.lineTo(ball.x + Math.cos(ball.roll) * (ball.r - 1), ball.y + Math.sin(ball.roll) * (ball.r - 1));
    ctx.stroke();

    // Confetti, only in animated runs
    if (view.confetti && sim.state === 'done') {
      const t = sim.time - sim.doneAt;
      for (const p of view.confetti) {
        ctx.globalAlpha = Math.max(0, 1 - t / 2.5);
        ctx.fillStyle = [c.accent, c.cyan, c.pink, c.gold][p.k];
        ctx.fillRect(292 + p.vx * t, 492 + p.vy * t + 180 * t * t, 5, 5);
      }
      ctx.globalAlpha = 1;
    }
  }

  // ── The room ──────────────────────────────────────────────────────────────
  let inst = null;      // the mounted instance
  let paused = false;

  function mount(el) {
    if (inst) inst.destroy();
    paused = false;

    const root = document.createElement('div');
    root.className = 'room-ball-drop';
    root.innerHTML =
      '<div class="bd-card">' +
        '<h2 class="bd-title">Ball Drop</h2>' +
        '<p class="bd-status" role="status" aria-live="polite"></p>' +
        '<div class="bd-buttons">' +
          '<button type="button" class="bd-btn bd-drop">Drop</button>' +
          '<button type="button" class="bd-btn bd-reset">Reset</button>' +
        '</div>' +
      '</div>' +
      '<div class="bd-stage" data-noswipe>' +
        '<canvas class="bd-canvas" role="img" aria-label="A marble machine: ramps, a spinner, pegs, a bell, a bumper and dominoes that raise a flag."></canvas>' +
      '</div>';
    el.appendChild(root);

    const canvas = root.querySelector('.bd-canvas');
    const ctx = canvas.getContext('2d');
    const status = root.querySelector('.bd-status');
    const dropBtn = root.querySelector('.bd-drop');
    const resetBtn = root.querySelector('.bd-reset');
    const colors = palette(root);
    const motion = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;

    let sim = createSim();
    let view = {};
    let raf = 0, last = 0, acc = 0;

    function render() { draw(ctx, sim, colors, view); }

    function say() {
      const n = sim.goals.size, total = GOALS.length;
      let text;
      if (sim.state === 'ready') text = 'Press Drop, or tap the machine.';
      else if (sim.state === 'running') text = 'Rolling… ' + n + ' of ' + total + ' triggers';
      else if (sim.state === 'stuck') text = 'The ball got stuck. Press Reset.';
      else if (view.showPath) text = 'Done: ' + n + ' of ' + total + ' triggers. The dotted line shows the path.';
      else text = n === total ? 'All ' + total + ' triggers set off!' : 'Flag up! ' + n + ' of ' + total + ' triggers';
      if (status.textContent !== text) status.textContent = text; // avoid re-announcing
      dropBtn.textContent = sim.state === 'done' || sim.state === 'stuck' ? 'Drop again' : 'Drop';
      dropBtn.disabled = sim.state === 'running';
    }

    function resize() {
      const width = canvas.clientWidth;
      if (!width) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(width * H / W * dpr);
      const k = canvas.width / W;
      ctx.setTransform(k, 0, 0, k, 0, 0);
      render();
    }

    function frame(now) {
      raf = 0;
      acc += last ? Math.min(0.05, (now - last) / 1000) : STEP;
      last = now;
      while (acc >= STEP) { sim.step(); acc -= STEP; }
      render();
      say();
      if (sim.busy()) raf = requestAnimationFrame(frame);
    }

    function start() {
      if (raf || paused || !sim.busy()) return;
      last = 0;
      raf = requestAnimationFrame(frame);
    }

    function stop() {
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
    }

    function reset() {
      stop();
      sim = createSim();
      view = {};
      acc = 0;
      render();
      say();
    }

    function drop() {
      if (sim.state === 'running') return;
      if (sim.state !== 'ready') reset();
      sim.drop();
      if (motion && motion.matches) {
        // No animation: work out the whole run and show the result.
        while (sim.state === 'running') sim.step();
        for (let i = 0; i < 600; i++) sim.step(); // let the spinner and dominoes settle
        view = { showPath: true };
        render();
      } else {
        view = {
          confetti: Array.from({ length: 36 }, (_, i) => ({
            k: i % 4, vx: (Math.random() - 0.5) * 160, vy: -80 - Math.random() * 150,
          })),
        };
        start();
      }
      say();
    }

    dropBtn.addEventListener('click', drop);
    resetBtn.addEventListener('click', reset);
    canvas.addEventListener('click', () => { if (sim.state === 'ready') drop(); });

    let observer = null;
    if (window.ResizeObserver) {
      observer = new ResizeObserver(resize);
      observer.observe(canvas);
    }
    window.addEventListener('resize', resize);

    inst = {
      start, stop,
      destroy() {
        stop();
        if (observer) observer.disconnect();
        window.removeEventListener('resize', resize);
        root.remove();
      },
    };

    resize();
    say();
  }

  window.Rooms = window.Rooms || {};
  window.Rooms['ball-drop'] = {
    title: 'Ball Drop',
    mount,
    pause() { paused = true; if (inst) inst.stop(); },
    resume() { paused = false; if (inst) inst.start(); },
    // For headless tests.
    _test: { createSim, GOALS, START, W, H },
  };
})();
