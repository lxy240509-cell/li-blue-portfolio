/* Multi-pointer controls. Every finger has its own lifetime; no simulated key events. */
(function () {
  'use strict';
  const buttons = Array.from(document.querySelectorAll('[data-touch]'));
  const root = document.getElementById('touch-controls');
  const pointers = new Map(), edges = new Set();
  const once = new Set(['jump', 'dash', 'ultimate']);
  let active = false;
  const available = !!((window.matchMedia && window.matchMedia('(any-pointer: coarse)').matches) ||
    (window.navigator && window.navigator.maxTouchPoints > 0));
  document.body.classList.toggle('touch-device', available);
  function actions() { return new Set(Array.from(pointers.values(), p => p.action)); }
  function sync() {
    const down = actions();
    for (const button of buttons) {
      const on = down.has(button.dataset.touch);
      button.classList.toggle('is-held', on);
      button.setAttribute('aria-pressed', String(on));
    }
  }
  function clear() {
    const old = Array.from(pointers.entries());
    pointers.clear(); edges.clear(); sync();
    for (const [id, p] of old) {
      try { if (p.button.hasPointerCapture && p.button.hasPointerCapture(id)) p.button.releasePointerCapture(id); } catch {}
    }
  }
  function begin(id, button) {
    if (!active) return;
    const action = button.dataset.touch, wasDown = actions().has(action);
    pointers.set(id, { action, button });
    if (once.has(action) && !wasDown) edges.add(action);
    sync();
  }
  function end(id) {
    if (!pointers.has(id)) return;
    pointers.delete(id);
    // Keep a short tap queued until the next simulation tick; cancellation clears it.
    sync();
  }
  function release(e) { end(e.pointerId); }
  for (const button of buttons) {
    button.addEventListener('pointerdown', e => {
      if (!active || e.button !== undefined && e.button !== 0) return;
      e.preventDefault(); begin(e.pointerId, button);
      try { button.setPointerCapture(e.pointerId); } catch {}
    });
    button.addEventListener('pointerup', release);
    button.addEventListener('pointercancel', e => { end(e.pointerId); edges.delete(button.dataset.touch); });
    button.addEventListener('lostpointercapture', release);
    button.addEventListener('contextmenu', e => e.preventDefault());
    if (!window.PointerEvent) {
      button.addEventListener('touchstart', e => {
        if (!active) return;
        e.preventDefault();
        for (const t of e.changedTouches) begin(t.identifier, button);
      }, { passive: false });
      button.addEventListener('touchend', e => {
        e.preventDefault();
        for (const t of e.changedTouches) end(t.identifier);
      }, { passive: false });
      button.addEventListener('touchcancel', clear, { passive: true });
    }
  }
  window.addEventListener('pointerup', release);
  window.addEventListener('pointercancel', e => {
    const p = pointers.get(e.pointerId);
    if (p) edges.delete(p.action);
    end(e.pointerId);
  });
  window.addEventListener('blur', clear);
  window.addEventListener('orientationchange', clear);
  document.addEventListener('visibilitychange', () => { if (document.hidden) clear(); });
  function update(f) {
    for (const [action, cost, cooldown] of [['skill', 14, f.skillCooldown], ['special', 25, f.specialCooldown], ['ultimate', 100, 0]]) {
      const button = buttons.find(b => b.dataset.touch === action), ready = f.energy >= cost && cooldown <= 0;
      button.classList.toggle('unavailable', !ready);
      button.classList.toggle('is-ready', action === 'ultimate' && ready);
      document.getElementById('touch-' + action + '-state').textContent =
        cooldown > 0 ? cooldown.toFixed(1) + 's' : action === 'ultimate' && ready ? '点击释放' : cost + ' 能量';
    }
  }
  window.ArenaTouch = {
    available, clear, update,
    setActive(value) {
      active = !!value; clear();
      document.body.classList.toggle('touch-playing', active && available);
      root.setAttribute('aria-hidden', String(!active || !available));
    },
    read() {
      const down = actions(), input = { move: Number(down.has('right')) - Number(down.has('left')) };
      for (const action of ['guard', 'attack', 'skill', 'special']) input[action] = down.has(action);
      for (const action of once) input[action] = edges.has(action);
      edges.clear(); return input;
    }
  };
  root.setAttribute('aria-hidden', 'true');
})();
