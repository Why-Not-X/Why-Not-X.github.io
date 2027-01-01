// ── Whiteboard room ─────────────────────────────────────────────────────────
// Registers window.Rooms['whiteboard'] = { title, mount(el), pause(), resume() }.
// Strokes are vector data in a fixed 1000 × 1000 board space, so a drawing made
// on a phone looks the same on a desktop. Storage sits behind a small adapter
// (see createLocalStorageAdapter) so a shared backend can be added later.
(function () {
  'use strict';

  const BOARD = 1000;               // logical board is BOARD × BOARD units
  const MAX_POINTS = 1500;          // per stroke; longer strokes are split
  const MIN_STEP = 2;               // board units between recorded points
  const ERASER_SCALE = 3;           // eraser is wider than the pen at each size
  const STORAGE_KEY = 'whiteboard.strokes.v1';

  // Stored strokes keep the colour *key*, so the theme can change later and a
  // server can check it against a short allow-list.
  const COLORS = {
    ink:  { label: 'Black', hex: '#16231a' },
    teal: { label: 'Teal',  hex: '#1B9AAA' },
    pink: { label: 'Pink',  hex: '#EF476F' },
    mint: { label: 'Green', hex: '#06D6A0' },
    gold: { label: 'Gold',  hex: '#FFC43D' },
  };
  const SIZES = [
    { label: 'Thin', width: 5 },
    { label: 'Medium', width: 11 },
    { label: 'Thick', width: 24 },
  ];

  // ── Stroke data ──────────────────────────────────────────────────────────
  const clampCoord = n => Math.max(0, Math.min(BOARD, Math.round(n)));
  const newId = () => Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 8);

  // Returns a clean copy of a stroke, or null if it isn't one. Everything read
  // from storage goes through this (and so should anything from a server).
  function sanitize(s) {
    if (!s || typeof s !== 'object') return null;
    if (s.tool !== 'pen' && s.tool !== 'eraser') return null;
    if (!Object.prototype.hasOwnProperty.call(COLORS, s.color)) return null;
    if (!Number.isFinite(s.width) || s.width < 1 || s.width > 200) return null;
    const p = s.points;
    if (!Array.isArray(p) || p.length < 2 || p.length % 2 || p.length > MAX_POINTS * 2) return null;
    if (!p.every(Number.isFinite)) return null;
    return {
      id: typeof s.id === 'string' ? s.id.slice(0, 40) : newId(),
      tool: s.tool, color: s.color, width: s.width, points: p.map(clampCoord),
    };
  }

  // ── Storage adapter ──────────────────────────────────────────────────────
  // The contract, all async:
  //   load()        → the saved strokes, oldest first
  //   add(strokes)  → append them
  //   remove(ids)   → delete by id
  // `shared` says whether other visitors can see what's saved.
  function createLocalStorageAdapter(key) {
    const read = () => {
      try {
        const data = JSON.parse(window.localStorage.getItem(key));
        return data && Array.isArray(data.strokes) ? data.strokes.map(sanitize).filter(Boolean) : [];
      } catch (e) { return []; }
    };
    // Throws when storage is full or blocked; the model reports that to the UI.
    const write = strokes => window.localStorage.setItem(key, JSON.stringify({ v: 1, strokes }));
    return {
      shared: false,
      async load() { return read(); },
      async add(strokes) { write(read().concat(strokes)); },
      async remove(ids) {
        const gone = new Set(ids);
        write(read().filter(s => !gone.has(s.id)));
      },
    };
  }

  // ── Model: the stroke list, undo and clear ───────────────────────────────
  function createModel(storage, onChange, onSaveError) {
    let strokes = [];
    let cleared = null;             // what Clear removed, until the next stroke
    let queue = Promise.resolve();  // keeps writes in order, even if they're slow
    const save = op => { queue = queue.then(op).catch(onSaveError); };

    return {
      get strokes() { return strokes; },
      canUndo: () => strokes.length > 0 || cleared !== null,
      canClear: () => strokes.length > 0,
      settled: () => queue,

      load() {
        queue = queue.then(() => storage.load()).then(saved => {
          // Keep anything drawn while we were still loading, on top.
          const have = new Set(saved.map(s => s.id));
          strokes = saved.concat(strokes.filter(s => !have.has(s.id)));
          onChange('reset');
        }).catch(onSaveError);
        return queue;
      },
      add(stroke) {
        strokes.push(stroke);
        cleared = null;
        save(() => storage.add([stroke]));
        onChange('add', stroke);
      },
      undo() {
        if (cleared) {
          const back = cleared;
          cleared = null;
          strokes = back;
          save(() => storage.add(back));
        } else if (strokes.length) {
          const last = strokes.pop();
          save(() => storage.remove([last.id]));
        } else return;
        onChange('reset');
      },
      clear() {
        if (!strokes.length) return;
        const ids = strokes.map(s => s.id);
        cleared = strokes;
        strokes = [];
        save(() => storage.remove(ids));
        onChange('reset');
      },
    };
  }

  // ── Rendering ────────────────────────────────────────────────────────────
  // Smooth line: quadratic curves that pass through the midpoints between the
  // recorded points. The context is already scaled to board units.
  function drawStroke(ctx, s) {
    const p = s.points, n = p.length / 2;
    ctx.globalCompositeOperation = s.tool === 'eraser' ? 'destination-out' : 'source-over';
    ctx.strokeStyle = ctx.fillStyle = COLORS[s.color].hex;
    ctx.lineWidth = s.width;
    ctx.lineCap = ctx.lineJoin = 'round';
    ctx.beginPath();
    if (n === 1) {
      ctx.arc(p[0], p[1], s.width / 2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.moveTo(p[0], p[1]);
      for (let i = 1; i < n - 1; i++) {
        const x = p[i * 2], y = p[i * 2 + 1];
        ctx.quadraticCurveTo(x, y, (x + p[i * 2 + 2]) / 2, (y + p[i * 2 + 3]) / 2);
      }
      ctx.lineTo(p[n * 2 - 2], p[n * 2 - 1]);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
  }

  // ── The room ─────────────────────────────────────────────────────────────
  let view = null;        // the mounted instance
  let paused = false;

  const button = (cls, label, inner, attrs) =>
    `<button type="button" class="${cls}" aria-label="${label}" title="${label}" ${attrs || ''}>${inner}</button>`;

  function markup() {
    const swatches = Object.entries(COLORS).map(([key, c]) => button(
      'wb-btn wb-color', c.label, `<span class="wb-swatch" style="background:${c.hex}"></span>`,
      `data-color="${key}"`)).join('');
    const sizes = SIZES.map((s, i) => button(
      'wb-btn wb-size', s.label + ' line', `<span class="wb-dot wb-dot-${i}"></span>`,
      `data-size="${i}"`)).join('');
    return `
      <div class="room-whiteboard">
        <header class="wb-head">
          <div class="wb-eyebrow">Draw by hand</div>
          <h2 class="wb-title">Whiteboard</h2>
        </header>
        <div class="wb-toolbar" role="toolbar" aria-label="Drawing tools">
          <div class="wb-group">${swatches}${button('wb-btn wb-text wb-eraser', 'Eraser', 'Eraser', 'data-eraser')}</div>
          <div class="wb-group">${sizes}</div>
          <div class="wb-group">
            ${button('wb-btn wb-text wb-undo', 'Undo', 'Undo')}
            ${button('wb-btn wb-text wb-clear', 'Clear the board', 'Clear')}
          </div>
        </div>
        <div class="wb-board" data-noswipe>
          <canvas class="wb-canvas" role="img" aria-label="Drawing area"></canvas>
        </div>
        <p class="wb-note">Drawings are only saved on this device for now. Nobody else can see them yet.</p>
        <p class="wb-warn" role="status"></p>
      </div>`;
  }

  function mount(el, options) {
    if (!el || (view && view.host === el && el.contains(view.root))) return;
    if (view) view.destroy();
    el.innerHTML = markup();
    view = createView(el, (options && options.storage) || createLocalStorageAdapter(STORAGE_KEY));
  }

  function createView(host, storage) {
    const root = host.querySelector('.room-whiteboard');
    const board = root.querySelector('.wb-board');
    const canvas = root.querySelector('.wb-canvas');
    const ctx = canvas.getContext('2d');
    const cache = document.createElement('canvas');   // all finished strokes
    const cacheCtx = cache.getContext('2d');
    const undoBtn = root.querySelector('.wb-undo');
    const clearBtn = root.querySelector('.wb-clear');
    const warn = root.querySelector('.wb-warn');

    const pick = { color: 'ink', size: 1, eraser: false };
    let live = null;        // the stroke being drawn
    let pointer = null;     // id of the pointer drawing it
    let frame = 0;

    const model = createModel(storage, change, () => {
      warn.textContent = 'Couldn’t save (storage is full or blocked). New drawing may be gone after a reload.';
    });

    function paint() {
      frame = 0;
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (!canvas.width) return;
      ctx.drawImage(cache, 0, 0);
      if (live) {
        ctx.setTransform(canvas.width / BOARD, 0, 0, canvas.height / BOARD, 0, 0);
        drawStroke(ctx, live);
      }
    }
    const requestPaint = () => { if (!frame) frame = requestAnimationFrame(paint); };

    function rebuild() {
      cacheCtx.setTransform(1, 0, 0, 1, 0, 0);
      cacheCtx.clearRect(0, 0, cache.width, cache.height);
      cacheCtx.setTransform(cache.width / BOARD, 0, 0, cache.height / BOARD, 0, 0);
      model.strokes.forEach(s => drawStroke(cacheCtx, s));
      paint();
    }

    function change(kind, stroke) {
      if (kind === 'add' && cache.width) { drawStroke(cacheCtx, stroke); paint(); }
      else rebuild();
      undoBtn.disabled = !model.canUndo();
      clearBtn.disabled = !model.canClear();
    }

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 3);
      const size = Math.round(board.clientWidth * dpr);
      if (!size || size === canvas.width) return;   // hidden, or unchanged
      canvas.width = canvas.height = cache.width = cache.height = size;
      rebuild();
    }

    // ── Drawing ──
    function toBoard(e) {
      const r = canvas.getBoundingClientRect();
      return [
        clampCoord((e.clientX - r.left) / r.width * BOARD),
        clampCoord((e.clientY - r.top) / r.height * BOARD),
      ];
    }
    function startStroke(x, y) {
      const width = SIZES[pick.size].width;
      live = {
        id: newId(),
        tool: pick.eraser ? 'eraser' : 'pen',
        color: pick.color,
        width: pick.eraser ? width * ERASER_SCALE : width,
        points: [x, y],
      };
    }
    function extend(x, y, force) {
      const p = live.points;
      const dx = x - p[p.length - 2], dy = y - p[p.length - 1];
      if (force ? !(dx || dy) : dx * dx + dy * dy < MIN_STEP * MIN_STEP) return;
      if (p.length >= MAX_POINTS * 2) {             // carry on in a new stroke
        const end = p.slice(-2);
        model.add(live);
        startStroke(end[0], end[1]);
      }
      live.points.push(x, y);
    }
    function finish() {
      if (!live) return;
      const done = live;
      live = null;
      pointer = null;
      model.add(done);
    }

    canvas.addEventListener('pointerdown', e => {
      // One pointer at a time: a second finger or a resting palm is ignored.
      if (pointer !== null || (e.pointerType === 'mouse' && e.button !== 0)) return;
      e.preventDefault();
      resize();
      pointer = e.pointerId;
      try { canvas.setPointerCapture(e.pointerId); } catch (err) {}
      const [x, y] = toBoard(e);
      startStroke(x, y);
      requestPaint();
    });
    canvas.addEventListener('pointermove', e => {
      if (e.pointerId !== pointer) return;
      e.preventDefault();
      // Coalesced events give the full path of a fast stroke, where supported.
      const path = (e.getCoalescedEvents && e.getCoalescedEvents()) || [];
      (path.length ? path : [e]).forEach(ev => { const [x, y] = toBoard(ev); extend(x, y); });
      requestPaint();
    });
    canvas.addEventListener('pointerup', e => {
      if (e.pointerId !== pointer) return;
      const [x, y] = toBoard(e);
      extend(x, y, true);
      finish();
    });
    const stop = e => { if (e.pointerId === pointer) finish(); };
    canvas.addEventListener('pointercancel', stop);
    canvas.addEventListener('lostpointercapture', stop);
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    // Keep a trackpad scroll over the board from flipping to another room.
    board.addEventListener('wheel', e => e.stopPropagation(), { passive: true });

    // ── Toolbar ──
    function showPick() {
      root.querySelectorAll('[data-color]').forEach(b =>
        b.setAttribute('aria-pressed', String(!pick.eraser && b.dataset.color === pick.color)));
      root.querySelectorAll('[data-size]').forEach(b =>
        b.setAttribute('aria-pressed', String(+b.dataset.size === pick.size)));
      root.querySelector('.wb-eraser').setAttribute('aria-pressed', String(pick.eraser));
    }
    root.querySelector('.wb-toolbar').addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b || b.disabled) return;
      finish();
      if (b.dataset.color) { pick.color = b.dataset.color; pick.eraser = false; }
      else if (b.dataset.size !== undefined) pick.size = +b.dataset.size;
      else if (b.dataset.eraser !== undefined) pick.eraser = true;
      else if (b === undoBtn) model.undo();
      else if (b === clearBtn) model.clear();
      showPick();
    });

    // Ctrl/Cmd+Z, only while this room is the one on screen.
    function onKey(e) {
      if (paused || e.shiftKey || e.altKey || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z') return;
      if (root.closest('[inert]')) return;
      const t = e.target;
      if (t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable)) return;
      const r = root.getBoundingClientRect();
      if (r.bottom <= 0 || r.top >= window.innerHeight || r.right <= 0 || r.left >= window.innerWidth) return;
      e.preventDefault();
      finish();
      model.undo();
    }
    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', resize);
    const observer = window.ResizeObserver ? new ResizeObserver(resize) : null;
    if (observer) observer.observe(board);

    showPick();
    change('reset');
    resize();
    model.load();

    return {
      host, root, model, finish, resize, rebuild,
      stopPainting() { if (frame) { cancelAnimationFrame(frame); frame = 0; } },
      destroy() {
        finish();
        this.stopPainting();
        document.removeEventListener('keydown', onKey);
        window.removeEventListener('resize', resize);
        if (observer) observer.disconnect();
      },
    };
  }

  window.Rooms = window.Rooms || {};
  window.Rooms['whiteboard'] = {
    title: 'Whiteboard',
    mount,
    pause() {
      paused = true;
      if (view) { view.finish(); view.stopPainting(); }
    },
    resume() {
      paused = false;
      if (view) { view.resize(); view.rebuild(); }
    },
    // For tests and for a future backend adapter.
    internals: { BOARD, MAX_POINTS, COLORS, sanitize, createModel, createLocalStorageAdapter, drawStroke },
  };
})();
