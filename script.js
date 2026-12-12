/* ===========================================================================
 * Flappy Bird — улучшенная физика, случайные трубы, сбор яиц и птенцы.
 *
 * HTML (index.html) не меняем: канвас, его адаптивный размер, стили страницы
 * и весь интерфейс (счёт, подсказки, экран проигрыша) создаются прямо здесь.
 * =========================================================================*/
(function () {
  'use strict';

  /* --------------------------------------------------------------------- *
   * 1. Размеры и параметры игры
   * --------------------------------------------------------------------- */

  var W = 400;   // логическая ширина игрового поля
  var H = 640;   // логическая высота игрового поля

  var CFG = {
    gravity: 1650,     // ускорение свободного падения, px/сек^2
    flap: -500,        // импульс взмаха крылом, px/сек
    maxFall: 850,      // предельная скорость падения
    birdR: 15,         // радиус птицы
    birdX: W * 0.30,   // птица стоит на этом X
    pipeW: 64,         // ширина трубы
    gap: 158,          // базовый просвет между трубами
    minGap: 132,       // просвет на максимальной сложности
    gapRamp: 1.4,      // уменьшение просвета за каждое очко
    spacing: 232,      // расстояние между соседними трубами
    speedBase: 168,    // начальная скорость движения труб, px/сек
    speedMax: 252,     // максимальная скорость труб
    speedRamp: 3.5,    // прирост скорости за каждое очко
    eggChance: 0.55,   // шанс появления яйца у новой трубы
    chickGap: 13,      // отступ между птицей и птенцами по X
    groundH: 100,      // высота земли
    birdUnit: 2.0,     // размер клетки пиксель-модели птицы (из C:\project\Flappy_Bird)
    marioUnit: 2.0,    // размер клетки пиксель-модели Марио
    marioScore: 15,    // на этом счёте из трубы вылезает Марио
    invulnTime: 0.9    // неуязвимость после потери птенца, сек
  };

  var GROUND_TOP = H - CFG.groundH;   // Y верхней точки земли
  var PLAY_H = GROUND_TOP;            // высота игровой области над землёй

  var BIRD_W = 17;    // ширина пиксель-модели птицы, в клетках
  var BIRD_H = 12;    // высота пиксель-модели птицы, в клетках
  var MARIO_W = 12;   // ширина пиксель-модели Марио, в клетках
  var MARIO_H = 16;   // высота пиксель-модели Марио, в клетках

  var PAL = {
    skyTop: '#3ba7c9', skyMid: '#8fd8e8', skyLow: '#dff3f7',
    grass: '#7ec850', dirt: '#ded895', dirtDark: '#cbbd7a',
    pipeHi: '#9be35f', pipeMid: '#5ec639', pipeLo: '#3f8f2b', pipeEdge: '#2c6419',
    birdBody: '#f6d31f', birdWing: '#e2b409', birdBelly: '#fdf2b0', beak: '#ef7d1c',
    egg: '#fffdf3', eggSpot: '#ffd166'
  };

  /* --------------------------------------------------------------------- *
   * 2. Канвас и адаптация под окно (HTML не трогаем — всё делаем тут)
   * --------------------------------------------------------------------- */

  var canvas = document.createElement('canvas');
  var ctx = canvas.getContext('2d');
  var DPR = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
  canvas.width = Math.round(W * DPR);
  canvas.height = Math.round(H * DPR);

  var body = document.body;
  body.style.margin = '0';
  body.style.height = '100vh';
  body.style.overflow = 'hidden';
  body.style.background = 'radial-gradient(circle at 50% 18%, #2b3d4d 0%, #10161c 72%)';
  body.style.display = 'flex';
  body.style.alignItems = 'center';
  body.style.justifyContent = 'center';
  body.style.touchAction = 'none';
  body.style.userSelect = 'none';
  body.style.webkitUserSelect = 'none';
  document.documentElement.style.height = '100%';

  canvas.style.display = 'block';
  canvas.style.cursor = 'pointer';
  canvas.style.touchAction = 'none';
  canvas.style.borderRadius = '14px';
  canvas.style.boxShadow = '0 26px 70px rgba(0,0,0,.55)';
  canvas.style.background = PAL.skyMid;
  body.appendChild(canvas);

  function resize() {
    var pad = 20;
    var scale = Math.min((window.innerWidth - pad) / W, (window.innerHeight - pad) / H);
    if (!isFinite(scale) || scale <= 0) scale = 1;
    canvas.style.width = Math.round(W * scale) + 'px';
    canvas.style.height = Math.round(H * scale) + 'px';
  }
  window.addEventListener('resize', resize);
  resize();

  /* --------------------------------------------------------------------- *
   * 3. Состояние игры
   * --------------------------------------------------------------------- */

  var STATE = { ready: 'ready', playing: 'playing', dead: 'dead' };

  var game = {
    state: STATE.ready,
    score: 0,            // пройдено труб
    eggs: 0,             // собрано яиц
    best: 0,
    t: 0,                // время, сек
    speed: CFG.speedBase,
    gap: CFG.gap,
    shake: 0,
    deadTime: 0,
    marioPending: false,     // на следующей трубе должен появиться Марио
    marioNext: CFG.marioScore // счёт, на котором вылезет следующий Марио
  };

  try {
    var saved = parseInt(window.localStorage.getItem('flappy.best'), 10);
    if (!isNaN(saved)) game.best = saved;
  } catch (e) { /* localStorage может быть недоступен */ }

  var bird  = { x: CFG.birdX, y: PLAY_H * 0.5, vy: 0, rot: 0, wing: 0, invuln: 0 };
  var pipes = [];   // трубы
  var eggs  = [];   // яйца
  var chicks = [];  // птенцы, летящие за игроком

  /* --------------------------------------------------------------------- *
   * 4. Звук на WebAudio (без внешних файлов)
   * --------------------------------------------------------------------- */

  var audio = null;
  var muted = false;

  function ensureAudio() {
    try {
      if (!audio) {
        var AC = window.AudioContext || window.webkitAudioContext;
        if (AC) audio = new AC();
      }
      if (audio && audio.state === 'suspended') audio.resume();
    } catch (e) { audio = null; }
  }

  function tone(freq, dur, type, vol, delay, slideTo) {
    if (!audio || muted || audio.state !== 'running') return;
    var t0 = audio.currentTime + (delay || 0);
    var osc = audio.createOscillator();
    var g = audio.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol || 0.14, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g);
    g.connect(audio.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.03);
  }

  function sfx(name) {
    if (name === 'flap') tone(300, 0.12, 'square', 0.10, 0, 520);
    else if (name === 'score') tone(880, 0.11, 'sine', 0.13, 0, 1180);
    else if (name === 'egg') { tone(620, 0.09, 'triangle', 0.13); tone(990, 0.16, 'triangle', 0.13, 0.08); }
    else if (name === 'hit') tone(150, 0.30, 'sawtooth', 0.18, 0, 70);
    else if (name === 'start') { tone(520, 0.10, 'sine', 0.12); tone(780, 0.14, 'sine', 0.12, 0.09); }
    else if (name === 'shield') { tone(340, 0.10, 'triangle', 0.16); tone(200, 0.20, 'triangle', 0.14, 0.06); }
    else if (name === 'mario') { tone(392, 0.10, 'square', 0.11); tone(523, 0.10, 'square', 0.11, 0.10); tone(659, 0.14, 'square', 0.11, 0.20); }
  }

  /* --------------------------------------------------------------------- *
   * 5. Логика: сброс, взмах, смерть
   * --------------------------------------------------------------------- */

  function reset() {
    game.state = STATE.ready;
    game.score = 0;
    game.eggs = 0;
    game.t = 0;
    game.speed = CFG.speedBase;
    game.gap = CFG.gap;
    game.shake = 0;
    game.deadTime = 0;
    game.marioPending = false;
    game.marioNext = CFG.marioScore;
    bird.x = CFG.birdX;
    bird.y = PLAY_H * 0.5;
    bird.vy = 0;
    bird.rot = 0;
    bird.wing = 0;
    bird.invuln = 0;
    pipes.length = 0;
    eggs.length = 0;
    chicks.length = 0;
  }

  function press() {
    ensureAudio();
    if (game.state === STATE.dead) {
      if (game.deadTime > 0.45) { reset(); sfx('start'); }
    } else if (game.state === STATE.ready) {
      game.state = STATE.playing;
      bird.vy = CFG.flap;
      bird.wing = 0;
      sfx('flap');
    } else {
      bird.vy = CFG.flap;
      bird.wing = 0;
      sfx('flap');
    }
  }

  function die() {
    if (game.state !== STATE.playing) return;
    game.state = STATE.dead;
    game.deadTime = 0;
    game.shake = 14;
    sfx('hit');
    if (game.score > game.best) {
      game.best = game.score;
      try { window.localStorage.setItem('flappy.best', String(game.best)); } catch (e) {}
    }
  }

  /* --------------------------------------------------------------------- *
   * 6. Трубы, яйца и столкновения
   * --------------------------------------------------------------------- */

  function spawnPipe() {
    var gap = game.gap;
    var topLimit = 46;                       // минимальный отступ сверху
    var bottomLimit = 70;                    // минимальный отступ снизу
    var minTop = topLimit;
    var maxTop = PLAY_H - gap - bottomLimit;
    if (maxTop < minTop) maxTop = minTop;
    var gapY = minTop + Math.random() * (maxTop - minTop);   // случайное положение
    var pipe = { x: W + 12, gapY: gapY, gapH: gap, passed: false, mario: null };
    // на 15 очках (и каждые следующие 15) из очередной трубы полезет Марио
    if (game.marioPending) {
      pipe.mario = { phase: 'wait', t: 0, feet: gapY + gap + MARIO_H * CFG.marioUnit };
      game.marioPending = false;
    }
    pipes.push(pipe);

    // случайное яйцо летит между этой и следующей трубой
    if (Math.random() < CFG.eggChance) {
      eggs.push({
        x: W + 12 + CFG.spacing * 0.5,
        y: 92 + Math.random() * (PLAY_H - 184),
        r: 12,
        wob: Math.random() * Math.PI * 2,
        taken: false
      });
    }
  }

  function circleHitsRect(cx, cy, r, rx, ry, rw, rh) {
    var nx = Math.max(rx, Math.min(cx, rx + rw));
    var ny = Math.max(ry, Math.min(cy, ry + rh));
    var dx = cx - nx, dy = cy - ny;
    return dx * dx + dy * dy <= r * r;
  }

  function updatePipes(dt) {
    var i, p;
    for (i = 0; i < pipes.length; i++) {
      p = pipes[i];
      p.x -= game.speed * dt;
      if (p.mario) updateMario(p, dt);
      if (!p.passed && p.x + CFG.pipeW < bird.x) {
        p.passed = true;
        game.score += 1;
        game.shake = Math.max(game.shake, 2.2);
        sfx('score');
        if (game.score >= game.marioNext) {
          game.marioPending = true;
          game.marioNext += CFG.marioScore;
        }
      }
    }
    for (i = pipes.length - 1; i >= 0; i--) {
      if (pipes[i].x + CFG.pipeW < -40) pipes.splice(i, 1);
    }
    var last = pipes[pipes.length - 1];
    if (!last || last.x <= W - CFG.spacing) spawnPipe();
  }

  function updateEggs(dt) {
    var i;
    for (i = 0; i < eggs.length; i++) {
      eggs[i].x -= game.speed * dt;
      eggs[i].wob += dt * 3.5;
    }
    for (i = eggs.length - 1; i >= 0; i--) {
      if (eggs[i].x < -40 || eggs[i].taken) eggs.splice(i, 1);
    }
  }

  /* --- Марио, который вылезает из трубы (появляется на 15 очках) --- */

  function updateMario(pipe, dt) {
    var m = pipe.mario;
    if (!m) return;
    var standFeet = pipe.gapY + pipe.gapH;                 // верх нижней трубы
    var startFeet = standFeet + MARIO_H * CFG.marioUnit;   // спрятан внутри трубы
    if (m.phase === 'wait') {
      m.feet = startFeet;
      if (pipe.x < W - 40) { m.phase = 'rise'; m.t = 0; sfx('mario'); }
      return;
    }
    m.t += dt;
    if (m.phase === 'rise') {
      var k = Math.min(1, m.t / 0.7);                      // ~0.7 сек на выход
      m.feet = startFeet + (standFeet - startFeet) * k;
      if (k >= 1) { m.phase = 'idle'; m.t = 0; }
    } else {
      m.feet = standFeet + Math.sin(m.t * 5) * 3;          // лёгкие подпрыгивания
    }
  }

  function marioBox(pipe) {
    var m = pipe.mario;
    if (!m) return null;
    var unit = CFG.marioUnit;
    var w = MARIO_W * unit, h = MARIO_H * unit;
    var x = pipe.x + CFG.pipeW / 2 - w / 2;
    var y = m.feet - h;
    return { x: x, y: y, w: w, h: h };
  }

  function hitHazard() {
    if (bird.invuln > 0) return;
    if (chicks.length > 0) {
      chicks.pop();                       // птенец-щит пропадает...
      bird.invuln = CFG.invulnTime;       // ...а птица летит дальше
      game.shake = Math.max(game.shake, 6);
      sfx('shield');
      return;
    }
    die();
  }

  function checkCollisions() {
    var r = CFG.birdR * 0.84;   // чуть прощающий хитбокс по трубам
    var i, p, e, dx, dy, rr;
    var hit = false;

    for (i = 0; i < pipes.length; i++) {
      p = pipes[i];
      var hitTop = circleHitsRect(bird.x, bird.y, r, p.x, -60, CFG.pipeW, p.gapY + 60);
      var hitBot = circleHitsRect(bird.x, bird.y, r, p.x, p.gapY + p.gapH, CFG.pipeW, H);
      if (hitTop || hitBot) { hit = true; break; }
      // столкновение с Марио — тоже опасный объект
      if (p.mario) {
        var b = marioBox(p);
        if (b && circleHitsRect(bird.x, bird.y, r,
              b.x + b.w * 0.15, b.y + b.h * 0.05, b.w * 0.7, b.h * 0.9)) { hit = true; break; }
      }
    }
    if (hit) {
      hitHazard();
      if (game.state !== STATE.playing) return;   // если смерть — дальше не считаем
    }

    for (i = 0; i < eggs.length; i++) {
      e = eggs[i];
      if (e.taken) continue;
      dx = bird.x - e.x;
      dy = bird.y - e.y;
      rr = CFG.birdR + e.r;
      if (dx * dx + dy * dy <= rr * rr) {
        e.taken = true;
        game.eggs += 1;
        // на месте сбора появляется птенец и летит за игроком
        chicks.push({ x: bird.x, y: bird.y, rot: bird.rot, phase: Math.random() * 6.283 });
        game.shake = Math.max(game.shake, 3);
        sfx('egg');
      }
    }
  }

  /* --------------------------------------------------------------------- *
   * 7. Птенцы-хвост и основной апдейт физики
   * --------------------------------------------------------------------- */

  function updateChicks(dt) {
    var lx = bird.x, ly = bird.y, lr = bird.rot;
    for (var i = 0; i < chicks.length; i++) {
      var c = chicks[i];
      var tx = Math.max(10, lx - CFG.chickGap);   // держимся позади ведущего
      var ty = ly;
      var k = Math.min(1, dt * 7);
      c.x += (tx - c.x) * k;
      c.y += (ty - c.y) * k;
      c.rot += (lr - c.rot) * Math.min(1, dt * 5);
      c.phase += dt * 9;
      lx = c.x; ly = c.y; lr = c.rot;             // следующий птенец держится за этим
    }
  }

  function update(dt) {
    game.t += dt;

    // сложность растёт вместе со счётом
    game.speed = Math.min(CFG.speedMax, CFG.speedBase + game.score * CFG.speedRamp);
    game.gap = Math.max(CFG.minGap, CFG.gap - game.score * CFG.gapRamp);

    if (game.state === STATE.playing) {
      if (bird.invuln > 0) bird.invuln = Math.max(0, bird.invuln - dt);
      // физика птицы: гравитация + предельная скорость
      bird.vy += CFG.gravity * dt;
      if (bird.vy > CFG.maxFall) bird.vy = CFG.maxFall;
      bird.y += bird.vy * dt;

      // потолок не убивает — просто ограничивает
      if (bird.y - CFG.birdR < 0) { bird.y = CFG.birdR; bird.vy = 0; }

      // плавный наклон по вертикальной скорости
      var targetRot = Math.max(-0.45, Math.min(1.35, bird.vy / 480));
      bird.rot += (targetRot - bird.rot) * Math.min(1, dt * 10);
      bird.wing += dt * 14;

      updatePipes(dt);
      updateEggs(dt);
      checkCollisions();

      // земля
      if (bird.y + CFG.birdR >= GROUND_TOP) {
        bird.y = GROUND_TOP - CFG.birdR;
        die();
      }
    } else if (game.state === STATE.ready) {
      // лёгкое покачивание перед стартом
      bird.y = PLAY_H * 0.5 + Math.sin(game.t * 3.2) * 6;
      bird.rot = Math.sin(game.t * 3.2) * 0.08;
      bird.wing += dt * 8;
    } else {
      // падение после столкновения
      game.deadTime += dt;
      bird.vy += CFG.gravity * dt;
      if (bird.vy > CFG.maxFall) bird.vy = CFG.maxFall;
      bird.y += bird.vy * dt;
      if (bird.y + CFG.birdR >= GROUND_TOP) {
        bird.y = GROUND_TOP - CFG.birdR;
        bird.vy = 0;
      }
      var fallRot = Math.max(-0.45, Math.min(1.6, bird.vy / 430));
      bird.rot += (fallRot - bird.rot) * Math.min(1, dt * 8);
    }

    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 34);
    updateChicks(dt);
  }

  /* --------------------------------------------------------------------- *
   * 8. Отрисовка
   * --------------------------------------------------------------------- */

  var clouds = [];
  (function initClouds() {
    for (var i = 0; i < 7; i++) {
      clouds.push({
        x: Math.random() * W,
        y: 40 + Math.random() * (PLAY_H - 220),
        s: 0.6 + Math.random() * 0.9,
        sp: 6 + Math.random() * 10
      });
    }
  })();

  function drawBackground() {
    var g = ctx.createLinearGradient(0, 0, 0, GROUND_TOP);
    g.addColorStop(0, PAL.skyTop);
    g.addColorStop(0.62, PAL.skyMid);
    g.addColorStop(1, PAL.skyLow);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, GROUND_TOP);

    // солнце
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#fff6c2';
    ctx.beginPath();
    ctx.arc(W - 70, 82, 40, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // облака с параллаксом
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    var span = W + 160;
    for (var i = 0; i < clouds.length; i++) {
      var c = clouds[i];
      var cx = ((c.x - game.t * c.sp) % span + span) % span - 80;
      drawCloud(cx, c.y, c.s);
    }
  }

  function drawCloud(x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y, 20 * s, 0, Math.PI * 2);
    ctx.arc(x + 24 * s, y + 4 * s, 15 * s, 0, Math.PI * 2);
    ctx.arc(x - 22 * s, y + 5 * s, 14 * s, 0, Math.PI * 2);
    ctx.arc(x + 6 * s, y - 12 * s, 16 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawPipe(x, gapY, gapH) {
    var capH = 26;
    var capOver = 7;
    var grad = ctx.createLinearGradient(x, 0, x + CFG.pipeW, 0);
    grad.addColorStop(0, PAL.pipeLo);
    grad.addColorStop(0.22, PAL.pipeHi);
    grad.addColorStop(0.55, PAL.pipeMid);
    grad.addColorStop(1, PAL.pipeLo);

    function segment(by, bh, capAtTop) {
      ctx.fillStyle = grad;
      ctx.fillRect(x, by, CFG.pipeW, bh);

      ctx.fillStyle = PAL.pipeEdge;
      ctx.fillRect(x, by, 3, bh);
      ctx.fillRect(x + CFG.pipeW - 3, by, 3, bh);

      var cy = capAtTop ? by : by + bh - capH;
      ctx.fillStyle = grad;
      ctx.fillRect(x - capOver, cy, CFG.pipeW + capOver * 2, capH);
      ctx.strokeStyle = PAL.pipeEdge;
      ctx.lineWidth = 2;
      ctx.strokeRect(x - capOver + 1, cy + 1, CFG.pipeW + capOver * 2 - 2, capH - 2);
    }

    segment(-60, gapY + 60, false);                          // верхняя труба
    segment(gapY + gapH, GROUND_TOP - (gapY + gapH), true);  // нижняя труба
  }

  /* --------------------------------------------------------------------- *
   * 8.1. Пиксель-модели из оригинала (C:\project\Flappy_Bird):
   *      птица 17x12 клеток и Марио 12x16 клеток, нарисованы через fillRect.
   * --------------------------------------------------------------------- */

  // птица: контур (Black) и заливки (Gold / White / Orange)
  var BIRD_OUTLINE = [
    [6,0,6,1],[4,1,2,1],[12,1,1,1],[3,2,1,1],[9,2,1,1],[13,2,1,1],[10,1,1,1],
    [2,3,4,1],[9,3,1,1],[12,3,1,1],[14,3,1,1],[1,4,1,1],[6,4,1,1],[9,4,1,1],
    [12,4,1,1],[14,4,1,1],[0,5,1,3],[7,5,1,2],[10,5,1,1],[14,5,1,1],[11,6,5,1],
    [2,7,5,1],[10,7,1,1],[16,7,1,1],[1,8,1,1],[11,8,5,1],[2,9,1,1],[10,9,1,1],
    [15,9,1,1],[3,10,3,1],[11,10,4,1],[6,11,5,1]
  ];
  var BIRD_BODY = [
    [6,1,4,1],[4,2,5,1],[6,3,3,1],[7,4,2,1],[8,5,2,1],[8,6,3,1],[7,7,3,1],
    [2,8,9,1],[3,9,7,1],[6,10,5,1]
  ];
  var BIRD_EYE = [
    [1,7,1,1],[11,1,1,1],[10,2,3,1],[10,3,2,1],[13,3,1,1],[10,4,2,1],[13,4,1,1],
    [11,5,3,1],[2,4,4,1],[1,5,6,1],[1,6,6,1]
  ];
  var BIRD_BEAK = [ [11,7,5,1],[11,9,4,1] ];

  // Марио: кепка и комбинезон (Red), одежда (Olive), кожа (SandyBrown)
  var MARIO_CAP = [
    [4,0,5,1],[1,1,9,1],[7,7,1,3],[4,7,1,3],[8,10,1,4],[4,10,4,1],[5,11,2,1],
    [3,10,1,4],[4,12,4,1],[9,13,1,1],[2,13,1,1]
  ];
  var MARIO_OVERALL = [
    [7,2,3,1],[10,3,1,3],[8,3,1,2],[7,4,1,1],[4,2,1,2],[3,4,1,1],[1,5,4,1],
    [8,7,2,1],[5,7,2,3],[8,8,3,1],[1,8,3,1],[8,9,4,1],[0,9,4,1],[9,10,1,1],
    [2,10,1,1],[8,14,3,1],[1,14,3,1],[8,15,4,1],[0,15,4,1]
  ];
  var MARIO_SKIN = [
    [4,4,1,1],[5,2,2,4],[3,2,1,2],[9,3,1,3],[7,3,1,1],[1,3,2,1],[0,4,3,1],
    [7,5,2,1],[2,6,7,1],[10,10,2,3],[0,10,2,3],[9,11,1,1],[2,11,1,1],
    [7,11,1,1],[4,11,1,1]
  ];

  function fillParts(parts, unit, color) {
    ctx.fillStyle = color;
    for (var i = 0; i < parts.length; i++) {
      var r = parts[i];
      ctx.fillRect(r[0] * unit, r[1] * unit, r[2] * unit, r[3] * unit);
    }
  }

  function drawBirdModel(unit, bodyColor) {
    fillParts(BIRD_OUTLINE, unit, '#000000');            // Black
    fillParts(BIRD_BODY, unit, bodyColor || '#FFD700');  // Gold
    fillParts(BIRD_EYE, unit, '#FFFFFF');                // White
    fillParts(BIRD_BEAK, unit, '#FFA500');               // Orange
  }

  function drawMarioModel(unit) {
    fillParts(MARIO_CAP, unit, '#E52521');       // Red
    fillParts(MARIO_OVERALL, unit, '#7B8B2B');   // Olive
    fillParts(MARIO_SKIN, unit, '#F4A460');      // SandyBrown
  }

  function drawEggs() {
    for (var i = 0; i < eggs.length; i++) {
      var e = eggs[i];
      var bob = Math.sin(e.wob) * 2.5;
      ctx.save();
      ctx.translate(e.x, e.y + bob);
      ctx.rotate(Math.sin(e.wob * 0.7) * 0.12);
      ctx.shadowColor = 'rgba(255,220,120,.9)';
      ctx.shadowBlur = 14;
      ctx.fillStyle = PAL.egg;
      ctx.beginPath();
      ctx.ellipse(0, 0, e.r, e.r * 1.32, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = PAL.eggSpot;
      ctx.beginPath();
      ctx.arc(-3, -3, 2.4, 0, Math.PI * 2);
      ctx.arc(4, 2, 2, 0, Math.PI * 2);
      ctx.arc(-1, 7, 1.7, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  function drawBird() {
    var unit = CFG.birdUnit;
    ctx.save();
    ctx.translate(bird.x, bird.y);
    ctx.rotate(bird.rot);
    // модель рисуется от левого-верхнего угла спрайта, поэтому центрируем её
    ctx.translate(-BIRD_W / 2 * unit, -BIRD_H / 2 * unit);
    drawBirdModel(unit);
    ctx.restore();
  }

  function drawChicks() {
    // дальних птенцов рисуем первыми, чтобы ближние перекрывали их
    var unit = CFG.birdUnit * 0.55;
    for (var i = chicks.length - 1; i >= 0; i--) {
      var c = chicks[i];
      var wob = Math.sin(c.phase) * 2.5;
      ctx.save();
      ctx.translate(c.x, c.y + wob);
      ctx.rotate(c.rot * 0.5);
      ctx.translate(-BIRD_W / 2 * unit, -BIRD_H / 2 * unit);
      drawBirdModel(unit, '#FFE873');   // птенцы чуть светлее
      ctx.restore();
    }
  }

  function drawMario(pipe) {
    var m = pipe.mario;
    if (!m) return;
    var unit = CFG.marioUnit;
    var x = pipe.x + CFG.pipeW / 2 - (MARIO_W / 2) * unit;
    ctx.save();
    // «окно» над нижней трубой — Марио появляется именно из неё
    ctx.beginPath();
    ctx.rect(0, -80, W, (pipe.gapY + pipe.gapH) + 80);
    ctx.clip();
    ctx.translate(x, m.feet - MARIO_H * unit);
    drawMarioModel(unit);
    ctx.restore();
  }

  function drawGround() {
    ctx.fillStyle = PAL.dirt;
    ctx.fillRect(0, GROUND_TOP, W, CFG.groundH);

    var off = (game.t * game.speed) % 40;
    ctx.fillStyle = PAL.dirtDark;
    var x;
    for (x = -off; x < W; x += 40) {
      ctx.beginPath();
      ctx.moveTo(x, GROUND_TOP + 24);
      ctx.lineTo(x + 18, GROUND_TOP + 24);
      ctx.lineTo(x + 9, GROUND_TOP + 38);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = PAL.grass;
    ctx.fillRect(0, GROUND_TOP, W, 14);
    ctx.fillStyle = 'rgba(255,255,255,.35)';
    ctx.fillRect(0, GROUND_TOP, W, 3);
    ctx.fillStyle = 'rgba(0,0,0,.10)';
    ctx.fillRect(0, GROUND_TOP, W, 4);
  }

  function drawText(text, x, y, size, align, fill, stroke) {
    ctx.font = 'bold ' + size + 'px "Segoe UI", Arial, sans-serif';
    ctx.textAlign = align || 'center';
    ctx.textBaseline = 'middle';
    if (stroke) {
      ctx.lineWidth = Math.max(3, size * 0.12);
      ctx.strokeStyle = stroke;
      ctx.strokeText(text, x, y);
    }
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }

  function drawHUD() {
    drawText(String(game.score), W / 2, 74, 54, 'center', '#ffffff', '#2b2b2b');

    // иконка яйца + счётчик собранных яиц (птенцов)
    ctx.save();
    ctx.translate(W - 96, 46);
    ctx.fillStyle = PAL.egg;
    ctx.strokeStyle = '#c9a94e';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 8, 10.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.restore();
    drawText('x ' + game.eggs, W - 74, 46, 22, 'left', '#ffffff', '#2b2b2b');
  }

  function drawReady() {
    drawText('Flappy Bird', W / 2, H * 0.25, 46, 'center', '#ffffff', '#1f6f8b');
    ctx.globalAlpha = 0.4 + (0.5 + 0.5 * Math.sin(game.t * 4)) * 0.6;
    drawText('▲', W / 2, H * 0.335 + Math.sin(game.t * 4) * 4, 30, 'center', '#ffd166', '#2b2b2b');
    ctx.globalAlpha = 1;
    drawText('Нажми, чтобы начать', W / 2, H * 0.39, 22, 'center', '#ffffff', '#2b2b2b');
    drawText('Собирай яйца — за тобой полетит птенец', W / 2, H * 0.455, 15, 'center', '#ffffff', '#2b2b2b');
    drawText('Птенец спасает от одного удара', W / 2, H * 0.495, 15, 'center', '#ffffff', '#2b2b2b');
    drawText('На 15 очках из трубы вылезет Марио!', W / 2, H * 0.535, 15, 'center', '#ffd166', '#2b2b2b');
    drawText('Управление: клик / пробел / ↑', W / 2, H * 0.60, 14, 'center', '#ffffff', '#2b2b2b');
  }

  function drawGameOver() {
    ctx.fillStyle = 'rgba(15,22,28,.55)';
    ctx.fillRect(0, 0, W, H);
    drawText('Игра окончена', W / 2, H * 0.32, 38, 'center', '#ffffff', '#b23b3b');
    drawText('Счёт: ' + game.score, W / 2, H * 0.43, 24, 'center', '#ffffff', '#2b2b2b');
    drawText('Птенцов: ' + chicks.length, W / 2, H * 0.485, 20, 'center', '#ffffff', '#2b2b2b');
    drawText('Рекорд: ' + game.best, W / 2, H * 0.545, 20, 'center', '#ffd166', '#2b2b2b');

    if (game.deadTime > 0.45) {
      ctx.globalAlpha = 0.45 + (0.5 + 0.5 * Math.sin(game.t * 5)) * 0.55;
      drawText('Нажми, чтобы играть снова', W / 2, H * 0.68, 20, 'center', '#ffffff', '#2b2b2b');
      ctx.globalAlpha = 1;
    }
  }

  /* --------------------------------------------------------------------- *
   * 9. Полный кадр, ввод и главный цикл
   * --------------------------------------------------------------------- */

  function draw() {
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

    // тряска экрана при столкновениях
    var sx = 0, sy = 0;
    if (game.shake > 0) {
      sx = (Math.random() - 0.5) * game.shake;
      sy = (Math.random() - 0.5) * game.shake;
    }
    ctx.save();
    ctx.translate(sx, sy);

    ctx.clearRect(-10, -10, W + 20, H + 20);
    drawBackground();

    for (var i = 0; i < pipes.length; i++) {
      drawPipe(pipes[i].x, pipes[i].gapY, pipes[i].gapH);
    }

    drawEggs();

    // Марио вылезает из нижней трубы
    var j;
    for (j = 0; j < pipes.length; j++) {
      if (pipes[j].mario) drawMario(pipes[j]);
    }

    drawChicks();
    // мигание во время неуязвимости (птица «прошла сквозь» объект за счёт птенца)
    if (!(bird.invuln > 0 && Math.floor(game.t * 20) % 2 === 0)) drawBird();
    drawGround();

    ctx.restore();

    drawHUD();
    if (game.state === STATE.ready) drawReady();
    else if (game.state === STATE.dead) drawGameOver();
  }

  function onPress(e) {
    if (e && e.cancelable) e.preventDefault();
    press();
  }

  canvas.addEventListener('pointerdown', onPress, { passive: false });
  canvas.addEventListener('touchstart', function (e) {
    if (e.cancelable) e.preventDefault();   // запрещаем прокрутку на тач-экранах
  }, { passive: false });

  window.addEventListener('keydown', function (e) {
    if (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') {
      e.preventDefault();
      press();
    } else if (e.code === 'KeyM') {
      muted = !muted;
    } else if (e.code === 'KeyR') {
      reset();
    }
  });

  var lastTs = 0;
  function loop(ts) {
    if (!lastTs) lastTs = ts;
    var dt = (ts - lastTs) / 1000;
    lastTs = ts;
    if (!(dt > 0)) dt = 0;      // защита от отрицательных значений
    if (dt > 0.05) dt = 0.05;   // защита от рывков при потере фокуса
    update(dt);
    draw();
    window.requestAnimationFrame(loop);
  }

  reset();
  window.requestAnimationFrame(loop);
})();
