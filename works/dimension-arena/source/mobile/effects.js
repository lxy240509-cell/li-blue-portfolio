/* Shared Canvas effects: milk/foam control versus amber martial energy. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.ArenaEffects = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const TAU = Math.PI * 2;
  const P = { frog: { main: '#abe9cf', light: '#fff5ce', rim: '#e9d57d' },
    chiang: { main: '#ff9b51', light: '#fff2ba', rim: '#ee5c36' } };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  function oval(c, x, y, rx, ry, color) {
    c.fillStyle = color; c.beginPath(); c.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, TAU); c.fill();
  }
  function ring(c, x, y, rx, ry, color, width) {
    c.strokeStyle = color; c.lineWidth = width; c.beginPath(); c.ellipse(x, y, Math.max(.1, rx), Math.max(.1, ry), 0, 0, TAU); c.stroke();
  }
  function bubble(c, x, y, radius, alpha = 1) {
    c.save(); c.globalAlpha = alpha;
    const g = c.createRadialGradient(x - radius * .3, y - radius * .35, 1, x, y, radius);
    g.addColorStop(0, '#fffceb'); g.addColorStop(.45, '#f4edb8aa'); g.addColorStop(.82, '#b5e9ce33'); g.addColorStop(1, '#aee8cfdd');
    oval(c, x, y, radius, radius, g); ring(c, x, y, radius, radius, '#fff4d5bb', 1.7);
    oval(c, x - radius * .3, y - radius * .35, radius * .21, radius * .12, '#ffffffdc'); c.restore();
  }
  class Layer {
    constructor(context, options = {}) { this.c = context; this.lite = !!options.lite; this.limit = this.lite ? 18 : 32; this.items = []; }
    clear() { this.items.length = 0; }
    add(type, kind, data, life) {
      this.items.push({ type, kind, age: 0, life, ...data });
      if (this.items.length > this.limit) this.items.splice(0, this.items.length - this.limit);
    }
    handle(e, fighters) {
      const f = fighters[e.attacker === undefined ? e.fighter : e.attacker];
      const kind = e.kind || (f && f.kind) || 'frog';
      if (e.type === 'hit' || e.type === 'block') this.add(e.type, kind, { x: e.x, y: e.y, strong: e.strong }, .48);
      if (e.type === 'skill' && e.move === 'special') this.add('launch', kind, { x: f.x, y: 0, face: f.face }, .5);
      if (e.type === 'projectilePop' || e.type === 'bubbleBounce') this.add('pop', kind, { x: e.x, y: e.y, small: e.type === 'bubbleBounce' }, .4);
      if (e.type === 'ultimateImpact') this.add(kind === 'frog' ? 'nova' : 'beam', kind,
        { x: e.x, y: e.y + 75, face: e.face, pulse: e.pulse || 1, radius: e.radius || 460, range: e.range || 1100 }, kind === 'frog' ? .72 : .65);
    }
    update(dt) {
      for (const e of this.items) e.age += Math.max(0, dt);
      this.items = this.items.filter(e => e.age < e.life);
    }
    drawAura(f, floor) {
      if (!['skill', 'special', 'ultimate'].includes(f.action)) return;
      const c = this.c, p = P[f.kind], t = f.actionTime, x = f.x, y = floor - f.y - 80;
      c.save(); c.shadowColor = p.main; c.shadowBlur = this.lite ? 7 : 16;
      if (f.kind === 'frog') {
        const strength = f.action === 'ultimate' ? 1.45 : f.action === 'special' ? 1.1 : .65;
        for (let i = 0; i < (this.lite ? 6 : 10); i++) {
          const a = t * 9 + i * TAU / (this.lite ? 6 : 10), r = 54 * strength;
          bubble(c, x + Math.cos(a) * r, y + Math.sin(a) * r * 1.2, 5 + i % 4, .35 + i % 3 * .12);
        }
        c.strokeStyle = p.light; c.lineWidth = f.action === 'special' ? 8 : 4; c.globalAlpha = .7;
        c.beginPath(); c.ellipse(x, y, 76 * strength, 51 * strength, t * 10, .25, 4.9); c.stroke();
        c.strokeStyle = p.main; c.lineWidth = 3; c.beginPath(); c.ellipse(x, y, 87 * strength, 58 * strength, -t * 7, 1, 5.6); c.stroke();
        if (f.action === 'ultimate') ring(c, x, floor - 1, 75 + t * 70, 18 + t * 15, p.main, 3);
      } else {
        c.translate(x, y); c.scale(f.face, 1);
        if (f.action === 'special') {
          for (let i = 0; i < 3; i++) {
            c.globalAlpha = .6 + i * .15; c.lineWidth = 24 - i * 8; c.strokeStyle = [p.rim, p.main, p.light][i];
            c.beginPath(); c.moveTo(-45, 100); c.bezierCurveTo(-105, 35, 105, -90, 32, -173); c.stroke();
          }
          for (let i = 0; i < 5; i++) {
            const yy = 100 - (t * 410 + i * 49) % 270;
            c.globalAlpha = .8; c.strokeStyle = i % 2 ? p.light : p.main; c.lineWidth = 2;
            c.beginPath(); c.moveTo(-43 + i * 17, yy + 26); c.lineTo(-35 + i * 17, yy - 15); c.stroke();
          }
        } else {
          const s = f.action === 'ultimate' ? 1.8 : .8;
          c.globalAlpha = .75; c.lineWidth = 3; c.strokeStyle = p.main;
          for (let i = 0; i < 3; i++) {
            c.beginPath(); c.ellipse(42, -12, 37 * s + i * 10, 20 * s + i * 7, -.35, -1.6 + t * 5, 2.5 + t * 5); c.stroke();
          }
          if (f.action === 'ultimate') {
            c.globalAlpha = .5; c.lineWidth = 2; c.strokeStyle = p.light;
            for (let i = 0; i < 7; i++) {
              c.beginPath(); c.moveTo(-120 - i * 15, -70 + i * 23); c.lineTo(35, -10 + Math.sin(t * 24 + i) * 10); c.stroke();
            }
          }
        }
      }
      c.restore();
    }
    drawProjectile(p, floor) {
      const c = this.c, x = p.x, y = floor - p.y, palette = P[p.kind];
      c.save(); c.shadowColor = palette.main; c.shadowBlur = this.lite ? 9 : 22;
      if (p.kind === 'frog') {
        for (let i = 3; i > 0; i--) bubble(c, x - Math.sign(p.vx) * i * 14, y + Math.sin(p.age * 12 - i) * 7, Math.max(3, p.radius * (1 - i * .2)), .1);
        bubble(c, x, y, p.radius * (1 + Math.sin(p.age * 11) * .06));
        c.globalAlpha = .5; ring(c, x, y, p.radius + 5, p.radius * .6, palette.main, 1);
      } else {
        c.translate(x, y); c.scale(Math.sign(p.vx), 1);
        for (let i = 0; i < 3; i++) {
          c.globalAlpha = [ .25, .65, 1 ][i]; c.fillStyle = [palette.rim, palette.main, palette.light][i];
          c.beginPath(); c.moveTo(37, 0); c.bezierCurveTo(2, -46 + i * 11, -70, -29 + i * 8, -130 + i * 33, -17 + i * 5);
          c.lineTo(-66 + i * 18, 0); c.lineTo(-130 + i * 33, 17 - i * 5);
          c.bezierCurveTo(-70, 29 - i * 8, 2, 46 - i * 11, 37, 0); c.fill();
        }
        c.globalAlpha = .9; c.strokeStyle = palette.light; c.lineWidth = 2; c.beginPath();
        c.moveTo(-120, 0); c.lineTo(-87, -7); c.lineTo(-64, 6); c.lineTo(-30, -4); c.lineTo(32, 0); c.stroke();
      }
      c.restore();
    }
    draw(floor) {
      const c = this.c;
      for (const e of this.items) {
        const t = clamp(e.age / e.life, 0, 1), fade = 1 - t, p = P[e.kind], y = floor - e.y;
        c.save(); c.globalAlpha = fade; c.shadowColor = p.main; c.shadowBlur = this.lite ? 5 : 13;
        if (e.type === 'nova') {
          const r = 18 + Math.pow(t, .58) * e.radius;
          c.globalAlpha = fade * .10; oval(c, e.x, y, r, r * .63, p.main);
          c.globalAlpha = fade * .8; ring(c, e.x, y, r, r * .63, p.light, 7 * fade + 1);
          ring(c, e.x, floor - 4, r * 1.04, r * .21, p.main, 4 * fade + 1);
          c.globalAlpha = fade * .55; ring(c, e.x, y, r * .83, r * .52, p.rim, 2);
          const n = this.lite ? 10 : 18;
          for (let i = 0; i < n; i++) {
            const a = i * TAU / n + e.pulse * .4;
            bubble(c, e.x + Math.cos(a) * r, y + Math.sin(a) * r * .63, (5 + i % 5) * (1 - t * .5), fade * .8);
          }
        } else if (e.type === 'beam') {
          c.translate(e.x, y); c.scale(e.face, 1);
          const length = e.range * Math.min(1, t * 4), h = (42 + Math.sin(t * Math.PI) * 40) * fade;
          for (let i = 0; i < 3; i++) {
            c.globalAlpha = fade * [.23, .6, .9][i]; c.fillStyle = [p.rim, p.main, p.light][i];
            const hh = h * (1 - i * .28);
            c.beginPath(); c.moveTo(-40, -hh * .3); c.lineTo(length - 35, -hh); c.quadraticCurveTo(length + 60, 0, length - 35, hh);
            c.lineTo(-40, hh * .3); c.closePath(); c.fill();
          }
          c.globalAlpha = fade * .8; c.strokeStyle = p.light; c.lineWidth = 2;
          for (let i = 0; i < 4; i++) {
            c.beginPath(); c.moveTo(0, i * 22 - 32);
            for (let xx = 45; xx < length; xx += 60) c.lineTo(xx, Math.sin(xx * .11 + i * 2) * (20 + i * 7));
            c.stroke();
          }
          c.strokeStyle = p.rim; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 75);
          for (let xx = 40; xx < length; xx += 45) c.lineTo(xx, 75 + Math.sin(xx * .3) * 9);
          c.stroke();
        } else if (e.type === 'launch') {
          ring(c, e.x, floor - 2, 18 + t * 130, 6 + t * 25, p.main, 5 * fade + 1);
          if (e.kind === 'chiang') {
            c.strokeStyle = p.light; c.lineWidth = 3;
            for (let i = 0; i < 7; i++) {
              const xx = e.x - 50 + i * 17;
              c.beginPath(); c.moveTo(xx, floor - 4); c.lineTo(xx + 10, floor - 45 - i % 3 * 40 - t * 90); c.stroke();
            }
          } else for (let i = 0; i < 7; i++) bubble(c, e.x + Math.cos(i) * t * 115, floor - 10 - Math.sin(i) * t * 30, 5 + i % 3, fade * .7);
        } else if (e.type === 'block') {
          ring(c, e.x, y, 8 + t * 55, 12 + t * 65, '#bcebe4', 4 * fade + 1);
        } else if (e.kind === 'frog') {
          const n = this.lite ? 7 : 11, distance = e.small ? 38 : e.strong ? 110 : 70;
          ring(c, e.x, y, 5 + t * distance, 5 + t * distance, p.main, 3 * fade + 1);
          for (let i = 0; i < n; i++) {
            const a = i * TAU / n;
            bubble(c, e.x + Math.cos(a) * t * distance, y + Math.sin(a) * t * distance + t * t * 25, 3 + i % 5, fade);
          }
        } else {
          const n = this.lite ? 9 : 15;
          c.translate(e.x, y);
          for (let i = 0; i < n; i++) {
            c.save(); c.rotate(i * TAU / n + .13); c.fillStyle = i % 3 ? p.main : p.light;
            const r = 9 + t * (e.strong ? 145 : 90), tail = r * .35;
            c.beginPath(); c.moveTo(tail, -2); c.lineTo(r + 20 * fade, 0); c.lineTo(tail, 2); c.closePath(); c.fill(); c.restore();
          }
          ring(c, 0, 0, 10 + t * 72, 10 + t * 72, p.light, 2);
        }
        c.restore();
      }
    }
  }
  return { Layer };
});
