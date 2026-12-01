const test = require('node:test');
const assert = require('node:assert/strict');
const { Match, DT, DATA } = require('../core.js');

function game(options = {}) { const m = new Match({ mode: 'local', ...options }); tick(m, 160); m.drainEvents(); return m; }
function tick(m, count, a = {}, b = {}) { for (let i = 0; i < count; i++) m.step(DT, [a, b]); }
function close(m) { m.fighters[0].x = 450; m.fighters[1].x = 558; }
function rng(seed) { return () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; }; }

test('two unique fighters, either selectable, with an immobile countdown', () => {
  const m = new Match({ character: 'chiang', mode: 'local' });
  assert.deepEqual(m.fighters.map(f => f.kind), ['chiang', 'frog']);
  tick(m, 60, { move: 1, attack: true });
  assert.equal(m.phase, 'countdown'); assert.equal(m.fighters[0].x, 330); assert.equal(m.fighters[1].hp, 1100);
  tick(m, 100); assert.equal(m.phase, 'fight');
});

test('movement stays inside the stage and a two-stage jump lands', () => {
  const m = game(); tick(m, 2000, { move: -1 }); assert.equal(m.fighters[0].x, 50);
  m.step(DT, [{ jump: true }, {}]); tick(m, 10); m.step(DT, [{ jump: true }, {}]);
  assert.equal(m.fighters[0].jumps, 2); const vy = m.fighters[0].vy;
  m.step(DT, [{ jump: true }, {}]); assert(m.fighters[0].vy < vy, 'a third jump must not reset vertical velocity');
  tick(m, 100); assert.equal(m.fighters[0].y, 0); assert.equal(m.fighters[0].jumps, 0);
});

test('normal attacks have range and create a three-hit chain', () => {
  const far = game(); tick(far, 20, { attack: true }); assert.equal(far.fighters[1].hp, 1000);
  const m = game(); close(m); tick(m, 39, { attack: true });
  assert(m.fighters[1].hp <= 912); assert.equal(m.fighters[0].combo, 3);
  assert(m.drainEvents().filter(e => e.type === 'hit').length >= 2);
});

test('facing guard reduces damage by 85%, while rear attacks bypass guard', () => {
  const m = game(); close(m); const [a, b] = m.fighters;
  b.guard = true; b.face = -1;
  assert(m.damage(b, a, 100, 100)); assert.equal(b.hp, 985);
  b.invuln = 0; b.guard = true; b.face = 1;
  assert(m.damage(b, a, 100, 100)); assert.equal(b.hp, 885);
});

test('dash has a cooldown and a short invulnerability window', () => {
  const m = game(); const [a, b] = m.fighters;
  m.step(DT, [{ dash: true }, {}]); assert.equal(a.action, 'dash'); assert(a.invuln > 0);
  assert.equal(m.damage(a, b, 100, 100), false); assert.equal(a.hp, a.maxHp);
  tick(m, 16); const cooldown = a.dashCooldown;
  m.step(DT, [{ dash: true }, {}]); assert.notEqual(a.action, 'dash'); assert(a.dashCooldown < cooldown);
});

test('projectiles travel, damage the opponent and expire', () => {
  const m = game(); m.fighters[0].x = 350; m.fighters[1].x = 720;
  tick(m, 1, { skill: true }); assert(m.fighters[0].energy < 17);
  tick(m, 70); assert(m.fighters[1].hp < m.fighters[1].maxHp); assert.equal(m.fighters[0].hp, m.fighters[0].maxHp);
  tick(m, 180); assert.equal(m.projectiles.length, 0);
});

test('skills require sufficient energy, spend it once and enforce cooldown', () => {
  const m = game(); const f = m.fighters[0]; f.energy = 0;
  m.step(DT, [{ skill: true, special: true, ultimate: true }, {}]); assert.equal(f.action, 'idle');
  f.energy = 30; m.step(DT, [{ special: true }, {}]); assert.equal(f.action, 'special'); assert(f.energy < 6);
  const cooldown = f.specialCooldown; tick(m, 50, { special: true }); assert(f.specialCooldown < cooldown); assert.notEqual(f.action, 'special');
});

test('both special moves connect; the uppercut launches the opponent', () => {
  for (const character of ['frog', 'chiang']) {
    const m = game({ character }); close(m); m.fighters[0].energy = 50;
    m.step(DT, [{ special: true }, {}]); tick(m, 12);
    assert(m.fighters[1].hp < 1000, `${character} special should connect`);
    assert(m.fighters[1].y > 0, `${character} special should launch`);
  }
});

test('ultimate requires full energy, breaks guard, and has bounded range', () => {
  const m = game(); close(m); const [a, b] = m.fighters;
  a.energy = 99; m.step(DT, [{ ultimate: true }, {}]); assert.notEqual(a.action, 'ultimate');
  a.energy = 100; m.step(DT, [{ ultimate: true }, { guard: true }]); assert.equal(a.action, 'ultimate'); assert(a.energy < 1);
  tick(m, 72, {}, { guard: true }); assert.equal(b.hp, 715);
  const far = game(); far.fighters[0].x = 60; far.fighters[1].x = 1200; far.fighters[0].energy = 100;
  tick(far, 1, { ultimate: true }); tick(far, 40); assert.equal(far.fighters[1].hp, 1000);
});

test('pause freezes timer, physics, energy and countdown', () => {
  const m = game(); m.paused = true;
  const before = JSON.stringify({ timer: m.timer, fighters: m.fighters, time: m.time });
  tick(m, 400, { move: 1, attack: true });
  assert.equal(JSON.stringify({ timer: m.timer, fighters: m.fighters, time: m.time }), before);
});

test('knockout preserves score between rounds and ends at two wins', () => {
  const m = game(); m.fighters[1].hp = 0; tick(m, 130);
  assert.equal(m.phase, 'roundOver'); assert.deepEqual(m.wins, [1, 0]);
  m.newRound(); assert.equal(m.round, 2); assert.equal(m.fighters[1].hp, 1000); assert.deepEqual(m.wins, [1, 0]);
  tick(m, 160); m.fighters[1].hp = 0; tick(m, 130);
  assert.equal(m.phase, 'matchOver'); assert.deepEqual(m.wins, [2, 0]); assert.equal(m.newRound(), false);
});

test('timeout awards the healthier fighter and replays a draw', () => {
  const m = game(); m.timer = DT / 2; m.fighters[0].hp = 400;
  tick(m, 130); assert.deepEqual(m.wins, [0, 1]);
  const draw = game(); draw.timer = DT / 2; tick(draw, 130);
  assert.equal(draw.koWinner, null); assert.deepEqual(draw.wins, [0, 0]); assert.equal(draw.phase, 'roundOver');
});

test('computer opponents finish a round on all three difficulties', () => {
  for (const difficulty of ['easy', 'normal', 'hard']) {
    const m = new Match({ difficulty, random: rng(178), mode: 'ai' });
    tick(m, 6200);
    assert.equal(m.phase, 'roundOver', `${difficulty} must reach a result`);
    assert(m.fighters[0].hp < 1000, `${difficulty} AI must land real attacks`);
    assert.equal(m.wins[1], 1);
  }
});

test('long randomized duels maintain finite positions, bounded resources and scores', () => {
  const r = rng(20261031), m = game();
  for (let step = 0; step < 24000; step++) {
    if (m.phase === 'matchOver') break;
    if (m.phase === 'roundOver') m.newRound();
    const inputs = [0, 1].map(() => ({ move: r() < .5 ? 1 : -1, attack: r() < .4, skill: r() < .05, special: r() < .04, jump: r() < .025, dash: r() < .02, guard: r() < .07, ultimate: r() < .025 }));
    m.step(DT, inputs);
    for (const f of m.fighters) {
      for (const key of ['x', 'y', 'vx', 'vy', 'hp', 'energy']) assert(Number.isFinite(f[key]), key);
      assert(f.x >= 50 && f.x <= 1230); assert(f.y >= 0); assert(f.energy >= 0 && f.energy <= 100); assert(f.hp >= 0 && f.hp <= f.maxHp);
      assert(DATA[f.kind]);
    }
    assert(m.wins.every(n => n >= 0 && n <= 2));
  }
});


test('character maximum health follows the selected fighter and resets every round', () => {
  for (const character of ['frog', 'chiang']) {
    const m = game({ character }), frog = m.fighters.find(f => f.kind === 'frog'), chiang = m.fighters.find(f => f.kind === 'chiang');
    assert.equal(frog.maxHp, 1100); assert.equal(frog.hp, 1100); assert.equal(chiang.maxHp, 1000);
    frog.hp = 100; m.phase = 'roundOver'; m.newRound();
    assert.equal(m.fighters.find(f => f.kind === 'frog').hp, 1100);
  }
});
test('uppercut deals rounded 1.35x damage and launches strongly on either player side', () => {
  for (const character of ['chiang', 'frog']) {
    const m = game({ character }); close(m);
    const attacker = m.fighters.find(f => f.kind === 'chiang'), target = m.fighters.find(f => f.kind === 'frog');
    attacker.energy = 50;
    const inputs = [{}, {}]; inputs[attacker.index] = { special: true };
    m.step(DT, inputs); tick(m, 9);
    assert.equal(target.maxHp - target.hp, 176); assert(target.vy > 600);
    const hit = m.drainEvents().find(e => e.type === 'hit');
    assert.equal(hit.kind, 'chiang'); assert.equal(hit.move, 'special');
  }
});
test('frog fires three bouncing projectiles; chiang fires one faster straight blade', () => {
  const patterns = {};
  for (const character of ['frog', 'chiang']) {
    const m = game({ character }); m.fighters[0].x = 100; m.fighters[1].x = 1200;
    m.step(DT, [{ skill: true }, {}]); tick(m, 12);
    patterns[character] = m.projectiles.map(p => ({ ...p }));
    assert(m.projectiles.every(p => p.damage > 0 && Number.isFinite(p.vy)));
    if (character === 'frog') {
      const p = m.projectiles[0]; p.y = p.radius - 1; p.vy = -100;
      tick(m, 1); assert.equal(p.bounces, 0); assert(p.vy > 0); assert.equal(p.y, p.radius);
      assert(m.drainEvents().some(e => e.type === 'bubbleBounce'));
    }
  }
  assert.equal(patterns.frog.length, 3); assert.equal(patterns.chiang.length, 1);
  assert(patterns.frog.every(p => p.damage === 28 && p.bounces === 1));
  assert.equal(patterns.chiang[0].vy, 0); assert(Math.abs(patterns.chiang[0].vx) > Math.abs(patterns.frog[0].vx));
});
test('frog ultimate pulses three times and covers both sides; chiang ultimate only hits forward', () => {
  const frog = game(); frog.fighters[0].x = 650; frog.fighters[1].x = 500;
  frog.fighters[0].face = 1; frog.fighters[0].action = 'run'; frog.fighters[0].energy = 100;
  frog.step(DT, [{ ultimate: true }, {}]); tick(frog, 75);
  assert.equal(frog.fighters[1].hp, 715);
  assert.equal(frog.drainEvents().filter(e => e.type === 'ultimateImpact').length, 3);
  for (const forward of [false, true]) {
    const m = game({ character: 'chiang' }); m.fighters[0].x = 600; m.fighters[1].x = forward ? 1100 : 200;
    m.fighters[0].face = 1; m.fighters[0].action = 'run'; m.fighters[0].energy = 100;
    m.step(DT, [{ ultimate: true }, {}]); tick(m, 55);
    assert.equal(m.fighters[1].hp, forward ? 780 : 1100);
    assert.equal(m.drainEvents().filter(e => e.type === 'ultimateImpact').length, 1);
  }
});
test('timeouts compare health percentages rather than unequal raw health pools', () => {
  const m = game(); m.fighters[0].hp = 660; m.fighters[1].hp = 620; m.timer = DT / 2; tick(m, 130);
  assert.equal(m.koWinner, 1);
  const draw = game(); draw.fighters[0].hp = 550; draw.fighters[1].hp = 500; draw.timer = DT / 2; tick(draw, 130);
  assert.equal(draw.koWinner, null);
});
