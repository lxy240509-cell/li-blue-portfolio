const test = require('node:test');
const assert = require('node:assert/strict');
const { Layer } = require('../effects.js');
function context() {
  let calls = 0;
  return new Proxy({ get calls() { return calls; }, globalAlpha: 1 }, {
    get(target, key) {
      if (key in target) return target[key];
      if (key === 'createRadialGradient') return (...args) => {
        assert(args.every(Number.isFinite)); return { addColorStop() {} };
      };
      return (...args) => {
        calls++;
        for (const n of args) if (typeof n === 'number') assert(Number.isFinite(n), String(key));
        if (key === 'ellipse') { assert(args[2] > 0); assert(args[3] > 0); }
      };
    }
  });
}
test('both effect styles render all action, projectile and impact states with finite geometry', () => {
  const c = context(), layer = new Layer(c);
  for (const kind of ['frog', 'chiang']) {
    const f = { kind, x: 550, y: 90, face: 1, actionTime: .3, action: 'special' };
    const fighters = [f, { ...f, kind: kind === 'frog' ? 'chiang' : 'frog' }];
    for (const action of ['skill', 'special', 'ultimate']) for (const time of [0, .1, .5, 1]) {
      layer.drawAura({ ...f, action, actionTime: time }, 575);
    }
    layer.drawProjectile({ kind, x: 600, y: 80, vx: 450, radius: 22, age: .4 }, 575);
    for (const type of ['hit', 'block', 'skill', 'projectilePop', 'bubbleBounce', 'ultimateImpact']) {
      layer.handle({ type, kind, fighter: 0, x: 550, y: 80, face: 1, move: 'special', strong: true }, fighters);
    }
  }
  for (let i = 0; i < 60; i++) { layer.update(1 / 60); layer.draw(575); }
  assert(c.calls > 100); assert.equal(layer.items.length, 0);
});
test('effects pause without advancing and cap active instances for mobile performance', () => {
  const c = context(), layer = new Layer(c, { lite: true });
  for (let i = 0; i < 200; i++) layer.handle({ type: 'hit', fighter: 0, x: i, y: 80 }, [{ kind: 'frog' }]);
  assert(layer.items.length <= 18);
  layer.update(0); assert(layer.items.every(e => e.age === 0));
  layer.update(1); assert.equal(layer.items.length, 0);
  layer.clear(); assert.equal(layer.items.length, 0);
});
