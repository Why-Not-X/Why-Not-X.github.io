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

  // ── Touch swipe ──
  let t0 = null;
  const world = document.getElementById('world');
  world.addEventListener('touchstart', e => {
    if (!isGrid() || modalOpen() || e.touches.length !== 1) { t0 = null; return; }
    if (e.target.closest('#c, .zoom-controls, input, textarea, select, [data-noswipe]')) { t0 = null; return; }
    const el = cur.el, t = e.touches[0];
    t0 = {
      x: t.clientX, y: t.clientY,
      atTop: el.scrollTop <= 2, atBottom: el.scrollTop + el.clientHeight >= el.scrollHeight - 2,
    };
  }, { passive: true });
  world.addEventListener('touchend', e => {
    if (!t0) return;
    const t = e.changedTouches[0], dx = t.clientX - t0.x, dy = t.clientY - t0.y;
    const s = t0; t0 = null;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 55) return;
    if (Math.abs(dx) > Math.abs(dy) * 1.2) step(dx < 0 ? 1 : -1, 0);
    else if (dy < 0 && s.atBottom) step(0, 1);
    else if (dy > 0 && s.atTop) step(0, -1);
  }, { passive: true });

  // ── Trackpad horizontal swipe ──
  let wheelLock = 0;
  world.addEventListener('wheel', e => {
    if (!isGrid() || modalOpen() || e.target.closest('#c')) return;
    if (Math.abs(e.deltaX) < 40 || Math.abs(e.deltaX) < Math.abs(e.deltaY) * 1.5) return;
    const now = Date.now();
    if (now < wheelLock) return;
    wheelLock = now + 800;
    step(e.deltaX > 0 ? 1 : -1, 0);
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
