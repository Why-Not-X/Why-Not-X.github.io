// ── Penguin terrarium ────────────────────────────────────────────────────────
// Registers window.Rooms.penguin = { title, mount(el), pause(), resume() }.
// Nothing runs until mount(); pause() cancels the animation frame.
(function () {
  'use strict';

  // ── Care logic (pure, no DOM) ──────────────────────────────────────────────
  // hunger: 0 = full, higher = hungrier. happiness: higher = happier.
  // Both are clamped so the penguin never gets miserable, however long it waits.
  const RULES = {
    hungerMax: 80, hungerPerHour: 8, fishValue: 25, fullBelow: 8,
    happyMin: 40, happyMax: 100, happyLostPerHour: 3, petValue: 8, mealJoy: 4,
  };
  const STORE_KEY = 'room-penguin:v1';
  const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

  const Logic = {
    RULES,
    createState(now) { return { hunger: 30, happiness: 70, at: now }; },

    // Accepts whatever came out of storage; anything unusable becomes a default.
    sanitize(raw, now) {
      const s = Logic.createState(now);
      if (!raw || typeof raw !== 'object') return s;
      if (Number.isFinite(raw.hunger)) s.hunger = clamp(raw.hunger, 0, RULES.hungerMax);
      if (Number.isFinite(raw.happiness)) s.happiness = clamp(raw.happiness, RULES.happyMin, RULES.happyMax);
      if (Number.isFinite(raw.at)) s.at = Math.min(raw.at, now); // clock moved back
      return s;
    },

    advance(s, now) {
      const hours = Math.max(0, now - s.at) / 3600000;
      s.hunger = clamp(s.hunger + hours * RULES.hungerPerHour, 0, RULES.hungerMax);
      s.happiness = clamp(s.happiness - hours * RULES.happyLostPerHour, RULES.happyMin, RULES.happyMax);
      s.at = now;
      return s;
    },

    // pending = fish already dropped but not yet eaten.
    wantsFish(s, pending) { return s.hunger - pending * RULES.fishValue >= RULES.fullBelow; },

    eat(s) {
      s.hunger = clamp(s.hunger - RULES.fishValue, 0, RULES.hungerMax);
      s.happiness = clamp(s.happiness + RULES.mealJoy, RULES.happyMin, RULES.happyMax);
      return s;
    },

    pet(s) {
      s.happiness = clamp(s.happiness + RULES.petValue, RULES.happyMin, RULES.happyMax);
      return s;
    },

    describe(s) {
      const tummy = s.hunger > 55 ? 'hungry' : s.hunger >= 20 ? 'peckish' : 'full';
      const mood = s.happiness >= 80 ? 'delighted' : s.happiness >= 60 ? 'happy' : 'hoping for company';
      return { tummy, mood };
    },
  };

  // Storage can be missing, blocked (privacy modes) or full. Never throw.
  const Store = {
    load() {
      try { return { ok: true, data: JSON.parse(window.localStorage.getItem(STORE_KEY)) }; }
      catch (e) {
        // Bad JSON is recoverable; a blocked localStorage is not.
        return { ok: e && e.name === 'SyntaxError', data: null };
      }
    },
    save(state) {
      try { window.localStorage.setItem(STORE_KEY, JSON.stringify(state)); return true; }
      catch (e) { return false; }
    },
  };

  // ── Scene constants (logical units; the canvas scales them) ────────────────
  const W = 320, H = 240;
  const FLOOR = 196;            // where the penguin's feet go
  const MIN_X = 52, MAX_X = 268;
  const MAX_FISH = 3;
  const SPEED = 34;             // units per second

  // ── Room instance ──────────────────────────────────────────────────────────
  let ui = null;                // DOM refs once mounted
  let state = null;
  let colors = null;
  let paused = false;
  let raf = 0, last = 0, clock = 0, sinceSave = 0;
  let motionQuery = null;
  let remembers = true;

  const pen = { x: W / 2, mode: 'idle', t: 1.5, target: W / 2, face: 0, phase: 0, blink: 3 };
  let fishes = [];              // { x, y, landed }
  let hearts = [];              // { x, y, age }
  let flakes = [];

  const reduced = () => !!(motionQuery && motionQuery.matches);
  const rand = (a, b) => a + Math.random() * (b - a);

  function say(text) { if (ui && ui.status.textContent !== text) ui.status.textContent = text; }

  function summary() {
    const d = Logic.describe(state);
    return 'Your penguin is ' + d.tummy + ' and ' + d.mood + '.';
  }

  function updateMeters() {
    const full = Math.round(100 - state.hunger);
    const joy = Math.round(state.happiness);
    setMeter(ui.tummy, full);
    setMeter(ui.mood, joy);
  }
  function setMeter(m, value) {
    if (m.getAttribute('aria-valuenow') === String(value)) return;
    m.setAttribute('aria-valuenow', String(value));
    m.firstElementChild.style.width = value + '%';
  }

  function save() {
    if (!state) return;
    Logic.advance(state, Date.now());
    const ok = Store.save(state);
    if (remembers && !ok) { remembers = false; ui.note.hidden = false; }
  }

  // ── Actions ────────────────────────────────────────────────────────────────
  function feed() {
    Logic.advance(state, Date.now());
    if (!Logic.wantsFish(state, fishes.length) || fishes.length >= MAX_FISH) {
      say(fishes.length ? 'One fish at a time!' : 'Too full for another fish. Maybe later.');
      return;
    }
    let x;
    if (reduced()) x = clamp(pen.x + (pen.x < W / 2 ? 34 : -34), MIN_X, MAX_X);
    else x = rand(MIN_X, MAX_X);
    fishes.push({ x, y: reduced() ? FLOOR - 5 : 24, landed: reduced() });
    if (pen.mode === 'idle' || pen.mode === 'walk') { pen.mode = 'idle'; pen.t = reduced() ? .9 : .25; }
    say('A fish!');
    kick();
  }

  function pet() {
    Logic.advance(state, Date.now());
    Logic.pet(state);
    if (pen.mode !== 'eat') { pen.mode = 'happy'; pen.t = 1.4; }
    if (hearts.length < 8) hearts.push({ x: pen.x + rand(-18, 18), y: FLOOR - 78, age: 0 });
    say(state.happiness >= RULES.happyMax ? 'Happiest penguin in the world.' : 'Happy wiggle!');
    updateMeters();
    save();
    kick();
  }

  function lookAt(x) {
    if (pen.mode === 'eat' || fishes.length) return;
    const tx = clamp(x, MIN_X, MAX_X);
    pen.face = tx < pen.x - 6 ? -1 : tx > pen.x + 6 ? 1 : 0;
    if (!reduced()) { pen.mode = 'walk'; pen.target = tx; }
    kick();
  }

  // ── Simulation ─────────────────────────────────────────────────────────────
  function walkToward(x, dt) {
    const d = x - pen.x;
    const step = SPEED * dt;
    pen.face = d < 0 ? -1 : 1;
    if (Math.abs(d) <= step) { pen.x = x; return true; }
    pen.x += Math.sign(d) * step;
    pen.phase += dt * 9;
    return false;
  }

  function update(dt) {
    clock += dt;
    pen.t -= dt;

    if (!reduced()) {
      pen.blink -= dt;
      if (pen.blink < -.14) pen.blink = rand(2, 5);
      for (const f of flakes) {
        f.y += f.v * dt;
        if (f.y > FLOOR + 14) { f.y = 18; f.x = rand(30, W - 30); }
      }
    }
    for (const f of fishes) {
      if (f.landed) continue;
      f.y += 150 * dt;
      if (f.y >= FLOOR - 5) { f.y = FLOOR - 5; f.landed = true; }
    }
    for (const h of hearts) { h.age += dt; if (!reduced()) h.y -= 20 * dt; }
    hearts = hearts.filter(h => h.age < 1.4);

    if (pen.mode === 'eat') {
      if (pen.t <= 0) {
        fishes.shift();
        Logic.advance(state, Date.now());
        Logic.eat(state);
        save();
        pen.mode = 'happy'; pen.t = .8;
        say(summary());
      }
    } else if (pen.mode === 'happy') {
      if (pen.t <= 0) { pen.mode = 'idle'; pen.t = fishes.length ? .2 : rand(1, 2.5); pen.face = 0; say(summary()); }
    } else if (fishes.length && pen.t <= 0) {
      // Head for the oldest fish, stopping just beside it.
      const f = fishes[0];
      const spot = reduced() ? pen.x : clamp(f.x + (pen.x < f.x ? -18 : 18), MIN_X - 18, MAX_X + 18);
      if (walkToward(spot, dt) && f.landed) {
        pen.face = f.x < pen.x ? -1 : 1;
        pen.mode = 'eat'; pen.t = 1.2;
      }
    } else if (pen.mode === 'walk') {
      if (walkToward(pen.target, dt)) { pen.mode = 'idle'; pen.t = rand(1.5, 4); pen.face = 0; }
    } else if (pen.t <= 0 && !reduced()) {
      if (Math.random() < .65) { pen.mode = 'walk'; pen.target = rand(MIN_X, MAX_X); }
      else { pen.face = Math.floor(rand(-1, 2)); pen.t = rand(1, 3); }
    }
  }

  // With reduced motion there is nothing ambient, so frames stop once settled.
  function busy() {
    return !reduced() || fishes.length > 0 || hearts.length > 0 || pen.mode === 'happy' || pen.mode === 'eat';
  }

  // ── Drawing ────────────────────────────────────────────────────────────────
  function readColors(el) {
    const cs = window.getComputedStyle(el);
    const v = (name, fallback) => (cs.getPropertyValue(name) || '').trim() || fallback;
    return {
      ink: v('--text-bright', '#16231a'),
      accent: v('--accent', '#06D6A0'),
      cyan: v('--cyan', '#1B9AAA'),
      pink: v('--pink', '#EF476F'),
      gold: v('--gold', '#FFC43D'),
      cream: v('--cream', '#F8FFE5'),
    };
  }

  function ellipse(c, x, y, rx, ry, fill, rot) {
    c.beginPath();
    c.ellipse(x, y, rx, ry, rot || 0, 0, Math.PI * 2);
    c.fillStyle = fill;
    c.fill();
  }
  function shape(c, fill, points) {
    c.beginPath();
    c.moveTo(points[0], points[1]);
    for (let i = 2; i < points.length; i += 2) c.lineTo(points[i], points[i + 1]);
    c.closePath();
    c.fillStyle = fill;
    c.fill();
  }
  function jarPath(c) {
    c.beginPath();
    c.moveTo(12, 214);
    c.lineTo(12, 96);
    c.bezierCurveTo(12, 30, 70, 10, 160, 10);
    c.bezierCurveTo(250, 10, 308, 30, 308, 96);
    c.lineTo(308, 214);
    c.closePath();
  }

  function drawScenery(c) {
    // Sky
    c.fillStyle = '#e4f4f8';
    c.fillRect(0, 0, W, H);
    ellipse(c, 250, 52, 17, 17, colors.gold);
    // Icebergs
    shape(c, '#cfe7ef', [10, 168, 62, 88, 92, 122, 112, 104, 158, 168]);
    shape(c, '#bcdde8', [170, 168, 232, 104, 262, 138, 282, 122, 312, 168]);
    shape(c, '#ffffff', [46, 113, 62, 88, 78, 106, 66, 104, 58, 114]);
    // Snow floor
    c.beginPath();
    c.moveTo(0, 168);
    c.quadraticCurveTo(90, 152, 170, 166);
    c.quadraticCurveTo(250, 180, 320, 160);
    c.lineTo(320, H);
    c.lineTo(0, H);
    c.fillStyle = '#fbfdff';
    c.fill();
    // Pond
    ellipse(c, 236, 180, 50, 9, colors.cyan);
    ellipse(c, 226, 178, 22, 2, 'rgba(255,255,255,.6)');
    // Little pine and rocks
    shape(c, colors.accent, [52, 140, 36, 166, 68, 166]);
    shape(c, colors.accent, [52, 128, 40, 150, 64, 150]);
    c.fillStyle = '#8a6a4a';
    c.fillRect(49, 166, 6, 8);
    ellipse(c, 84, 174, 13, 7, '#c3cfd6');
    ellipse(c, 95, 177, 8, 5, '#d5dee3');
  }

  function drawFish(c, f) {
    c.save();
    c.translate(f.x, f.y);
    ellipse(c, -2, 0, 11, 5.5, colors.cyan);
    shape(c, colors.cyan, [7, 0, 15, -6, 15, 6]);
    ellipse(c, -7, -1.5, 1.3, 1.3, '#ffffff');
    c.restore();
  }

  function drawPenguin(c) {
    const still = reduced();
    const walking = !still && (pen.mode === 'walk' || (pen.mode === 'idle' && fishes.length > 0 && pen.t <= 0));
    const happy = pen.mode === 'happy';
    const eating = pen.mode === 'eat';

    const tilt = walking ? Math.sin(pen.phase) * .11 : happy && !still ? Math.sin(clock * 16) * .09 : 0;
    const hop = happy && !still ? Math.abs(Math.sin(clock * 8)) * 7 : 0;
    const breathe = still || walking ? 0 : Math.sin(clock * 2.2) * .014;
    const bow = eating ? (still ? 5 : 3 + Math.abs(Math.sin(clock * 9)) * 6) : 0;
    const flap = happy ? (still ? .85 : .6 + Math.sin(clock * 22) * .45) : walking ? .28 : .12;
    const look = pen.face * 3.5;

    ellipse(c, pen.x, FLOOR + 2, 26 - hop, 5, 'rgba(22,35,26,.12)');

    c.save();
    c.translate(pen.x, FLOOR - hop);
    const lift = walking ? Math.sin(pen.phase) * 3 : 0;
    ellipse(c, -11, -1 - Math.max(0, lift), 9, 4.5, colors.gold);
    ellipse(c, 11, -1 - Math.max(0, -lift), 9, 4.5, colors.gold);

    c.rotate(tilt);
    c.scale(1 - breathe, 1 + breathe);
    // Flippers, body, belly
    for (const side of [-1, 1]) {
      c.save();
      c.translate(side * 21, -44);
      c.rotate(-side * flap);
      ellipse(c, side * 3, 14, 6, 17, colors.ink);
      c.restore();
    }
    ellipse(c, 0, -37, 26, 35, colors.ink);
    ellipse(c, look * .6, -28, 18.5, 24, '#ffffff');
    // Face
    c.translate(look, bow);
    ellipse(c, -8, -54, 9, 10, '#ffffff');
    ellipse(c, 8, -54, 9, 10, '#ffffff');
    if (happy || (!still && pen.blink < 0)) {
      c.strokeStyle = colors.ink;
      c.lineWidth = 2;
      c.lineCap = 'round';
      for (const side of [-1, 1]) {
        c.beginPath();
        c.arc(side * 7.5, -53, 3, Math.PI, Math.PI * 2);
        c.stroke();
      }
    } else {
      ellipse(c, -7.5, -54, 2.8, 3.2, colors.ink);
      ellipse(c, 7.5, -54, 2.8, 3.2, colors.ink);
      ellipse(c, -6.6, -55.2, .9, .9, '#ffffff');
      ellipse(c, 8.4, -55.2, .9, .9, '#ffffff');
    }
    c.globalAlpha = .55;
    ellipse(c, -14, -46, 3.6, 2.4, colors.pink);
    ellipse(c, 14, -46, 3.6, 2.4, colors.pink);
    c.globalAlpha = 1;
    shape(c, colors.gold, [-6, -49, 6, -49, look * .7, -40]);
    c.restore();
  }

  function drawHeart(c, h) {
    c.save();
    c.translate(h.x, h.y);
    c.globalAlpha = clamp((1.4 - h.age) * 1.6, 0, 1);
    c.beginPath();
    c.moveTo(0, 5);
    c.bezierCurveTo(-11, -2, -6, -10, 0, -4);
    c.bezierCurveTo(6, -10, 11, -2, 0, 5);
    c.fillStyle = colors.pink;
    c.fill();
    c.restore();
  }

  function draw() {
    const c = ui.ctx;
    if (!c || !ui.canvas.width) return;
    const k = ui.canvas.width / W;
    c.setTransform(k, 0, 0, k, 0, 0);
    c.clearRect(0, 0, W, H);

    c.save();
    jarPath(c);
    c.clip();
    drawScenery(c);
    for (const f of fishes) drawFish(c, f);
    drawPenguin(c);
    for (const h of hearts) drawHeart(c, h);
    if (!reduced()) for (const f of flakes) ellipse(c, f.x, f.y, f.r, f.r, '#ffffff');
    c.restore();

    // Glass, glint, lid and base
    jarPath(c);
    c.strokeStyle = 'rgba(27,154,170,.45)';
    c.lineWidth = 3;
    c.stroke();
    c.beginPath();
    c.moveTo(28, 150);
    c.bezierCurveTo(24, 70, 50, 34, 104, 24);
    c.strokeStyle = 'rgba(255,255,255,.75)';
    c.lineWidth = 5;
    c.lineCap = 'round';
    c.stroke();
    ellipse(c, 160, 10, 24, 6, colors.gold);
    c.fillStyle = colors.ink;
    c.fillRect(4, 214, 312, 12);
    c.fillStyle = colors.gold;
    c.fillRect(12, 226, 296, 8);
  }

  // ── Loop ───────────────────────────────────────────────────────────────────
  function frame(now) {
    raf = 0;
    if (paused || !ui) return;
    const dt = last ? clamp((now - last) / 1000, 0, .05) : 0;
    last = now;
    update(dt);
    sinceSave += dt;
    if (sinceSave > 15) {
      sinceSave = 0;
      save();
      if (pen.mode === 'idle' || pen.mode === 'walk') say(summary());
    }
    updateMeters();
    draw();
    if (busy()) raf = window.requestAnimationFrame(frame);
    else last = 0;
  }

  function kick() {
    if (!ui || paused) return;
    updateMeters();
    if (!raf && !document.hidden) raf = window.requestAnimationFrame(frame);
  }

  function stop() {
    if (raf) window.cancelAnimationFrame(raf);
    raf = 0;
    last = 0;
  }

  function resize() {
    if (!ui) return;
    const cssW = ui.canvas.clientWidth;
    if (!cssW) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(cssW * dpr), h = Math.round(cssW * dpr * H / W);
    if (ui.canvas.width !== w || ui.canvas.height !== h) {
      ui.canvas.width = w;
      ui.canvas.height = h;
    }
    draw(); // resizing clears the canvas, so repaint even while paused
  }

  // ── Input: tap or stroke the penguin, tap elsewhere to call it over ────────
  function toScene(e) {
    const r = ui.canvas.getBoundingClientRect();
    return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height };
  }
  function onPenguin(p) {
    return Math.abs(p.x - pen.x) <= 36 && p.y >= FLOOR - 82 && p.y <= FLOOR + 10;
  }
  function bindPointer(canvas) {
    let press = null;
    canvas.addEventListener('pointerdown', e => {
      if (e.button > 0 || paused) return;
      const p = toScene(e);
      press = { id: e.pointerId, x: p.x, y: p.y, lx: p.x, ly: p.y, stroke: 0, petted: false, moved: false };
    });
    canvas.addEventListener('pointermove', e => {
      const p = toScene(e);
      canvas.style.cursor = onPenguin(p) ? 'grab' : 'pointer';
      if (!press || e.pointerId !== press.id) return;
      // A mouse released outside the canvas never sends pointerup here.
      if (e.pointerType === 'mouse' && !(e.buttons & 1)) { press = null; return; }
      if (Math.abs(p.x - press.x) + Math.abs(p.y - press.y) > 10) press.moved = true;
      if (onPenguin(p)) press.stroke += Math.abs(p.x - press.lx) + Math.abs(p.y - press.ly);
      press.lx = p.x;
      press.ly = p.y;
      if (press.stroke > 45) { press.stroke = 0; press.petted = true; pet(); }
    });
    canvas.addEventListener('pointerup', e => {
      if (!press || e.pointerId !== press.id) return;
      const done = press;
      press = null;
      if (done.petted || done.moved || paused) return;
      const p = toScene(e);
      if (onPenguin(p)) pet(); else lookAt(p.x);
    });
    canvas.addEventListener('pointercancel', () => { press = null; });
  }

  // ── DOM ────────────────────────────────────────────────────────────────────
  function build() {
    const root = document.createElement('div');
    root.className = 'room-penguin';
    root.innerHTML =
      '<div class="pg-card">' +
        '<div class="pg-eyebrow">Terrarium</div>' +
        '<h2 class="pg-title">The penguin</h2>' +
        '<div class="pg-stage" data-noswipe>' +
          '<canvas class="pg-canvas" role="img" aria-label="A small penguin in a glass terrarium"></canvas>' +
        '</div>' +
        '<p class="pg-status" aria-live="polite"></p>' +
        '<div class="pg-meters">' +
          '<span id="pg-tummy-label">Tummy</span>' +
          '<div class="pg-meter pg-tummy" role="meter" aria-labelledby="pg-tummy-label" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
          '<span id="pg-mood-label">Mood</span>' +
          '<div class="pg-meter pg-mood" role="meter" aria-labelledby="pg-mood-label" aria-valuemin="0" aria-valuemax="100"><i></i></div>' +
        '</div>' +
        '<div class="pg-actions">' +
          '<button type="button" class="pg-btn pg-feed">Feed a fish</button>' +
          '<button type="button" class="pg-btn pg-pet">Pet</button>' +
        '</div>' +
        '<p class="pg-hint">Stroke the penguin to pet it. Tap the snow to call it over.</p>' +
        '<p class="pg-note" hidden>This browser is blocking storage, so the penguin will forget this visit.</p>' +
      '</div>';
    const q = s => root.querySelector(s);
    const canvas = q('.pg-canvas');
    const refs = {
      root, canvas, ctx: canvas.getContext('2d'),
      status: q('.pg-status'), note: q('.pg-note'),
      tummy: q('.pg-tummy'), mood: q('.pg-mood'),
    };
    q('.pg-feed').addEventListener('click', () => { if (!paused) feed(); });
    q('.pg-pet').addEventListener('click', () => { if (!paused) pet(); });
    bindPointer(canvas);
    return refs;
  }

  function mount(el) {
    if (!el) return;
    paused = false;
    if (ui) { // already built: just move it
      if (ui.root.parentNode !== el) el.appendChild(ui.root);
      resize();
      kick();
      return;
    }
    const now = Date.now();
    const stored = Store.load();
    remembers = stored.ok;
    state = Logic.sanitize(stored.data, now);
    const away = now - state.at;
    Logic.advance(state, now);

    ui = build();
    el.appendChild(ui.root);
    colors = readColors(ui.root);
    ui.note.hidden = remembers;
    motionQuery = window.matchMedia ? window.matchMedia('(prefers-reduced-motion: reduce)') : null;
    if (motionQuery && motionQuery.addEventListener) {
      motionQuery.addEventListener('change', () => { resize(); kick(); });
    }
    flakes = Array.from({ length: 22 }, () => ({ x: rand(30, W - 30), y: rand(18, FLOOR), r: rand(.8, 2), v: rand(7, 16) }));

    if (window.ResizeObserver) new window.ResizeObserver(resize).observe(ui.canvas);
    else window.addEventListener('resize', resize);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) { save(); stop(); } else kick();
    });
    window.addEventListener('pagehide', save);

    say(away > 6 * 3600000 ? 'Welcome back! Your penguin missed you.' : summary());
    updateMeters();
    resize();
    kick();
  }

  function pause() {
    paused = true;
    stop();
    if (ui) save();
  }

  function resume() {
    paused = false;
    if (!ui) return;
    Logic.advance(state, Date.now());
    say(summary());
    resize();
    kick();
  }

  window.Rooms = window.Rooms || {};
  window.Rooms.penguin = { title: 'Penguin', mount, pause, resume, _logic: Logic };
})();
