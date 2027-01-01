// ── Play rooms ───────────────────────────────────────────────────────────────
// Each rooms/<id>/room.js registers window.Rooms[id] = { mount, pause, resume }.
// A room is mounted the first time it is seen, and only runs while on screen.
// Works for both the map view and the classic scroll view.
(function () {
  const slots = [...document.querySelectorAll('.play-room[data-room]')].map(section => ({
    section, room: (window.Rooms || {})[section.dataset.room],
    mount: section.querySelector('.play-mount'), mounted: false, visible: false, running: false,
  })).filter(s => s.room);

  function sync(s) {
    const shouldRun = s.visible && !document.hidden;
    if (shouldRun === s.running) return;
    s.running = shouldRun;
    if (shouldRun) {
      if (!s.mounted) { s.mounted = true; s.room.mount(s.mount); }
      s.room.resume();
    } else {
      s.room.pause();
    }
  }

  if (!window.IntersectionObserver) {
    slots.forEach(s => { s.visible = true; sync(s); });
    return;
  }
  // A neighbouring room touches the screen edge with zero area, so require some.
  const observer = new IntersectionObserver(entries => entries.forEach(e => {
    const s = slots.find(x => x.section === e.target);
    s.visible = e.isIntersecting && e.intersectionRatio > 0.01;
    sync(s);
  }), { threshold: [0, 0.02, 0.1] });
  slots.forEach(s => observer.observe(s.section));
  document.addEventListener('visibilitychange', () => slots.forEach(sync));
})();
