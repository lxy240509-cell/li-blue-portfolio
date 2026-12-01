const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../core.js');

// An instrumented DOM/canvas adapter exercises the actual frontend event handlers.
// This is a runtime smoke test, not a substitute for browser visual verification.
function frontend(touchDevice = false) {
  const html = fs.readFileSync('index.html', 'utf8');
  let raf;
  const context2d = new Proxy({}, { get: (target, key) => {
    if (key === 'createLinearGradient' || key === 'createRadialGradient') return () => ({ addColorStop() {} });
    if (key === 'measureText') return text => ({ width: text.length * 8 });
    if (!(key in target)) target[key] = () => {};
    return target[key];
  } });
  class Element {
    constructor(id, className = '') {
      this.id = id; this.listeners = {}; this.dataset = {}; this.style = {}; this.tagName = 'DIV'; this.open = false; this.disabled = false;
      const classes = new Set(className.split(' '));
      this.classList = { add: c => classes.add(c), remove: c => classes.delete(c), contains: c => classes.has(c), toggle(c, on) { if (on === undefined) on = !classes.has(c); if (on) classes.add(c); else classes.delete(c); return on; } };
    }
    getContext() { return context2d; }
    addEventListener(name, fn) { (this.listeners[name] ||= []).push(fn); }
    fire(name, event = {}) { for (const fn of this.listeners[name] || []) fn({ target: this, preventDefault() {}, ...event }); }
    focus() {} scrollIntoView() {} setAttribute(name, value) { (this.attributes ||= {})[name] = value; }
    setPointerCapture() {} hasPointerCapture() { return false; }
    querySelector(selector) { return new Element(selector); }
    showModal() { this.open = true; }
    close() { this.open = false; this.fire('close'); }
  }
  const elements = {};
  for (const tag of html.matchAll(/<[^>]+\sid="([^"]+)"[^>]*>/g)) {
    elements[tag[1]] = new Element(tag[1], tag[0].match(/class="([^"]+)"/)?.[1] || '');
    elements[tag[1]].tagName = tag[0].match(/^<([a-z]+)/)[1].toUpperCase();
  }
  elements.difficulty.value = 'normal'; elements.difficulty.parentElement = new Element('difficulty-setting');
  const groups = {};
  for (const attr of ['mode', 'character', 'file', 'touch']) {
    groups[attr] = Array.from(html.matchAll(new RegExp(`<button[^>]+data-${attr}="([^"]+)"[^>]*>`, 'g')), (m, i) => {
      const el = new Element(`${attr}-${m[1]}`); el.dataset[attr] = m[1]; el.tagName = 'BUTTON'; return el;
    });
  }
  const document = new Element('document');
  document.body = new Element('body');
  document.getElementById = id => { assert(elements[id], `DOM id missing: ${id}`); return elements[id]; };
  document.createElement = tag => new Element(tag);
  document.querySelectorAll = selector => selector.split(',').flatMap(part => { const attr = part.match(/data-(\w+)/)?.[1]; return attr ? groups[attr] : part.trim() === '#difficulty' ? [elements.difficulty] : []; });
  const window = new Element('window');
  window.matchMedia = () => ({ matches: touchDevice });
  window.navigator = { maxTouchPoints: touchDevice ? 5 : 0 };
  window.PointerEvent = function PointerEvent() {};
  const matches = [];
  class ObservedMatch extends core.Match { constructor(options) { super(options); matches.push(this); } }
  const sandbox = vm.createContext({ ArenaCore: { ...core, Match: ObservedMatch }, document, window, console, Math,
    Image: class { constructor() { this.complete = true; this.naturalWidth = 1536; } },
    requestAnimationFrame(fn) { raf = fn; } });
  vm.runInContext(fs.readFileSync('touch.js', 'utf8'), sandbox, { filename: 'touch.js' });
  vm.runInContext(fs.readFileSync('effects.js', 'utf8'), sandbox, { filename: 'effects.js' });
  vm.runInContext(fs.readFileSync('game.js', 'utf8'), sandbox, { filename: 'game.js' });
  let clock = 0;
  const frames = count => { for (let i = 0; i < count; i++) { clock += 1000 / 60; raf(clock); } };
  return { elements, document, window, groups, frames, matches, touch: window.ArenaTouch };
}

test('frontend initializes, switches character files, and starts a real match', () => {
  const ui = frontend(); ui.frames(2);
  ui.groups.file[1].fire('click'); assert.equal(ui.elements['file-name'].textContent, '蒋介石');
  ui.groups.character[1].fire('click'); ui.elements['start-button'].fire('click');
  ui.frames(180);
  assert.equal(ui.elements['p1-name'].textContent, '蒋介石');
  assert(!ui.elements.hud.classList.contains('hidden'));
  assert(ui.elements['menu-overlay'].classList.contains('hidden'));
  assert.equal(ui.elements['announcement'].classList.contains('hidden'), true);
  assert.equal(ui.elements.difficulty.disabled, true);
});

test('pause, help, window blur and lobby return recover cleanly', () => {
  const ui = frontend(); ui.elements['start-button'].fire('click'); ui.frames(180);
  ui.elements['pause-button'].fire('click'); assert(!ui.elements['pause-overlay'].classList.contains('hidden'));
  ui.elements['resume-button'].fire('click'); assert(ui.elements['pause-overlay'].classList.contains('hidden'));
  ui.elements['controls-button'].fire('click'); assert(ui.elements['guide-dialog'].open);
  ui.elements['guide-done'].fire('click'); assert(!ui.elements['guide-dialog'].open);
  ui.window.fire('blur'); assert(!ui.elements['pause-overlay'].classList.contains('hidden'));
  ui.elements['quit-button'].fire('click');
  assert(!ui.elements['menu-overlay'].classList.contains('hidden')); assert(ui.elements.hud.classList.contains('hidden'));
  assert.equal(ui.elements.difficulty.disabled, false);
});

test('computer result screen allows the next round and a complete rematch', () => {
  const ui = frontend(); ui.elements['start-button'].fire('click');
  ui.frames(7000); assert(!ui.elements['result-overlay'].classList.contains('hidden'));
  assert.match(ui.elements['result-title'].textContent, /拿下一局/);
  ui.elements['next-button'].fire('click'); ui.frames(180); assert.equal(ui.elements['round-label'].textContent, 'ROUND 02');
  ui.frames(7000); assert.match(ui.elements['result-title'].textContent, /赢得对决/);
  ui.elements['next-button'].fire('click'); ui.frames(180); assert.equal(ui.elements['round-label'].textContent, 'ROUND 01');
  assert(ui.elements['result-overlay'].classList.contains('hidden'));
});

test('local two-player mode and keyboard handlers run without missing DOM references', () => {
  const ui = frontend(); ui.groups.mode[1].fire('click'); ui.elements['start-button'].fire('click'); ui.frames(180);
  assert.equal(ui.elements['p2-type'].textContent, 'PLAYER 02');
  for (const code of ['KeyD', 'ArrowLeft']) ui.document.fire('keydown', { code });
  ui.frames(65);
  for (const code of ['KeyD', 'ArrowLeft']) ui.document.fire('keyup', { code });
  for (const code of ['KeyJ', 'Numpad1', 'KeyU', 'Digit4', 'KeyK', 'Numpad2', 'KeyL', 'Digit3', 'KeyI', 'Numpad5', 'KeyO', 'Digit6']) {
    ui.document.fire('keydown', { code }); ui.frames(2); ui.document.fire('keyup', { code });
  }
  ui.frames(60); assert(!ui.elements.hud.classList.contains('hidden'));
  ui.document.fire('keydown', { code: 'Escape' }); assert(!ui.elements['pause-overlay'].classList.contains('hidden'));
});

function finger(ui, action, id, phase = 'pointerdown') {
  const button = ui.groups.touch.find(b => b.dataset.touch === action);
  assert(button, action); button.fire(phase, { pointerId: id, button: 0 });
}
test('phone match accepts simultaneous movement, attacks and jump', () => {
  const ui = frontend(true); ui.elements['start-button'].fire('click'); ui.frames(180);
  assert(ui.document.body.classList.contains('touch-playing'));
  finger(ui, 'right', 1); finger(ui, 'attack', 2); finger(ui, 'jump', 3);
  const input = ui.touch.read();
  assert.equal(input.move, 1); assert.equal(input.attack, true); assert.equal(input.jump, true);
  const next = ui.touch.read(); assert.equal(next.jump, false); assert.equal(next.move, 1); assert.equal(next.attack, true);
  finger(ui, 'attack', 2, 'pointerup'); assert.equal(ui.touch.read().move, 1);
  ui.frames(60); assert(!ui.elements.hud.classList.contains('hidden'));
});
test('each pointer releases independently, including two fingers on one button', () => {
  const ui = frontend(true); ui.touch.setActive(true);
  finger(ui, 'left', 1); finger(ui, 'left', 2); finger(ui, 'guard', 3);
  finger(ui, 'left', 1, 'pointerup'); assert.equal(ui.touch.read().move, -1);
  ui.window.fire('pointerup', { pointerId: 2 }); const input = ui.touch.read();
  assert.equal(input.move, 0); assert.equal(input.guard, true);
  finger(ui, 'guard', 3, 'pointercancel'); assert.equal(ui.touch.read().guard, false);
});
test('short jump taps survive until a tick; cancellation clears them', () => {
  const ui = frontend(true); ui.touch.setActive(true);
  finger(ui, 'jump', 1); finger(ui, 'jump', 1, 'pointerup');
  assert.equal(ui.touch.read().jump, true); assert.equal(ui.touch.read().jump, false);
  finger(ui, 'jump', 2); finger(ui, 'jump', 2, 'pointercancel'); assert.equal(ui.touch.read().jump, false);
});
test('rotation, capture loss, pause and backgrounding clear held touches', () => {
  const ui = frontend(true); ui.elements['start-button'].fire('click'); ui.frames(180);
  finger(ui, 'right', 1); finger(ui, 'attack', 2); ui.window.fire('orientationchange');
  assert.equal(ui.touch.read().move, 0); assert.equal(ui.touch.read().attack, false);
  finger(ui, 'left', 4); finger(ui, 'left', 4, 'lostpointercapture'); assert.equal(ui.touch.read().move, 0);
  finger(ui, 'guard', 5); ui.elements['touch-pause'].fire('click'); assert.equal(ui.touch.read().guard, false);
  assert(!ui.elements['pause-overlay'].classList.contains('hidden'));
  ui.elements['resume-button'].fire('click'); finger(ui, 'attack', 6);
  ui.document.hidden = true; ui.document.fire('visibilitychange');
  assert.equal(ui.touch.read().attack, false); assert(!ui.elements['pause-overlay'].classList.contains('hidden'));
  ui.elements['quit-button'].fire('click'); assert(!ui.document.body.classList.contains('touch-playing'));
});
test('skill buttons reflect cooldown, energy and a ready ultimate', () => {
  const ui = frontend(true);
  ui.touch.update({ energy: 10, skillCooldown: .7, specialCooldown: 0 });
  assert.equal(ui.elements['touch-skill-state'].textContent, '0.7s');
  assert(ui.groups.touch.find(b => b.dataset.touch === 'ultimate').classList.contains('unavailable'));
  ui.touch.update({ energy: 100, skillCooldown: 0, specialCooldown: 0 });
  assert.equal(ui.elements['touch-ultimate-state'].textContent, '点击释放');
  assert(ui.groups.touch.find(b => b.dataset.touch === 'ultimate').classList.contains('is-ready'));
});
test('touch help pauses and resumes; desktop keeps its keyboard layout', () => {
  const phone = frontend(true); phone.elements['start-button'].fire('click'); phone.frames(180);
  finger(phone, 'right', 1); phone.elements['touch-guide'].fire('click');
  assert(phone.elements['guide-dialog'].open); assert.equal(phone.touch.read().move, 0);
  phone.elements['guide-done'].fire('click'); phone.frames(10);
  assert(phone.elements['pause-overlay'].classList.contains('hidden'));
  const desktop = frontend(); desktop.elements['start-button'].fire('click');
  assert(!desktop.document.body.classList.contains('touch-playing'));
});

test('real combat receives held direction and exactly one jump per touch press', () => {
  const ui = frontend(true); ui.elements['start-button'].fire('click'); ui.frames(180);
  const f = ui.matches[0].fighters[0], start = f.x;
  finger(ui, 'right', 1); finger(ui, 'jump', 2); ui.frames(4);
  assert(f.x > start); assert(f.y > 0); assert.equal(f.jumps, 1);
  ui.frames(6); assert.equal(f.jumps, 1, 'holding jump must not trigger the second jump');
  finger(ui, 'jump', 2, 'pointerup'); finger(ui, 'jump', 3); ui.frames(3);
  assert.equal(f.jumps, 2);
  finger(ui, 'right', 1, 'pointerup'); finger(ui, 'attack', 4); ui.frames(20);
  assert(f.combo >= 1, 'touch attack must reach the combat engine');
});

test('both health bars use each characters maximum health and show numeric health', () => {
  const ui = frontend(); ui.elements['start-button'].fire('click'); ui.frames(180);
  assert.equal(ui.elements['p1-hp'].style.transform, 'scaleX(1)');
  assert.equal(ui.elements['p1-health-text'].textContent, '1100 / 1100');
  assert.equal(ui.elements['p2-health-text'].textContent, '1000 / 1000');
});
