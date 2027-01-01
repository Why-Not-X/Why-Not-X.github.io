// ── Grid / "world" navigation ────────────────────────────────────────────────
// Rooms are declared in index.html as .room[data-id][data-name][data-x][data-y].
// Adding a room = add a div with new coordinates; nothing here needs to change.
(function () {
  const root = document.documentElement;
  const camera = document.getElementById('camera');
  const rooms = [...document.querySelectorAll('.room')].map(el => ({
    el, id: el.dataset.id, name: el.dataset.name, x: +el.dataset.x, y: +el.dataset.y,
  }));
  rooms.forEach(r => { r.el.style.setProperty('--rx', r.x); r.el.style.setProperty('--ry', r.y); });

  const isGrid = () => root.classList.contains('grid');
  const modalOpen = () => document.getElementById('modal-backdrop').classList.contains('open');
  const at = (x, y) => rooms.find(r => r.x === x && r.y === y);
  const byId = id => rooms.find(r => r.id === id);
  let cur = byId('hero') || rooms[0];

  // ── Dock (minimap + view toggle) and edge arrows ──
  const dock = document.createElement('div');
  dock.id = 'dock';
  dock.innerHTML = '<div id="minimap" aria-label="Room map"></div><button id="view-toggle" type="button"></button>';
  document.body.appendChild(dock);
  const minimap = dock.querySelector('#minimap');
  const toggle = dock.querySelector('#view-toggle');

  const dirs = {
    left:  { dx: -1, dy: 0, glyph: '‹' }, right: { dx: 1, dy: 0, glyph: '›' },
    up:    { dx: 0, dy: -1, glyph: '˄' }, down:  { dx: 0, dy: 1, glyph: '˅' },
  };
  const edges = {};
  Object.entries(dirs).forEach(([k, d]) => {
    const b = document.createElement('button');
    b.className = 'edge edge-' + k; b.type = 'button';
    b.innerHTML = d.glyph + '<span class="edge-label"></span>';
    b.addEventListener('click', () => step(d.dx, d.dy));
    document.body.appendChild(b);
    edges[k] = b;
  });

  const xs = rooms.map(r => r.x), ys = rooms.map(r => r.y);
  const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
  minimap.style.gridTemplateColumns = `repeat(${maxX - minX + 1}, 14px)`;
  for (let y = minY; y <= maxY; y++) for (let x = minX; x <= maxX; x++) {
    const r = at(x, y);
    if (!r) { minimap.appendChild(document.createElement('span')); continue; }
    const b = document.createElement('button');
    b.type = 'button'; b.title = r.name; b.setAttribute('aria-label', 'Go to ' + r.name);
    b.dataset.id = r.id;
    b.addEventListener('click', () => go(r));
    minimap.appendChild(b);
  }

  function refreshUI() {
    minimap.querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.id === cur.id));
    Object.entries(dirs).forEach(([k, d]) => {
      const n = at(cur.x + d.dx, cur.y + d.dy);
      edges[k].classList.toggle('show', !!n);
      if (n) { edges[k].querySelector('.edge-label').textContent = n.name; edges[k].setAttribute('aria-label', 'Go to ' + n.name); }
    });
    toggle.textContent = isGrid() ? 'Classic view' : 'Map view';
  }

  function go(room, opts) {
    cur = room;
    if (isGrid()) {
      if (opts && opts.instant) { camera.style.transition = 'none'; }
      camera.style.setProperty('--cx', room.x);
      camera.style.setProperty('--cy', room.y);
      if (opts && opts.instant) { camera.offsetWidth; camera.style.transition = ''; }
      rooms.forEach(r => r === room ? r.el.removeAttribute('inert') : r.el.setAttribute('inert', ''));
      try { history.replaceState(null, '', room.id === 'hero' ? location.pathname + location.search : '#' + room.id); } catch (e) {}
    }
    refreshUI();
  }

  function step(dx, dy) {
    const n = at(cur.x + dx, cur.y + dy);
    if (n) go(n);
  }

  // ── Keyboard ──
  document.addEventListener('keydown', e => {
    if (!isGrid() || modalOpen() || e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable) return;
    const k = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (!k) return;
    if (k[1] !== 0) {
      if (e.repeat) return;
      const el = cur.el;
      const more = k[1] > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 2;
      if (more) return; // let the room scroll first
    }
    e.preventDefault();
    step(k[0], k[1]);
  });

  // ── Swipe: finger, mouse drag, or trackpad ──
  const world = document.getElementById('world');
  const NO_SWIPE = '#c, .zoom-controls, input, textarea, select, [data-noswipe]';

  // Can anything between the pointer and the room still scroll this way? (dy: 1 = down)
  function canScroll(target, dy) {
    for (let el = target; el && el !== world; el = el.parentElement) {
      if (el.scrollHeight <= el.clientHeight + 2) continue;
      if (!/auto|scroll/.test(getComputedStyle(el).overflowY)) continue;
      if (dy > 0 ? el.scrollTop + el.clientHeight < el.scrollHeight - 2 : el.scrollTop > 2) return true;
    }
    return false;
  }

  let drag = null, swallowClick = false;
  function startDrag(x, y, target) {
    drag = null;
    if (!isGrid() || modalOpen() || target.closest(NO_SWIPE)) return;
    drag = { x, y, target, axis: null, dist: 0 };
  }
  // Returns true once the gesture is a swipe (the caller then blocks scrolling/selecting).
  function moveDrag(x, y) {
    if (!drag) return false;
    const dx = x - drag.x, dy = y - drag.y;
    if (!drag.axis) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 10) return false;
      drag.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      if (drag.axis === 'y' && canScroll(drag.target, dy < 0 ? 1 : -1)) { drag = null; return false; }
      camera.style.transition = 'none';
      root.classList.add('swiping');
    }
    drag.dist = drag.axis === 'x' ? dx : dy;
    const dir = drag.dist < 0 ? 1 : -1;
    const next = at(cur.x + (drag.axis === 'x' ? dir : 0), cur.y + (drag.axis === 'y' ? dir : 0));
    // Follow the pointer; resist when there's no room that way.
    camera.style.setProperty('--d' + drag.axis, (next ? drag.dist : drag.dist * .2) + 'px');
    return true;
  }
  function endDrag(cancelled) {
    const d = drag; drag = null;
    if (!d || !d.axis) return;
    camera.style.transition = '';
    root.classList.remove('swiping');
    camera.offsetWidth; // apply the transition before snapping
    camera.style.removeProperty('--dx');
    camera.style.removeProperty('--dy');
    if (cancelled || Math.abs(d.dist) < 70) return;
    const dir = d.dist < 0 ? 1 : -1;
    step(d.axis === 'x' ? dir : 0, d.axis === 'y' ? dir : 0);
  }

  world.addEventListener('touchstart', e => {
    if (e.touches.length !== 1) { endDrag(true); return; }
    startDrag(e.touches[0].clientX, e.touches[0].clientY, e.target);
  }, { passive: true });
  world.addEventListener('touchmove', e => {
    if (e.touches.length === 1 && moveDrag(e.touches[0].clientX, e.touches[0].clientY)) e.preventDefault();
  }, { passive: false });
  world.addEventListener('touchend', () => endDrag(false));
  world.addEventListener('touchcancel', () => endDrag(true));

  world.addEventListener('mousedown', e => {
    swallowClick = false;
    if (e.button === 0) startDrag(e.clientX, e.clientY, e.target);
  });
  window.addEventListener('mousemove', e => {
    if (e.buttons !== 1) { if (drag && drag.axis) endDrag(true); return; }
    if (moveDrag(e.clientX, e.clientY)) {
      e.preventDefault();
      swallowClick = true; // a drag that started on a link must not follow it
      window.getSelection().removeAllRanges();
    }
  });
  window.addEventListener('mouseup', () => endDrag(false));
  world.addEventListener('dragstart', e => { if (isGrid()) e.preventDefault(); });
  window.addEventListener('click', e => {
    if (swallowClick) { swallowClick = false; e.preventDefault(); e.stopPropagation(); }
  }, true);

  // Trackpad / wheel: one room per gesture, and only if the room was already
  // scrolled to its edge when the gesture began.
  let gesture = null, quiet;
  world.addEventListener('wheel', e => {
    if (!isGrid() || modalOpen() || e.ctrlKey || e.target.closest('#c, [data-noswipe]')) return;
    clearTimeout(quiet);
    quiet = setTimeout(() => { gesture = null; }, 220);
    if (!gesture) gesture = { x: 0, y: 0, done: false, down: canScroll(e.target, 1), up: canScroll(e.target, -1) };
    if (gesture.done) return;
    gesture.x += e.deltaX; gesture.y += e.deltaY;
    const ax = Math.abs(gesture.x), ay = Math.abs(gesture.y);
    if (Math.max(ax, ay) < 60) return;
    gesture.done = true;
    if (ax > ay) step(gesture.x > 0 ? 1 : -1, 0);
    else if (gesture.y > 0 ? !gesture.down : !gesture.up) step(0, gesture.y > 0 ? 1 : -1);
  }, { passive: true });

  // ── Links to rooms (nav, hero buttons) and hash changes ──
  document.addEventListener('click', e => {
    const a = e.target.closest('a[href^="#"]');
    if (!a || !isGrid()) return;
    const r = byId(a.getAttribute('href').slice(1));
    if (!r) return;
    e.preventDefault();
    go(r);
  });
  window.addEventListener('hashchange', () => {
    const r = byId(location.hash.slice(1));
    if (r && isGrid()) go(r);
  });

  // ── Classic <-> map view ──
  toggle.addEventListener('click', () => {
    const next = isGrid() ? 'classic' : 'grid';
    try { localStorage.setItem('view', next); } catch (e) {}
    if (next === 'classic') {
      root.classList.remove('grid');
      rooms.forEach(r => r.el.removeAttribute('inert'));
      camera.style.removeProperty('--cx'); camera.style.removeProperty('--cy');
      window.dispatchEvent(new Event('resize'));
      window.scrollTo({ top: cur.el.offsetTop, behavior: 'instant' });
      refreshUI();
    } else {
      root.classList.add('grid');
      window.dispatchEvent(new Event('resize'));
      go(cur, { instant: true });
    }
  });

  // ── Start ──
  const start = byId(location.hash.slice(1));
  if (isGrid()) go(start || cur, { instant: true });
  else { if (start) cur = start; refreshUI(); }
})();
