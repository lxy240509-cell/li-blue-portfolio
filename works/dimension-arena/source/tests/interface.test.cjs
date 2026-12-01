const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const core = require('../core.js');

// An instrumented DOM/canvas adapter exercises the actual frontend event handlers.
// This is a runtime smoke test, not a substitute for browser visual verification.
function frontend() {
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
    focus() {} scrollIntoView() {} setAttribute() {}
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
  for (const attr of ['mode', 'character', 'file']) {
    groups[attr] = Array.from(html.matchAll(new RegExp(`<button[^>]+data-${attr}="([^"]+)"[^>]*>`, 'g')), (m, i) => {
      const el = new Element(`${attr}-${m[1]}`); el.dataset[attr] = m[1]; el.tagName = 'BUTTON'; return el;
    });
  }
  const document = new Element('document');
  document.getElementById = id => { assert(elements[id], `DOM id missing: ${id}`); return elements[id]; };
  document.createElement = tag => new Element(tag);
  document.querySelectorAll = selector => selector.split(',').flatMap(part => { const attr = part.match(/data-(\w+)/)?.[1]; return attr ? groups[attr] : part.trim() === '#difficulty' ? [elements.difficulty] : []; });
  const window = new Element('window');
  const sandbox = vm.createContext({ ArenaCore: core, document, window, console, Math,
    Image: class { constructor() { this.complete = true; this.naturalWidth = 1536; } },
    requestAnimationFrame(fn) { raf = fn; } });
  vm.runInContext(fs.readFileSync('effects.js', 'utf8'), sandbox, { filename: 'effects.js' });
  vm.runInContext(fs.readFileSync('game.js', 'utf8'), sandbox, { filename: 'game.js' });
  let clock = 0;
  const frames = count => { for (let i = 0; i < count; i++) { clock += 1000 / 60; raf(clock); } };
  return { elements, document, window, groups, frames };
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

test('both health bars use each characters maximum health and show numeric health', () => {
  const ui = frontend(); ui.elements['start-button'].fire('click'); ui.frames(180);
  assert.equal(ui.elements['p1-hp'].style.transform, 'scaleX(1)');
  assert.equal(ui.elements['p1-health-text'].textContent, '1100 / 1100');
  assert.equal(ui.elements['p2-health-text'].textContent, '1000 / 1000');
});
