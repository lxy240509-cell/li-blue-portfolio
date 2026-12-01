(function () {
  'use strict';
  const $ = id => document.getElementById(id);
  const { Match, DATA, DT, clamp } = ArenaCore;
  const canvas = $('game'), ctx = canvas.getContext('2d');
  const FLOOR = 575, W = 1280, H = 720;
  let match = null, mode = 'ai', character = 'frog';
  let particles = [], screenShake = 0, hitStop = 0, toastTime = 0, totalTime = 0;
  let lastFrame = 0, accumulator = 0, guidePaused = false, soundEnabled = false, audio = null, lastBeat = -1;
  const held = new Set(), pressed = new Set();
  const touch = window.ArenaTouch;
  function clearInputs() { held.clear(); pressed.clear(); if (touch) touch.clear(); }
  const art = new Image(); art.src = 'assets/fighters.png';
  const bg = document.createElement('canvas'); bg.width = W; bg.height = H;
  const c = bg.getContext('2d');
  const effects = new ArenaEffects.Layer(ctx, { lite: !!(window.ArenaTouch && window.ArenaTouch.available) });
  const files = {
    frog: { style: '耐久 / 弹跳控场', description: '1100 生命。弹跳奶泡封住路线，肚皮弹射突进，三段奶泡领域压制周身。', power: 70, speed: 90,
      tip: '三枚奶泡可弹地封路；领域向两侧扩散三次。利用多出的血量近身，肚皮弹射接连击。',
      skills: [['◉', '弹跳奶泡', 'U', '14 能量 · 三枚慢速奶泡，可弹地一次，持续封路。'], ['↝', '肚皮弹射', 'I', '25 能量 · 小跳突进，短暂无敌，将对手横向撞飞。'], ['✦', '奶泡领域', 'O', '100 能量 · 周身三次范围爆发，最多 285 伤害，可破防。']] },
    chiang: { style: '爆发 / 升龙破阵', description: '1000 生命。高速气劲牵制，升龙强攻空中，正面长距离铁拳一击破阵。', power: 90, speed: 70,
      tip: '升龙伤害获得 1.35 倍强化，可将对手挑得更高。大招只向正面轰出，出招前先确认朝向。',
      skills: [['≋', '破阵气劲', 'U', '14 能量 · 高速直线气刃，77 伤害，冷却更短。'], ['↟', '铁拳升龙', 'I', '25 能量 · 飞天重拳，1.35 倍伤害（176），强力挑飞。'], ['✦', '千军破阵', 'O', '100 能量 · 正面长距离冲击，单次 320 伤害，可破防。']] }
  };
  function drawBackground() {
    let g = c.createLinearGradient(0, 0, 0, H); g.addColorStop(0, '#152b3a'); g.addColorStop(.55, '#293d48'); g.addColorStop(1, '#172421');
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // A quiet moon above layered mountains.
    g = c.createRadialGradient(698, 136, 28, 698, 136, 185); g.addColorStop(0, '#e9ddb41f'); g.addColorStop(1, '#e9ddb400');
    c.fillStyle = g; c.fillRect(500, 0, 400, 340);
    c.fillStyle = '#d6d2ad'; c.beginPath(); c.arc(698, 136, 49, 0, Math.PI * 2); c.fill();
    c.fillStyle = '#acb6a822'; for (let i = 0; i < 9; i++) { c.beginPath(); c.arc(670 + (i * 21 % 55), 110 + (i * 13 % 55), 2 + i % 6, 0, 7); c.fill(); }
    for (let layer = 0; layer < 3; layer++) {
      c.fillStyle = ['#263b46', '#1e333d', '#1c2e35'][layer]; c.beginPath(); c.moveTo(0, 410);
      for (let i = 0; i <= 16; i++) c.lineTo(i * 80, 310 + layer * 46 + Math.sin(i * 1.8 + layer) * 53 + Math.cos(i * .63) * 40);
      c.lineTo(W, 580); c.lineTo(0, 580); c.fill();
    }
    // Distant dojo, paper windows and broad curved roof.
    c.fillStyle = '#182b2f'; c.fillRect(400, 332, 485, 224);
    c.fillStyle = '#2c3d37'; c.fillRect(424, 353, 436, 190);
    for (let x = 435; x < 855; x += 72) {
      g = c.createLinearGradient(x, 350, x, 527); g.addColorStop(0, '#67654a'); g.addColorStop(1, '#3d493b'); c.fillStyle = g;
      c.fillRect(x, 365, 56, 163); c.strokeStyle = '#22332e'; c.lineWidth = 4;
      for (let yy = 390; yy < 530; yy += 33) { c.beginPath(); c.moveTo(x, yy); c.lineTo(x + 56, yy); c.stroke(); }
      c.fillStyle = '#20312e'; c.fillRect(x + 25, 365, 5, 163);
    }
    c.fillStyle = '#15292c'; c.beginPath(); c.moveTo(342, 359); c.quadraticCurveTo(410, 344, 482, 301); c.lineTo(803, 301); c.quadraticCurveTo(886, 346, 942, 357); c.quadraticCurveTo(795, 373, 642, 352); c.quadraticCurveTo(485, 373, 342, 359); c.fill();
    c.strokeStyle = '#5e665344'; c.lineWidth = 4; c.beginPath(); c.moveTo(347, 356); c.quadraticCurveTo(642, 370, 936, 355); c.stroke();
    c.fillStyle = '#172b2c'; c.fillRect(393, 345, 19, 213); c.fillRect(870, 345, 19, 213);
    // Foreground temple eaves frame the arena.
    for (const flip of [false, true]) {
      c.save(); if (flip) { c.translate(W, 0); c.scale(-1, 1); }
      c.fillStyle = '#102227'; c.fillRect(0, 235, 160, 340); c.fillRect(224, 257, 24, 316); c.fillRect(0, 268, 250, 14);
      c.fillStyle = '#182e30'; c.beginPath(); c.moveTo(-40, 211); c.lineTo(174, 237); c.quadraticCurveTo(225, 261, 313, 241); c.lineTo(271, 272); c.lineTo(0, 263); c.fill();
      c.strokeStyle = '#54645166'; c.lineWidth = 3; c.beginPath(); c.moveTo(0, 245); c.lineTo(174, 262); c.quadraticCurveTo(250, 274, 304, 245); c.stroke();
      c.fillStyle = '#20352d'; c.fillRect(20, 320, 111, 169);
      c.fillStyle = '#35473666'; for (let xx = 29; xx < 131; xx += 26) c.fillRect(xx, 332, 13, 145);
      c.strokeStyle = '#485948'; c.lineWidth = 2; c.beginPath(); c.moveTo(185, 266); c.lineTo(185, 310); c.stroke();
      g = c.createRadialGradient(185, 344, 5, 185, 344, 100); g.addColorStop(0, '#ffba653d'); g.addColorStop(1, '#ffba6500'); c.fillStyle = g; c.fillRect(80, 240, 215, 215);
      c.fillStyle = '#ad693b'; c.beginPath(); c.ellipse(185, 341, 17, 31, 0, 0, 7); c.fill();
      g = c.createLinearGradient(170, 0, 201, 0); g.addColorStop(0, '#bb7046'); g.addColorStop(.5, '#edb66b'); g.addColorStop(1, '#895235'); c.fillStyle = g;
      c.beginPath(); c.ellipse(185, 340, 14, 27, 0, 0, 7); c.fill();
      c.fillStyle = '#4a3c2c'; c.fillRect(175, 309, 20, 5); c.fillRect(175, 368, 20, 4); c.fillStyle = '#e7ad57'; c.fillRect(184, 372, 2, 14);
      // Tall grasses and bamboo at either edge.
      c.strokeStyle = '#284737'; c.lineWidth = 5;
      for (let k = 0; k < 4; k++) {
        c.beginPath(); c.moveTo(k * 17 + 10, 570); c.quadraticCurveTo(k * 23, 330, 30 + k * 13, 105 + k * 28); c.stroke();
        c.fillStyle = '#244635';
        for (let j = 0; j < 6; j++) { const x = 20 + k * 15, y = 155 + j * 54; c.beginPath(); c.ellipse(x + 21, y, 29, 4, -.6, 0, 7); c.fill(); c.beginPath(); c.ellipse(x - 10, y + 18, 25, 3, .8, 0, 7); c.fill(); }
      }
      c.restore();
    }
    // Ground and perspective planks.
    c.fillStyle = '#52604a'; c.fillRect(0, 555, W, 14); c.fillStyle = '#9b977044'; c.fillRect(0, 555, W, 2);
    g = c.createLinearGradient(0, 568, 0, H); g.addColorStop(0, '#4b5140'); g.addColorStop(1, '#222f2c'); c.fillStyle = g; c.fillRect(0, 569, W, 151);
    c.strokeStyle = '#14262288'; c.lineWidth = 2;
    for (let x = -600; x <= 2000; x += 130) { c.beginPath(); c.moveTo(640 + (x - 640) * .64, 568); c.lineTo(x, H); c.stroke(); }
    for (const y of [585, 612, 657, 717]) { c.beginPath(); c.moveTo(0, y); c.lineTo(W, y); c.stroke(); c.fillStyle = '#7f88631a'; c.fillRect(0, y + 2, W, 1); }
    // Vignette.
    g = c.createRadialGradient(W / 2, 320, 170, W / 2, 340, 780); g.addColorStop(0, '#05131b00'); g.addColorStop(1, '#0612189e'); c.fillStyle = g; c.fillRect(0, 0, W, H);
  }
  drawBackground();
  function ellipse(x, y, rx, ry, color) { ctx.fillStyle = color; ctx.beginPath(); ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2); ctx.fill(); }
  function spawn(x, y, color, count = 16, power = 1) {
    for (let i = 0; i < count; i++) {
      const angle = Math.random() * Math.PI * 2, speed = (80 + Math.random() * 370) * power;
      particles.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, life: .3 + Math.random() * .45, max: .75, size: 2 + Math.random() * 5, color, kind: 'spark' });
    }
    if (particles.length > 450) particles.splice(0, particles.length - 450);
  }
  function dust(x, y) { for (let i = 0; i < 6; i++) particles.push({ x, y, vx: (Math.random() - .5) * 190, vy: -20 - Math.random() * 70, life: .5, max: .5, size: 5 + Math.random() * 7, color: '#c8bf91', kind: 'dust' }); }
  function drawFighter(f, hero = false) {
    const dead = f.hp <= 0, col = DATA[f.kind].color;
    const height = hero ? f.kind === 'frog' ? 418 : 450 : f.kind === 'frog' ? 189 : 211;
    const width = height * .75;
    const bob = Math.sin(totalTime * (f.action === 'run' ? 16 : 2.6) + f.index) * (f.action === 'run' ? 6 : 2.1);
    let x = f.x, y = FLOOR - f.y + bob, lean = 0, stretchX = 1, stretchY = 1;
    if (f.action === 'attack') { const a = Math.sin(Math.min(1, f.actionTime / f.actionDuration) * Math.PI); lean = f.face * a * .14; x += f.face * a * 17; stretchX = 1 + a * .1; }
    if (f.action === 'run') lean = f.face * .08;
    if (f.action === 'dash') { lean = f.face * .22; stretchY = .84; stretchX = 1.18; }
    if (f.action === 'special' && f.kind === 'frog') { stretchX = 1.15; stretchY = .88; lean = f.face * .18; }
    if (f.action === 'hurt') { lean = -f.face * .15; stretchX = .93; }
    if (f.action === 'guard') { stretchY = .9; stretchX = 1.06; }
    if (f.y > 2 && f.vy > 0) stretchY *= 1.06;
    if (dead) { lean = -f.face * 1.24; y += height * .32; }
    ellipse(f.x, FLOOR + 2, hero ? 130 : 64 - Math.min(24, f.y * .07), hero ? 16 : 9, '#06121188');
    if ((f.action === 'dash' || f.action === 'special') && !hero) {
      for (let n = 3; n > 0; n--) {
        ctx.save(); ctx.globalAlpha = .06 * (4 - n); ctx.translate(x - f.face * n * 24, y); if ((f.kind === 'frog' ? 1 : -1) !== f.face) ctx.scale(-1, 1);
        if (art.complete && art.naturalWidth) ctx.drawImage(art, f.kind === 'frog' ? 0 : 768, 0, 768, 1024, -width / 2, -height, width, height);
        ctx.restore();
      }
    }
    if (!hero && !dead) effects.drawAura(f, FLOOR);
    ctx.save(); ctx.translate(x, y); ctx.rotate(lean); ctx.scale(stretchX, stretchY);
    if ((f.kind === 'frog' ? 1 : -1) !== f.face) ctx.scale(-1, 1);
    if (f.flash > 0) { ctx.filter = 'brightness(2.4) saturate(.35)'; }
    else if (f.action === 'ultimate') { ctx.shadowColor = col; ctx.shadowBlur = 28; }
    if (art.complete && art.naturalWidth) ctx.drawImage(art, f.kind === 'frog' ? 0 : 768, 0, 768, 1024, -width / 2, -height, width, height);
    else { ellipse(0, -height * .4, width * .4, height * .43, col); }
    ctx.restore();
    if (hero || dead) return;
    if (f.guard) {
      ctx.save(); ctx.strokeStyle = '#ade2da'; ctx.fillStyle = '#addcd615'; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.ellipse(f.x + f.face * 40, FLOOR - f.y - 90, 35, 87, 0, -Math.PI / 2, Math.PI / 2, f.face < 0); ctx.stroke(); ctx.restore();
    }
    if (f.action === 'attack') {
      const a = f.actionTime / f.actionDuration;
      if (a > .12 && a < .85) {
        ctx.save(); ctx.translate(f.x + f.face * 32, FLOOR - f.y - 100); ctx.scale(f.face, 1);
        ctx.globalAlpha = Math.sin(a * Math.PI) * .85; ctx.strokeStyle = f.kind === 'frog' ? '#f5dc91' : '#f9b57c'; ctx.lineWidth = f.combo === 3 ? 10 : 6;
        ctx.shadowBlur = 18; ctx.shadowColor = col;
        ctx.beginPath(); ctx.ellipse(10, -10, f.action === 'special' ? 117 : 95, 60, -.5, -1.7 + a, 1.2 + a); ctx.stroke();
        ctx.lineWidth = 2; ctx.strokeStyle = '#fff4cc'; ctx.beginPath(); ctx.ellipse(17, -10, 107, 70, -.5, -1.6 + a, 1 + a); ctx.stroke(); ctx.restore();
      }
    }
    if (f.hits > 1) {
      ctx.save(); ctx.fillStyle = col; ctx.font = 'italic bold 32px Impact, sans-serif'; ctx.textAlign = f.index ? 'right' : 'left';
      ctx.shadowColor = '#000'; ctx.shadowBlur = 5; ctx.fillText(`${f.hits} HITS`, f.index ? 1200 : 80, 225); ctx.restore();
    }
    // Ground marker gives both players an unambiguous identifier.
    ctx.fillStyle = f.index ? '#e3ae78' : '#a7d0bd'; ctx.font = 'bold 11px monospace'; ctx.textAlign = 'center';
    ctx.fillText(f.index ? match.mode === 'ai' ? 'CPU' : 'P2' : 'P1', f.x, FLOOR + 25);
  }
  function drawProjectiles() {
    if (!match) return;
    for (const p of match.projectiles) effects.drawProjectile(p, FLOOR);
  }
  function updateParticles(dt) {
    for (const p of particles) { p.life -= dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.kind === 'spark') p.vy += 400 * dt; if (p.kind === 'dust') p.size += 20 * dt; }
    particles = particles.filter(p => p.life > 0);
    for (const p of particles) {
      ctx.save(); ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * (p.kind === 'dust' ? .3 : 1); ctx.fillStyle = p.color;
      if (p.kind === 'text') { ctx.font = 'bold 24px Impact, sans-serif'; ctx.textAlign = 'center'; ctx.shadowColor = '#000'; ctx.shadowBlur = 6; ctx.fillText(p.text, p.x, p.y); }
      else if (p.kind === 'ring') { ctx.strokeStyle = p.color; ctx.lineWidth = 6 * p.life / p.max; ctx.beginPath(); ctx.ellipse(p.x, p.y, p.size * (1.1 - p.life), p.size * .32 * (1.1 - p.life), 0, 0, 7); ctx.stroke(); }
      else if (p.kind === 'beam') { const g = ctx.createLinearGradient(0, p.y - 85, 0, p.y + 85); g.addColorStop(0, '#f9bf6d00'); g.addColorStop(.5, p.color); g.addColorStop(1, '#f9bf6d00'); ctx.fillStyle = g; ctx.fillRect(p.x - p.size / 2, p.y - 85, p.size, 170); }
      else if (p.kind === 'dust') ellipse(p.x, p.y, p.size, p.size * .4, p.color);
      else { ctx.translate(p.x, p.y); ctx.rotate(Math.atan2(p.vy, p.vx)); ctx.fillRect(-p.size * 2, -1, p.size * 4, 2); }
      ctx.restore();
    }
  }
  function render(dt) {
    ctx.save();
    if (screenShake > 0) { ctx.translate((Math.random() - .5) * screenShake, (Math.random() - .5) * screenShake * .55); screenShake *= .87; if (screenShake < .3) screenShake = 0; }
    ctx.drawImage(bg, 0, 0);
    // Wind, mist and small drifting embers keep the stage alive.
    for (let i = 0; i < 22; i++) {
      const x = (i * 121 + totalTime * (8 + i % 5)) % W, y = 130 + (i * 83 % 420) + Math.sin(totalTime + i) * 15;
      ellipse(x, y, 1 + i % 2, 1 + i % 2, i % 3 ? '#d6b47355' : '#b8c8b044');
    }
    ctx.globalAlpha = .05; ctx.fillStyle = '#d0e1cc'; ctx.beginPath(); ctx.ellipse(650 + Math.sin(totalTime * .1) * 90, 520, 480, 30, 0, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
    if (match) { drawFighter(match.fighters[0]); drawFighter(match.fighters[1]); drawProjectiles(); }
    else {
      drawFighter({ kind: 'frog', index: 0, x: 350, y: 0, face: 1, hp: 1000, action: 'idle', flash: 0 }, true);
      drawFighter({ kind: 'chiang', index: 1, x: 955, y: 0, face: -1, hp: 1000, action: 'idle', flash: 0 }, true);
    }
    const effectsDt = match && match.paused ? 0 : dt;
    updateParticles(effectsDt); effects.update(effectsDt); effects.draw(FLOOR);
    ctx.restore();
  }
  function audioContext() { if (!audio) { const Audio = window.AudioContext || window.webkitAudioContext; if (Audio) audio = new Audio(); } if (audio && audio.state === 'suspended') audio.resume().catch(() => {}); return audio; }
  function tone(freq, duration, type = 'sine', volume = .035, endFreq = freq) {
    if (!soundEnabled || !audio) return;
    const osc = audio.createOscillator(), gain = audio.createGain(), now = audio.currentTime;
    osc.type = type; osc.frequency.setValueAtTime(freq, now); osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    gain.gain.setValueAtTime(volume, now); gain.gain.exponentialRampToValueAtTime(.0001, now + duration);
    osc.connect(gain); gain.connect(audio.destination); osc.start(); osc.stop(now + duration + .01);
  }
  function sfx(type, kind) {
    if (type === 'hit') {
      if (kind === 'frog') { tone(380, .12, 'sine', .07, 110); tone(740, .065, 'triangle', .025, 290); }
      else { tone(150, .13, 'triangle', .11, 35); tone(780, .065, 'sawtooth', .025, 70); }
    }
    if (type === 'block') tone(1050, .09, 'triangle', .05, 420);
    if (type === 'swing' || type === 'dash') tone(420, .09, 'triangle', .025, 110);
    if (type === 'projectile') {
      if (kind === 'frog') { tone(650, .18, 'sine', .05, 280); tone(900, .1, 'sine', .025, 450); }
      else tone(250, .14, 'sawtooth', .035, 1000);
    }
    if (type === 'bubbleBounce') tone(420, .09, 'sine', .02, 650);
    if (type === 'skill' && kind === 'chiang') tone(170, .19, 'triangle', .045, 750);
    if (type === 'jump') tone(160, .11, 'sine', .035, 400);
    if (type === 'ultimate') {
      if (kind === 'frog') { tone(220, .7, 'sine', .05, 650); tone(440, .5, 'triangle', .025, 880); }
      else { tone(70, .8, 'sawtooth', .04, 310); tone(170, .6, 'triangle', .06, 700); }
    }
    if (type === 'ko') tone(170, .5, 'triangle', .09, 40);
    if (type === 'fight') { tone(440, .14, 'square', .025); tone(660, .3, 'triangle', .04); }
  }
  function events() {
    for (const e of match.drainEvents()) {
      sfx(e.type, e.kind || (match.fighters[e.attacker === undefined ? e.fighter : e.attacker] || {}).kind);
      effects.handle(e, match.fighters);
      if (e.type === 'hit' || e.type === 'block') {
        const y = FLOOR - e.y;
        spawn(e.x, y, e.type === 'block' || e.kind === 'frog' ? '#b7efd4' : '#ffc58a', e.strong ? 12 : 6, e.strong ? 1.2 : .8);
        particles.push({ x: e.x, y: y - 50, vx: (Math.random() - .5) * 50, vy: -65, life: .7, max: .7, color: e.type === 'block' ? '#a6e0d7' : '#ffeac0', kind: 'text', text: e.type === 'block' ? '防御' : `−${e.damage}` });
        screenShake = Math.max(screenShake, e.type === 'block' ? 3 : e.strong ? 16 : 7); hitStop = e.strong ? .07 : .035;
      }
      if (e.type === 'jump' || e.type === 'dash') { const f = match.fighters[e.fighter]; dust(f.x, FLOOR - f.y); }
      if (e.type === 'skill' || e.type === 'ultimate') {
        $('battle-toast').textContent = `${match.fighters[e.fighter].name}  /  ${e.name}`; $('battle-toast').classList.remove('hidden'); toastTime = e.type === 'ultimate' ? 1.25 : .8;
      }
      if (e.type === 'ultimateImpact') screenShake = Math.max(screenShake, e.kind === 'frog' ? 15 : 24);
      if (e.type === 'ko') { $('announcement').textContent = e.timeout ? 'TIME UP' : 'K.O.'; $('announcement').classList.remove('hidden'); screenShake = 19; }
      if (e.type === 'result') showResult(e);
    }
  }
  function inputFor(index) {
    if (!index) {
      const input = { move: Number(held.has('KeyD')) - Number(held.has('KeyA')), guard: held.has('KeyS'), jump: pressed.has('KeyK') || pressed.has('KeyW'),
        attack: held.has('KeyJ'), dash: pressed.has('KeyL'), skill: held.has('KeyU'), special: held.has('KeyI'), ultimate: pressed.has('KeyO') };
      if (touch) {
        const fingers = touch.read();
        input.move = clamp(input.move + fingers.move, -1, 1);
        for (const action of ['guard', 'jump', 'attack', 'dash', 'skill', 'special', 'ultimate']) input[action] = input[action] || fingers[action];
      }
      return input;
    }
    const down = key => held.has(`Digit${key}`) || held.has(`Numpad${key}`), tap = key => pressed.has(`Digit${key}`) || pressed.has(`Numpad${key}`);
    return { move: Number(held.has('ArrowRight')) - Number(held.has('ArrowLeft')), guard: held.has('ArrowDown'), jump: tap(2) || pressed.has('ArrowUp'), attack: down(1), dash: tap(3), skill: down(4), special: down(5), ultimate: tap(6) };
  }
  function updateHUD() {
    if (!match) return;
    if (touch) touch.update(match.fighters[0]);
    for (let i = 0; i < 2; i++) {
      const f = match.fighters[i], prefix = `p${i + 1}`;
      $(prefix + '-hp').style.transform = `scaleX(${f.hp / f.maxHp})`; $(prefix + '-trail').style.transform = `scaleX(${f.hp / f.maxHp})`;
      $(prefix + '-energy').style.transform = `scaleX(${f.energy / 100})`; $(prefix + '-energy').style.background = f.energy >= 100 ? '#ffdf87' : '#7fcad2';
      $(prefix + '-health-text').textContent = Math.ceil(f.hp) + ' / ' + f.maxHp;
      $(prefix + '-energy-text').textContent = f.energy >= 100 ? 'MAX' : `${Math.floor(f.energy)}%`;
      $(prefix + '-wins').textContent = [0, 1].map(n => match.wins[i] > n ? '●' : '○').join(' ');
    }
    $('timer').textContent = Math.ceil(match.timer).toString().padStart(2, '0');
    $('round-label').textContent = `ROUND ${String(match.round).padStart(2, '0')}`;
    if (match.phase === 'countdown') {
      const t = match.phaseTime;
      $('announcement').textContent = t > 1.7 ? `ROUND ${match.round}` : t > .5 ? 'READY' : 'FIGHT!';
      $('announcement').classList.remove('hidden');
    } else if (match.phase === 'fight') $('announcement').classList.add('hidden');
  }
  function start() {
    if (!$('guide-dialog').open && !match) {
      clearInputs(); particles = []; effects.clear(); match = new Match({ mode, character, difficulty: $('difficulty').value });
      $('menu-overlay').classList.add('hidden'); $('hud').classList.remove('hidden'); $('result-overlay').classList.add('hidden');
      $('pause-overlay').classList.add('hidden'); $('pause-button').disabled = false;
      $('p1-name').textContent = match.fighters[0].name; $('p2-name').textContent = match.fighters[1].name;
      $('p2-type').textContent = mode === 'ai' ? 'CPU' : 'PLAYER 02';
      lockSettings(true); $('arena').focus({ preventScroll: true }); if (soundEnabled) audioContext();
      if (touch) touch.setActive(true);
      accumulator = 0; updateHUD();
    }
  }
  function lockSettings(lock) { document.querySelectorAll('[data-mode], [data-character], #difficulty').forEach(el => el.disabled = lock); }
  function home() {
    match = null; particles = []; effects.clear(); clearInputs(); screenShake = 0;
    if (touch) touch.setActive(false);
    ['hud', 'pause-overlay', 'result-overlay', 'announcement', 'battle-toast'].forEach(id => $(id).classList.add('hidden'));
    $('menu-overlay').classList.remove('hidden'); $('pause-button').disabled = true; lockSettings(false); $('start-button').focus({ preventScroll: true });
  }
  function pause(value) {
    if (!match || ['matchOver', 'roundOver', 'ko'].includes(match.phase)) return;
    match.paused = value === undefined ? !match.paused : value;
    $('pause-overlay').classList.toggle('hidden', !match.paused); clearInputs();
    if (match.paused) $('resume-button').focus({ preventScroll: true }); else $('arena').focus({ preventScroll: true });
  }
  function showResult(e) {
    $('announcement').classList.add('hidden'); $('battle-toast').classList.add('hidden');
    $('result-kicker').textContent = e.matchOver ? 'MATCH COMPLETE' : 'ROUND COMPLETE';
    $('result-title').textContent = e.winner === null ? '势均力敌 · 平局' : `${match.fighters[e.winner].name}${e.matchOver ? '赢得对决' : '拿下一局'}`;
    $('result-detail').textContent = e.matchOver ? '对决落幕，下一场传奇等你书写。' : e.winner === null ? '双方生命相同，重开一回合。' : `第 ${match.round} 回合结束，先赢两局取得胜利。`;
    $('result-score').innerHTML = `${e.wins[0]} <span>:</span> ${e.wins[1]}`;
    $('next-button').innerHTML = e.matchOver ? '再战一场 <span>↗</span>' : '下一回合 <span>↗</span>';
    $('result-overlay').classList.remove('hidden'); $('pause-button').disabled = true;
    $('next-button').focus({ preventScroll: true }); clearInputs();
  }
  function next() {
    if (!match) return;
    if (match.phase === 'matchOver') { match = null; start(); }
    else if (match.phase === 'roundOver') {
      match.newRound(); $('result-overlay').classList.add('hidden'); $('pause-button').disabled = false;
      particles = []; effects.clear(); clearInputs(); $('arena').focus({ preventScroll: true });
    }
  }
  function showFile(kind) {
    const d = files[kind];
    document.querySelectorAll('[data-file]').forEach(b => b.classList.toggle('selected', b.dataset.file === kind));
    $('file-avatar').className = `file-avatar ${kind}-avatar`; $('file-name').textContent = DATA[kind].name; $('file-number').textContent = kind === 'frog' ? '01' : '02';
    $('fighter-style').textContent = d.style; $('file-description').textContent = d.description; $('fighter-tip').textContent = d.tip;
    $('stat-power').style.width = `${d.power}%`; $('stat-speed').style.width = `${d.speed}%`;
    $('skill-list').innerHTML = d.skills.map((s, i) => `<div class="skill-item ${i === 2 ? 'special' : ''}"><span class="skill-icon">${s[0]}</span><div><div class="skill-title"><strong>${s[1]}</strong>${i === 2 ? '<span>ULTIMATE</span>' : ''}<kbd>${s[2]}</kbd></div><p>${s[3]}</p></div></div>`).join('');
  }
  function showGuide() {
    if ($('guide-dialog').open) return;
    guidePaused = !!match && !match.paused && ['fight', 'countdown'].includes(match.phase);
    if (guidePaused) { match.paused = true; clearInputs(); }
    $('guide-dialog').showModal();
  }
  function fullscreen() {
    const wasFullscreen = !!document.fullscreenElement;
    const promise = wasFullscreen ? document.exitFullscreen() : $('arena').requestFullscreen ? $('arena').requestFullscreen() : null;
    const hint = () => {
      $('battle-toast').textContent = touch && touch.available ? '可直接横屏游玩，无需开启全屏' : '当前窗口不支持全屏，可在浏览器中打开';
      $('battle-toast').classList.remove('hidden'); toastTime = 3;
    };
    if (promise && promise.then) promise.then(() => {
      if (!wasFullscreen && touch && touch.available && window.screen && window.screen.orientation && window.screen.orientation.lock) {
        window.screen.orientation.lock('landscape').catch(() => {});
      }
    }).catch(hint);
    else if (!promise) hint();
  }
  function safeFrame(now) {
    try { frame(now); } catch (error) {
      if (window.ArenaBoot) window.ArenaBoot.fail(error); else throw error;
    }
  }
  function frame(now) {
    const dt = Math.min((now - (lastFrame || now)) / 1000, .05); lastFrame = now; totalTime += dt;
    if (match && !match.paused) {
      if (hitStop > 0) hitStop -= dt;
      else {
        accumulator += dt;
        while (accumulator >= DT) { match.step(DT, [inputFor(0), inputFor(1)]); pressed.clear(); events(); accumulator -= DT; }
      }
      updateHUD();
    } else { accumulator = 0; pressed.clear(); }
    if (toastTime > 0) { toastTime -= dt; if (toastTime <= 0) $('battle-toast').classList.add('hidden'); }
    render(dt);
    // A very soft pentatonic pulse; all audio is generated locally.
    if (soundEnabled && audio && match && !match.paused && match.phase === 'fight') {
      const beat = Math.floor(totalTime / .42);
      if (beat !== lastBeat) { lastBeat = beat; tone([146.83, 174.61, 196, 220, 261.63, 220, 196, 174.61][beat % 8], .3, 'sine', .009); if (beat % 4 === 0) tone(73.42, .4, 'triangle', .012); }
    }
    requestAnimationFrame(safeFrame);
  }
  const gameKeys = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'KeyJ', 'KeyK', 'KeyL', 'KeyU', 'KeyI', 'KeyO', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', ...Array.from({ length: 6 }, (_, i) => `Digit${i + 1}`), ...Array.from({ length: 6 }, (_, i) => `Numpad${i + 1}`)]);
  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey || /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (e.code === 'Escape' && $('guide-dialog').open) return;
    if ($('guide-dialog').open) return;
    if (e.code === 'KeyH') { e.preventDefault(); if (!e.repeat) showGuide(); return; }
    if (e.code === 'KeyF') { e.preventDefault(); if (!e.repeat) fullscreen(); return; }
    if (e.code === 'Escape' || e.code === 'KeyP') { if (!e.repeat && match) { e.preventDefault(); pause(); } return; }
    if (e.code === 'Enter' && e.target.tagName !== 'BUTTON') {
      e.preventDefault(); if (!e.repeat) { if (!match) start(); else if (match.paused) pause(false); else next(); } return;
    }
    if (match && !match.paused && gameKeys.has(e.code)) { e.preventDefault(); if (!held.has(e.code)) pressed.add(e.code); held.add(e.code); }
  });
  document.addEventListener('keyup', e => { held.delete(e.code); pressed.delete(e.code); });
  window.addEventListener('blur', () => { clearInputs(); if (match && !match.paused && !$('guide-dialog').open) pause(true); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && match) pause(true); });
  $('start-button').addEventListener('click', start); $('next-button').addEventListener('click', next);
  $('pause-button').addEventListener('click', () => pause()); $('resume-button').addEventListener('click', () => pause(false));
  $('quit-button').addEventListener('click', home); $('result-home-button').addEventListener('click', home);
  $('nav-arena').addEventListener('click', () => { if (match) pause(); else $('arena').scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  ['nav-guide', 'controls-button'].forEach(id => $(id).addEventListener('click', showGuide));
  ['close-guide', 'guide-done'].forEach(id => $(id).addEventListener('click', () => $('guide-dialog').close()));
  $('guide-dialog').addEventListener('close', () => { if (guidePaused && match) { match.paused = false; $('arena').focus({ preventScroll: true }); } guidePaused = false; });
  $('fullscreen-button').addEventListener('click', fullscreen);
  $('touch-fullscreen').addEventListener('click', fullscreen);
  $('touch-pause').addEventListener('click', () => pause());
  $('touch-guide').addEventListener('click', showGuide);
  $('sound-button').addEventListener('click', () => {
    soundEnabled = !soundEnabled; if (soundEnabled) { audioContext(); tone(440, .12, 'triangle', .04); }
    $('sound-button').querySelector('.sound-slash').classList.toggle('hidden', soundEnabled);
    $('sound-button').setAttribute('aria-label', soundEnabled ? '关闭声音' : '开启声音'); $('sound-button').title = soundEnabled ? '关闭声音' : '开启声音';
  });
  document.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => {
    mode = b.dataset.mode; document.querySelectorAll('[data-mode]').forEach(x => x.classList.toggle('selected', x === b));
    $('difficulty').parentElement.classList.toggle('hidden', mode === 'local');
    $('settings-note').textContent = mode === 'ai' ? '选好角色，挑战电脑' : 'P1 选定角色，P2 使用另一位';
  }));
  document.querySelectorAll('[data-character]').forEach(b => b.addEventListener('click', () => {
    character = b.dataset.character; document.querySelectorAll('[data-character]').forEach(x => x.classList.toggle('selected', x === b)); showFile(character);
  }));
  document.querySelectorAll('[data-file]').forEach(b => b.addEventListener('click', () => showFile(b.dataset.file)));
  showFile('frog'); if (window.ArenaBoot) window.ArenaBoot.ready(); requestAnimationFrame(safeFrame);
})();
