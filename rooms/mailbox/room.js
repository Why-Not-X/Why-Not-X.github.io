// ── Mailbox room ─────────────────────────────────────────────────────────────
// Write a letter, fold it into an envelope, drop it in the mailbox.
// Visitor text is only ever written with textContent / .value, never as HTML.
(function () {
  'use strict';

  const CONFIG = {
    // URL that accepts a POST and answers with JSON. Empty = no delivery:
    // the room then never says a letter was sent and offers mailto: instead.
    endpoint: '',
    to: 'xander.callahan@colorado.edu',
  };
  const LIMITS = { name: 60, email: 254, message: 1500 };
  const MAILTO_WARN = 1900; // some mail apps cut off longer mailto: links
  const SEND_TIMEOUT = 15000;

  // Envelope offsets inside the scene, in px (see the geometry note in room.css).
  const SCALE = 0.55;
  const REST_Y = -155, SLOT_Y = -30, GONE_Y = 58;
  const at = (x, y) => `translate(${x}px, ${y}px) scale(${SCALE})`;

  // ── Text handling (no DOM) ──
  function clean(value, max, multiline) {
    let s = String(value == null ? '' : value)
      .replace(/\p{Surrogate}/gu, '') // lone halves would make encodeURIComponent throw
      .replace(/\r\n?/g, '\n');
    s = multiline
      ? s.replace(/[\u0000-\u0008\u000B-\u001F\u007F]/g, '')
      : s.replace(/[\u0000-\u001F\u007F\u2028\u2029]+/g, ' ');
    return s.trim().slice(0, max).replace(/\p{Surrogate}/gu, '');
  }

  function validate(raw) {
    const letter = {
      name: clean(raw.name, LIMITS.name, false),
      email: clean(raw.email, LIMITS.email + 1, false),
      message: clean(raw.message, LIMITS.message, true),
    };
    const errors = {};
    if (!letter.message) errors.message = 'Write a few words first.';
    if (letter.email && (letter.email.length > LIMITS.email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(letter.email))) {
      errors.email = "That email address doesn't look right. Fix it or leave it empty.";
    }
    return { ok: !Object.keys(errors).length, errors, letter };
  }

  const subjectOf = l => `A letter from ${l.name || 'a visitor to your website'}`;
  function bodyOf(l) {
    const sign = [l.name ? '— ' + l.name : '', l.email ? 'Reply to: ' + l.email : ''].filter(Boolean).join('\n');
    return sign ? `${l.message}\n\n${sign}` : l.message;
  }
  const mailtoHref = (to, l) =>
    `mailto:${to}?subject=${encodeURIComponent(subjectOf(l))}&body=${encodeURIComponent(bodyOf(l).replace(/\n/g, '\r\n'))}`;
  const plainText = (to, l) => `To: ${to}\nSubject: ${subjectOf(l)}\n\n${bodyOf(l)}`;

  // Resolves to 'unconfigured', 'sent' or 'failed'. 'sent' needs a 2xx JSON reply
  // that does not itself report a failure.
  async function deliver(letter, endpoint, fetchFn) {
    if (!endpoint) return 'unconfigured';
    const data = new FormData();
    // Leave blank optional fields out: a service may reject an empty email.
    if (letter.name) data.append('name', letter.name);
    if (letter.email) data.append('email', letter.email);
    data.append('subject', subjectOf(letter));
    data.append('message', letter.message);
    const abort = new AbortController();
    const timer = setTimeout(() => abort.abort(), SEND_TIMEOUT);
    try {
      const res = await fetchFn(endpoint, {
        method: 'POST', body: data, headers: { Accept: 'application/json' }, signal: abort.signal,
      });
      if (!res.ok) return 'failed';
      const reply = await res.json();
      const refused = !reply || [reply.success, reply.ok].some(v => v === false || v === 'false');
      return refused ? 'failed' : 'sent';
    } catch (e) {
      return 'failed';
    } finally {
      clearTimeout(timer);
    }
  }

  // ── DOM helpers ──
  function make(ns, tag, attrs, kids) {
    const node = ns ? document.createElementNS(ns, tag) : document.createElement(tag);
    Object.entries(attrs || {}).forEach(([k, v]) => {
      if (k === 'text') node.textContent = v; else node.setAttribute(k, v);
    });
    node.append(...kids);
    return node;
  }
  const h = (tag, attrs, ...kids) => make(null, tag, attrs, kids);
  const s = (tag, attrs, ...kids) => make('http://www.w3.org/2000/svg', tag, attrs, kids);
  const button = (cls, text) => h('button', { type: 'button', class: 'mb-btn ' + cls, text });

  // Focus without scrollIntoView, which would also shift the grid's clipped #world.
  function focusSoft(node) {
    node.focus({ preventScroll: true });
    reveal(node);
  }
  function reveal(node) {
    let box = node.parentElement;
    while (box && !(/auto|scroll/.test(getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight)) {
      box = box.parentElement;
    }
    const r = node.getBoundingClientRect();
    const view = box ? box.getBoundingClientRect() : { top: 0, bottom: window.innerHeight };
    const top = view.top + 70, bottom = view.bottom - 70; // clear the fixed nav and dock
    let by = 0;
    if (r.top < top) by = r.top - top;
    else if (r.bottom > bottom) by = Math.min(r.bottom - bottom, r.top - top);
    if (by) (box || window).scrollBy({ top: by, behavior: 'instant' });
  }

  // ── The room ──
  let room = null;    // controls for the mounted instance
  let paused = false;

  function build(el) {
    const uid = 'mb' + Math.random().toString(36).slice(2, 7);
    const motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)');
    const running = new Set();
    let step = 'write', run = 0, letter = null, trapped = false, drag = null;

    // Writing
    const message = h('textarea', { id: uid + 'm', class: 'mb-message', rows: 8, maxlength: LIMITS.message, placeholder: 'Write your letter here…', 'aria-describedby': uid + 'c ' + uid + 'e' });
    const count = h('p', { id: uid + 'c', class: 'mb-count' });
    const name = h('input', { id: uid + 'n', type: 'text', maxlength: LIMITS.name, autocomplete: 'name' });
    const email = h('input', { id: uid + 'r', type: 'email', maxlength: LIMITS.email, autocomplete: 'email', 'aria-describedby': uid + 'e' });
    const trap = h('input', { id: uid + 't', type: 'text', name: 'website', tabindex: '-1', autocomplete: 'off' });
    const error = h('p', { id: uid + 'e', class: 'mb-error', role: 'alert' });
    const form = h('form', { class: 'mb-paper', novalidate: '' },
      h('p', { class: 'mb-salutation', text: 'Dear Xander,' }),
      h('label', { class: 'mb-sr', for: uid + 'm', text: 'Your letter' }),
      message, count,
      h('div', { class: 'mb-field' }, h('label', { for: uid + 'n', text: 'From (optional)' }), name),
      h('div', { class: 'mb-field' }, h('label', { for: uid + 'r', text: 'Your email, if you want a reply (optional)' }), email),
      h('div', { class: 'mb-trap', 'aria-hidden': 'true' }, h('label', { for: uid + 't', text: 'Leave this empty' }), trap),
      error,
      h('button', { type: 'submit', class: 'mb-btn mb-primary', text: 'Fold it up' }));

    // Folding and posting
    const faces = [0, 1, 2].map(i => h('div', { class: 'mb-page mb-page-' + i }));
    const panels = faces.map((page, i) => h('div', { class: 'mb-panel mb-panel-' + i },
      h('div', { class: 'mb-face mb-face-front' }, page),
      h('div', { class: 'mb-face mb-face-back' })));
    const sheet = h('div', { class: 'mb-sheet' }, ...panels);
    const back = h('div', { class: 'mb-env-back' });
    const flap = h('div', { class: 'mb-env-flap' },
      s('svg', { viewBox: '0 0 260 160' }, s('path', { d: 'M1 1 H259 L130 96 Z' })));
    const from = h('span', { class: 'mb-env-from' });
    const front = h('div', { class: 'mb-env-front' },
      s('svg', { viewBox: '0 0 260 160' },
        s('path', { d: 'M1 1 L130 92 L259 1 V159 H1 Z' }),
        s('path', { class: 'mb-crease', d: 'M1 159 L108 78 M259 159 L152 78' })),
      h('span', { class: 'mb-env-to', text: 'To: Xander' }), from,
      h('span', { class: 'mb-stamp', text: '✦' }));
    const seal = h('div', { class: 'mb-seal', text: '♥' });
    const envelope = h('div', { class: 'mb-envelope' }, back, flap, sheet, front, seal);
    const flag = s('g', { class: 'mb-flag' },
      s('rect', { x: 200, y: 76, width: 6, height: 52, rx: 2 }),
      s('rect', { x: 204, y: 76, width: 15, height: 22, rx: 2 }));
    const label = s('text', { class: 'mb-box-label', x: 110, y: 132, 'text-anchor': 'middle' });
    label.textContent = 'LETTERS';
    const mailbox = s('svg', { class: 'mb-mailbox', viewBox: '0 0 220 230' },
      s('ellipse', { class: 'mb-ground', cx: 110, cy: 225, rx: 62, ry: 5 }),
      s('rect', { class: 'mb-post', x: 98, y: 168, width: 24, height: 57 }),
      s('path', { class: 'mb-box', d: 'M20 76 C20 36 56 20 110 20 C164 20 200 36 200 76 V164 Q200 172 192 172 H28 Q20 172 20 164 Z' }),
      s('rect', { class: 'mb-slot', x: 32, y: 68, width: 156, height: 12, rx: 6 }),
      label, flag);
    const scene = h('div', { class: 'mb-scene', 'aria-hidden': 'true' }, mailbox, envelope);

    const hint = h('p', { class: 'mb-hint', text: 'Drag the envelope into the slot, tap it, or use the button.' });
    const dropBtn = button('mb-primary', 'Drop it in the mailbox');
    const backBtn = button('mb-quiet', 'Back to editing');
    const actions = h('div', { class: 'mb-actions' }, hint, dropBtn, backBtn);

    // Result
    const resultTitle = h('h3', { tabindex: '-1' });
    const resultText = h('p', {});
    const mailLink = h('a', { class: 'mb-btn mb-primary', text: 'Open it in my email app' });
    const mailNote = h('p', { class: 'mb-note' });
    const copyBtn = button('mb-secondary', 'Copy the letter');
    const copyStatus = h('p', { class: 'mb-note', role: 'status' });
    const copyBox = h('textarea', { class: 'mb-copybox', rows: 7, readonly: '', 'aria-label': 'Your letter, ready to copy' });
    const fallback = h('div', { class: 'mb-fallback' }, mailLink, copyBtn, mailNote, copyStatus, copyBox);
    const editBtn = button('mb-quiet', 'Edit letter');
    const newBtn = button('mb-quiet', 'Write another');
    const result = h('div', { class: 'mb-result' }, resultTitle, resultText, fallback,
      h('div', { class: 'mb-row' }, editBtn, newBtn));

    const live = h('p', { class: 'mb-sr', role: 'status' });
    const stage = h('div', { class: 'mb-stage', 'data-noswipe': '' }, form, scene, actions, result, live);
    const head = h('header', { class: 'mb-head' },
      h('div', { class: 'mb-eyebrow', text: 'Mailbox' }),
      h('h2', { class: 'mb-title', text: 'Write me a letter' }),
      h('p', { class: 'mb-desc', text: 'Write it, fold it, and drop it in the box.' }));

    el.classList.add('room-mailbox');
    el.classList.toggle('mb-paused', paused);
    el.append(head, stage);

    // ── State ──
    function setStep(next) {
      step = next;
      el.setAttribute('data-step', next);
      form.hidden = next !== 'write';
      scene.hidden = next === 'write';
      actions.hidden = next !== 'folding' && next !== 'post';
      hint.hidden = dropBtn.hidden = next !== 'post';
      result.hidden = next !== 'done';
    }

    function updateCount() { count.textContent = `${message.value.length} / ${LIMITS.message}`; }

    function reset() {
      run++;
      running.forEach(a => a.cancel());
      running.clear();
      drag = null;
      [envelope, sheet, ...panels, back, flap, front, seal, flag, mailbox].forEach(n => n.removeAttribute('style'));
      copyStatus.textContent = live.textContent = error.textContent = '';
      copyBox.hidden = true;
      message.removeAttribute('aria-invalid');
      email.removeAttribute('aria-invalid');
      setStep('write');
      updateCount();
    }

    // Animate between two style frames; resolves false if cancelled by reset().
    async function play(node, start, end, duration, easing) {
      if (motionQuery.matches || !node.animate) { Object.assign(node.style, end); return true; }
      const anim = node.animate([start, end], { duration, easing: easing || 'ease-in-out', fill: 'forwards' });
      running.add(anim);
      if (paused) anim.pause();
      try { await anim.finished; } catch (e) { return false; }
      Object.assign(node.style, end);
      anim.cancel();
      running.delete(anim);
      return true;
    }

    async function fold() {
      const mine = ++run;
      const stale = () => mine !== run;
      const sign = letter.name ? `\n\n— ${letter.name}` : '';
      faces.forEach(page => { page.textContent = `Dear Xander,\n\n${letter.message}${sign}`; });
      from.textContent = letter.name ? 'From: ' + letter.name : '';
      setStep('folding');
      live.textContent = 'Folding your letter into an envelope.';
      reveal(scene);
      focusSoft(backBtn);

      await play(sheet, { opacity: 0, transform: 'translateY(16px)' }, { opacity: 1, transform: 'translateY(0px)' }, 300);
      if (stale()) return;
      await play(panels[2], { transform: 'rotateX(0deg)' }, { transform: 'rotateX(180deg)' }, 550);
      if (stale()) return;
      await play(panels[0], { transform: 'rotateX(0deg)' }, { transform: 'rotateX(-180deg)' }, 550);
      if (stale()) return;
      await Promise.all([
        play(back, { opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'translateY(0px)' }, 400),
        play(front, { opacity: 0, transform: 'translateY(40px)' }, { opacity: 1, transform: 'translateY(0px)' }, 400),
        play(flap, { opacity: 0, transform: 'translateY(40px) rotateX(180deg)' }, { opacity: 1, transform: 'translateY(0px) rotateX(180deg)' }, 400),
      ]);
      if (stale()) return;
      await play(sheet, { transform: 'translateY(0px)' }, { transform: 'translateY(100px)' }, 500);
      if (stale()) return;
      await play(flap, { transform: 'rotateX(180deg)' }, { transform: 'rotateX(90deg)' }, 200, 'ease-in');
      if (stale()) return;
      flap.style.zIndex = 4; // from here on it lies over the front
      await play(flap, { transform: 'rotateX(90deg)' }, { transform: 'rotateX(0deg)' }, 220, 'ease-out');
      if (stale()) return;
      await play(seal, { transform: 'scale(0)' }, { transform: 'scale(1)' }, 250, 'cubic-bezier(.3, 1.6, .5, 1)');
      if (stale()) return;
      sheet.style.visibility = 'hidden';
      await Promise.all([
        play(envelope, { transform: 'translate(0px, 0px) scale(1)' }, { transform: at(0, REST_Y) }, 550),
        play(mailbox, { opacity: 0 }, { opacity: 1 }, 550),
      ]);
      if (stale()) return;
      setStep('post');
      live.textContent = 'Sealed. Drop it in the mailbox when you are ready.';
      focusSoft(dropBtn);
    }

    async function drop() {
      if (step !== 'post') return;
      const mine = ++run;
      const here = envelope.style.transform; // wherever it is now, dragged or resting
      setStep('dropping');
      await play(envelope, { transform: here }, { transform: at(0, SLOT_Y) }, 380, 'ease-in');
      if (mine !== run) return;
      // Same duration and easing for the move and the clip, so the bottom edge stays on the slot.
      await play(envelope,
        { transform: at(0, SLOT_Y), clipPath: 'inset(0% 0% 0% 0%)' },
        { transform: at(0, GONE_Y), clipPath: 'inset(0% 0% 100% 0%)' }, 450, 'linear');
      if (mine !== run) return;
      envelope.style.visibility = 'hidden';
      await play(flag, { transform: 'rotate(180deg)' }, { transform: 'rotate(360deg)' }, 500, 'cubic-bezier(.3, 1.5, .5, 1)');
      if (mine !== run) return;

      if (CONFIG.endpoint && !trapped) { setStep('sending'); live.textContent = 'Sending…'; }
      const outcome = await deliver(letter, trapped ? '' : CONFIG.endpoint, window.fetch.bind(window));
      if (mine !== run) return;
      finish(outcome);
    }

    function finish(outcome) {
      setStep('done');
      const copy = {
        unconfigured: ['In the box, but not sent yet',
          "This mailbox can't deliver on its own yet, so your letter hasn't left this page. To get it to Xander, open it in your email app and press send there."],
        failed: ["I couldn't confirm it was sent",
          'Something went wrong on the way. Your words are still here, so you can send it from your email app instead.'],
        sent: ['Your letter is on its way', 'The delivery service accepted it. Thank you for writing.'],
      }[outcome];
      resultTitle.textContent = copy[0];
      resultText.textContent = copy[1];
      fallback.hidden = outcome === 'sent';
      editBtn.hidden = outcome === 'sent';
      const href = mailtoHref(CONFIG.to, letter);
      mailLink.setAttribute('href', href);
      mailNote.textContent = (href.length > MAILTO_WARN
        ? 'This is a long letter and some email apps cut those off. Check it before sending, or copy it instead. '
        : '') + 'No email app? Copy it and send it to ' + CONFIG.to + '.';
      focusSoft(resultTitle);
    }

    async function copyLetter() {
      const text = plainText(CONFIG.to, letter);
      try {
        await navigator.clipboard.writeText(text);
        copyStatus.textContent = 'Copied.';
      } catch (e) {
        copyBox.value = text;
        copyBox.hidden = false;
        copyStatus.textContent = 'Select the text below and copy it.';
        focusSoft(copyBox);
        copyBox.select();
      }
    }

    // ── Events ──
    form.addEventListener('submit', e => {
      e.preventDefault();
      if (step !== 'write') return;
      const checked = validate({ name: name.value, email: email.value, message: message.value });
      message.setAttribute('aria-invalid', !!checked.errors.message);
      email.setAttribute('aria-invalid', !!checked.errors.email);
      error.textContent = Object.values(checked.errors).join(' ');
      if (!checked.ok) { focusSoft(checked.errors.message ? message : email); return; }
      letter = checked.letter;
      trapped = trap.value !== ''; // a filled trap is never posted to the endpoint
      fold();
    });
    message.addEventListener('input', updateCount);
    stage.addEventListener('keydown', e => {
      // Arrow keys move the text cursor here, not between rooms.
      if (/^Arrow/.test(e.key) && /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) e.stopPropagation();
    });
    dropBtn.addEventListener('click', () => drop());
    backBtn.addEventListener('click', () => { reset(); focusSoft(message); });
    editBtn.addEventListener('click', () => { reset(); focusSoft(message); });
    newBtn.addEventListener('click', () => { form.reset(); letter = null; reset(); focusSoft(message); });
    copyBtn.addEventListener('click', copyLetter);

    // Drag (mouse, touch, pen) through pointer events.
    function snapBack() {
      drag = null;
      const here = envelope.style.transform;
      envelope.style.transform = at(0, REST_Y);
      play(envelope, { transform: here }, { transform: at(0, REST_Y) }, 220);
    }
    envelope.addEventListener('pointerdown', e => {
      if (step !== 'post' || e.button !== 0 || drag) return;
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, dx: 0, dy: 0 };
      try { envelope.setPointerCapture(e.pointerId); } catch (err) {}
      e.preventDefault();
    });
    envelope.addEventListener('pointermove', e => {
      if (!drag || e.pointerId !== drag.id) return;
      drag.dx = e.clientX - drag.x;
      drag.dy = e.clientY - drag.y;
      envelope.style.transform = at(drag.dx, REST_Y + drag.dy);
    });
    envelope.addEventListener('pointerup', e => {
      if (!drag || e.pointerId !== drag.id) return;
      const { dx, dy } = drag;
      drag = null;
      const tapped = Math.hypot(dx, dy) < 6;
      const overSlot = Math.abs(dx) < 80 && REST_Y + dy > -75;
      if (tapped || overSlot) drop(); else snapBack();
    });
    envelope.addEventListener('pointercancel', () => { if (drag) snapBack(); });

    reset();

    return {
      el,
      pause() {
        el.classList.add('mb-paused');
        running.forEach(a => a.pause());
        if (drag) snapBack();
      },
      resume() {
        el.classList.remove('mb-paused');
        running.forEach(a => a.play());
      },
    };
  }

  window.Rooms = window.Rooms || {};
  window.Rooms['mailbox'] = {
    title: 'Mailbox',
    mount(el) {
      if (!room || room.el !== el) room = build(el);
    },
    pause() { paused = true; if (room) room.pause(); },
    resume() { paused = false; if (room) room.resume(); },
    // Exposed so the pure logic can be tested without a browser.
    _test: { CONFIG, LIMITS, clean, validate, subjectOf, bodyOf, mailtoHref, plainText, deliver },
  };
})();
