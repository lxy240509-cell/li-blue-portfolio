/* Fixed-step combat simulation. No browser dependencies; shared by the game and tests. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArenaCore = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const WIDTH = 1280, DT = 1 / 60;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const DATA = {
    frog: { name: '奶蛙', maxHp: 1100, speed: 285, height: 146, color: '#f1ce70', skill: '弹跳奶泡', special: '肚皮弹射', ultimate: '奶蛙 · 奶泡领域' },
    chiang: { name: '蒋介石', maxHp: 1000, uppercutMultiplier: 1.35, speed: 255, height: 166, color: '#efad75', skill: '破阵气劲', special: '铁拳升龙', ultimate: '铁拳 · 千军破阵' }
  };
  function fighter(kind, index) {
    return { kind, index, name: DATA[kind].name, x: index ? 950 : 330, y: 0, vx: 0, vy: 0, face: index ? -1 : 1,
      hp: DATA[kind].maxHp, maxHp: DATA[kind].maxHp, energy: 30, stun: 0, invuln: 0, action: 'idle', actionTime: 0, actionDuration: 0, hitDone: false, ultimatePulses: 0,
      attackCooldown: 0, skillCooldown: 0, specialCooldown: 0, dashCooldown: 0, jumps: 0, guard: false,
      combo: 0, comboClock: 0, hits: 0, hitClock: 0, flash: 0, aiClock: 0, aiInput: {}, runClock: 0 };
  }
  class Match {
    constructor(options = {}) {
      this.mode = options.mode || 'ai'; this.difficulty = options.difficulty || 'normal';
      this.kinds = options.character === 'chiang' ? ['chiang', 'frog'] : ['frog', 'chiang'];
      this.wins = [0, 0]; this.round = 0; this.events = []; this.rng = options.random || Math.random;
      this.paused = false; this.time = 0; this.newRound();
    }
    emit(type, detail = {}) { this.events.push({ type, ...detail }); }
    drainEvents() { return this.events.splice(0); }
    newRound() {
      if (this.phase === 'matchOver') return false;
      this.round++; this.fighters = this.kinds.map(fighter); this.projectiles = [];
      this.timer = 99; this.phase = 'countdown'; this.phaseTime = 2.6; this.koWinner = null;
      this.paused = false; this.emit('round', { round: this.round }); return true;
    }
    ai(me, other, dt) {
      me.aiClock -= dt;
      const hard = this.difficulty === 'hard', easy = this.difficulty === 'easy';
      if (me.aiClock > 0) return { ...me.aiInput, jump: false, dash: false, ultimate: false };
      me.aiClock = hard ? .10 : easy ? .34 : .19;
      const distance = Math.abs(me.x - other.x), toward = Math.sign(other.x - me.x), r = this.rng;
      const danger = this.projectiles.some(p => p.owner !== me.index && Math.abs(p.x - me.x) < 260 && Math.abs(p.y - (me.y + 80)) < 90);
      const closeAttack = other.action === 'attack' && distance < 160;
      const input = { move: distance > 105 ? toward : 0 };
      if (distance < 72 && r() < .32) input.move = -toward;
      if (distance < 150 && Math.abs(me.y - other.y) < 130 && r() < (easy ? .48 : .88)) input.attack = true;
      if (distance > 170 && distance < 800 && me.energy >= 14 && r() < (easy ? .22 : .64)) input.skill = true;
      if (distance < 240 && me.energy >= 25 && r() < (hard ? .62 : .25)) input.special = true;
      if (me.energy >= 100 && distance < 570) input.ultimate = true;
      if ((danger || closeAttack) && r() < (easy ? .22 : hard ? .8 : .5)) {
        if (danger && r() < .55) input.jump = true;
        else { input.guard = true; input.move = 0; }
      }
      if (distance > 350 && r() < (easy ? .05 : .25)) input.dash = true;
      if (r() < .06 || other.y > 90 && distance < 170 && r() < .45) input.jump = true;
      me.aiInput = input; return input;
    }
    begin(f, action, duration) {
      f.action = action; f.actionTime = 0; f.actionDuration = duration; f.hitDone = false;
      f.guard = false;
    }
    act(f, input) {
      if (f.stun > 0 || f.hp <= 0 || f.action !== 'idle' && f.action !== 'run' && f.action !== 'guard') return;
      if (input.ultimate && f.energy >= 100) {
        f.energy = 0; f.invuln = .95; f.ultimatePulses = 0; this.begin(f, 'ultimate', f.kind === 'frog' ? 1.24 : 1.15);
        this.emit('ultimate', { fighter: f.index, name: DATA[f.kind].ultimate, x: f.x }); return;
      }
      if (input.special && f.energy >= 25 && f.specialCooldown <= 0) {
        f.energy -= 25; f.specialCooldown = 3; this.begin(f, 'special', f.kind === 'frog' ? .72 : .64);
        if (f.kind === 'frog') { f.vx = f.face * 760; f.vy = 220; f.invuln = .3; }
        else { f.vy = 780; f.invuln = .2; }
        this.emit('skill', { fighter: f.index, kind: f.kind, move: 'special', name: DATA[f.kind].special }); return;
      }
      if (input.skill && f.energy >= 14 && f.skillCooldown <= 0) {
        f.energy -= 14; f.skillCooldown = f.kind === 'frog' ? 1.35 : .85; this.begin(f, 'skill', .4);
        this.emit('skill', { fighter: f.index, kind: f.kind, move: 'skill', name: DATA[f.kind].skill }); return;
      }
      if (input.attack && f.attackCooldown <= 0) {
        f.combo = f.comboClock > 0 ? f.combo % 3 + 1 : 1;
        f.comboClock = .85; f.attackCooldown = .25; this.begin(f, 'attack', f.combo === 3 ? .36 : .25);
        f.vx = f.face * (f.combo === 3 ? 210 : 110);
        this.emit('swing', { fighter: f.index, combo: f.combo }); return;
      }
      if (input.dash && f.dashCooldown <= 0) {
        f.dashCooldown = .85; f.invuln = .22; this.begin(f, 'dash', .23);
        f.vx = (input.move || f.face) * 900; this.emit('dash', { fighter: f.index }); return;
      }
      if (input.jump && f.jumps < 2) {
        f.vy = f.jumps === 0 ? 690 : 570; f.jumps++; this.emit('jump', { fighter: f.index, x: f.x, y: f.y });
      }
      f.guard = !!input.guard && f.y < 2;
      if (f.guard) { f.action = 'guard'; f.vx *= .5; }
      else if (input.move) { f.face = Math.sign(input.move); f.vx = f.face * DATA[f.kind].speed; f.action = 'run'; }
      else { f.action = 'idle'; f.vx *= .65; }
    }
    damage(target, attacker, amount, push, lift = 0, unblockable = false, info = {}) {
      if (target.invuln > 0 || target.hp <= 0) return false;
      const direction = Math.sign(target.x - attacker.x) || attacker.face;
      const blocking = target.guard && target.face === -direction && !unblockable;
      const actual = Math.round(amount * (blocking ? .15 : 1));
      target.hp = Math.max(0, target.hp - actual); target.energy = clamp(target.energy + (blocking ? 3 : 7), 0, 100);
      attacker.energy = clamp(attacker.energy + (blocking ? 3 : 10), 0, 100);
      target.stun = blocking ? .08 : .21; target.invuln = .085; target.flash = blocking ? .06 : .13;
      target.vx = direction * push * (blocking ? .3 : 1);
      if (!blocking) { target.vy = lift; target.guard = false; this.begin(target, 'hurt', .24); }
      if (!blocking) { attacker.hits = attacker.hitClock > 0 ? attacker.hits + 1 : 1; attacker.hitClock = 1.5; }
      this.emit(blocking ? 'block' : 'hit', { fighter: target.index, attacker: attacker.index, damage: actual,
        x: target.x, y: target.y + 90, kind: attacker.kind, move: info.move || attacker.action, hits: attacker.hits, strong: amount >= 120 });
      return true;
    }
    resolveAction(f, other, dt) {
      f.actionTime += dt;
      const t = f.actionTime;
      if (f.action === 'attack' && t >= .09 && !f.hitDone) {
        f.hitDone = true;
        const dx = other.x - f.x;
        if (Math.abs(dx) < (f.combo === 3 ? 164 : 136) && dx * f.face > -38 && Math.abs(other.y - f.y) < 125)
          this.damage(other, f, f.combo === 3 ? 82 : 44, f.combo === 3 ? 470 : 160, f.combo === 3 ? 220 : 0);
      }
      if (f.action === 'skill' && t >= .18 && !f.hitDone) {
        f.hitDone = true;
        if (f.kind === 'frog') {
          for (let i = 0; i < 3; i++) this.projectiles.push({
            owner: f.index, kind: f.kind, x: f.x + f.face * (72 - i * 26), y: f.y + 64 + i * 18,
            vx: f.face * (450 - i * 20), vy: 115 + i * 20, radius: 22, damage: 28, bounces: 1, life: 2.5, age: 0
          });
        } else this.projectiles.push({ owner: f.index, kind: f.kind, x: f.x + f.face * 72, y: f.y + 86,
          vx: f.face * 840, vy: 0, radius: 21, damage: 77, bounces: 0, life: 1.6, age: 0 });
        this.emit('projectile', { fighter: f.index, kind: f.kind });
      }
      if (f.action === 'special' && t > .10 && !f.hitDone && Math.abs(other.x - f.x) < 155 && Math.abs(other.y - f.y) < 190) {
        f.hitDone = true;
        const amount = f.kind === 'frog' ? 115 : Math.round(130 * DATA.chiang.uppercutMultiplier);
        this.damage(other, f, amount, f.kind === 'frog' ? 550 : 310, f.kind === 'frog' ? 240 : 820);
      }
      if (f.action === 'ultimate' && f.kind === 'frog') {
        const pulseTimes = [.35, .62, .89];
        while (f.ultimatePulses < 3 && t >= pulseTimes[f.ultimatePulses]) {
          f.ultimatePulses++;
          this.emit('ultimateImpact', { fighter: f.index, kind: f.kind, x: f.x, y: f.y, face: f.face, pulse: f.ultimatePulses, radius: 460 });
          if (Math.abs(other.x - f.x) < 460 && Math.abs(other.y - f.y) < 260) this.damage(other, f, 95, 190, 95, true);
        }
      } else if (f.action === 'ultimate' && t > .44 && !f.hitDone) {
        f.hitDone = true;
        const dx = (other.x - f.x) * f.face;
        this.emit('ultimateImpact', { fighter: f.index, kind: f.kind, x: f.x, y: f.y, face: f.face, range: 1100 });
        if (dx >= -35 && dx < 1100 && Math.abs(other.y - f.y) < 190) this.damage(other, f, 320, 850, 230, true);
      }
      if (['attack', 'skill', 'special', 'ultimate', 'dash', 'hurt'].includes(f.action) && t >= f.actionDuration) {
        f.action = 'idle'; f.actionTime = 0;
      }
    }
    step(dt = DT, inputs = [{}, {}]) {
      if (this.paused || ['roundOver', 'matchOver'].includes(this.phase)) return;
      dt = Math.min(dt, .05); this.time += dt;
      if (this.phase === 'countdown') {
        this.phaseTime -= dt;
        if (this.phaseTime <= 0) { this.phase = 'fight'; this.emit('fight'); }
        return;
      }
      if (this.phase === 'ko') {
        this.phaseTime -= dt;
        for (const f of this.fighters) this.physics(f, dt);
        if (this.phaseTime <= 0) {
          this.phase = this.wins.some(n => n >= 2) ? 'matchOver' : 'roundOver';
          this.emit('result', { winner: this.koWinner, matchOver: this.phase === 'matchOver', wins: this.wins.slice() });
        }
        return;
      }
      this.timer = Math.max(0, this.timer - dt);
      for (let i = 0; i < 2; i++) {
        const f = this.fighters[i], other = this.fighters[1 - i];
        for (const prop of ['stun', 'invuln', 'attackCooldown', 'skillCooldown', 'specialCooldown', 'dashCooldown', 'comboClock', 'hitClock', 'flash']) f[prop] = Math.max(0, f[prop] - dt);
        f.energy = clamp(f.energy + dt * 2.9, 0, 100);
        if (f.hitClock <= 0) f.hits = 0;
        // Face the opponent while neutral; directional movement can turn away deliberately.
        if (['idle', 'guard'].includes(f.action)) f.face = Math.sign(other.x - f.x) || f.face;
        const input = i === 1 && this.mode === 'ai' ? this.ai(f, other, dt) : inputs[i] || {};
        this.act(f, input); this.resolveAction(f, other, dt); this.physics(f, dt);
      }
      // Pushboxes stop the fighters from occupying the same ground space.
      const [a, b] = this.fighters, dx = b.x - a.x;
      if (Math.abs(dx) < 69 && Math.abs(a.y - b.y) < 115) {
        const overlap = (69 - Math.abs(dx)) * .5, sign = Math.sign(dx) || 1;
        a.x = clamp(a.x - overlap * sign, 50, WIDTH - 50); b.x = clamp(b.x + overlap * sign, 50, WIDTH - 50);
      }
      for (const p of this.projectiles) {
        p.x += p.vx * dt; p.age += dt; p.life -= dt;
        if (p.kind === 'frog') {
          p.y += p.vy * dt; p.vy -= 260 * dt;
          if (p.y <= p.radius && p.vy < 0) {
            if (p.bounces > 0) {
              p.y = p.radius; p.vy = 175; p.bounces--;
              this.emit('bubbleBounce', { fighter: p.owner, kind: p.kind, x: p.x, y: p.y });
            } else p.life = 0;
          }
        }
        const target = this.fighters[1 - p.owner], owner = this.fighters[p.owner];
        if (Math.abs(target.x - p.x) < p.radius + 35 && p.y > target.y - p.radius && p.y < target.y + DATA[target.kind].height + p.radius) {
          if (p.life > 0 && this.damage(target, owner, p.damage, p.kind === 'frog' ? 100 : 340, p.kind === 'frog' ? 40 : 70, false, { move: 'projectile' })) {
            p.life = 0;
            this.emit('projectilePop', { fighter: p.owner, kind: p.kind, x: p.x, y: p.y });
          }
        }
      }
      this.projectiles = this.projectiles.filter(p => p.life > 0 && p.x > -100 && p.x < WIDTH + 100);
      if (a.hp <= 0 || b.hp <= 0 || this.timer <= 0) {
        const remaining = a.hp * b.maxHp - b.hp * a.maxHp;
        const winner = remaining === 0 ? null : remaining > 0 ? 0 : 1;
        if (winner !== null) this.wins[winner]++;
        this.koWinner = winner; this.phase = 'ko'; this.phaseTime = 1.9;
        this.emit('ko', { winner, timeout: this.timer <= 0 });
      }
    }
    physics(f, dt) {
      f.x = clamp(f.x + f.vx * dt, 50, WIDTH - 50);
      f.y += f.vy * dt;
      if (f.y > 0 || f.vy > 0) f.vy -= 1800 * dt;
      if (f.y <= 0 && f.vy <= 0) { f.y = 0; f.vy = 0; f.jumps = 0; }
      if (f.action !== 'run' && f.action !== 'dash') f.vx *= Math.pow(.075, dt);
      f.runClock += dt * (f.action === 'run' ? 15 : 2);
    }
  }
  return { Match, DATA, WIDTH, DT, clamp };
});
