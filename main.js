(() => {
  const $ = (sel) => document.querySelector(sel);

  const elStart = $("#screen-start");
  const elSelect = $("#screen-select");
  const elGame = $("#screen-game");

  const btnToSelect = $("#btn-to-select");
  const btnQuickStart = $("#btn-quick-start");
  const btnBackToStart = $("#btn-back-to-start");
  const btnSelectConfirm = $("#btn-select-confirm");

  const characterGrid = $("#character-grid");
  const selectedNameEl = $("#selected-character-name");
  const selectedStatsEl = $("#selected-character-stats");

  const hudScore = $("#hud-score");
  const hudLives = $("#hud-lives");
  const hudDifficulty = $("#hud-difficulty");

  const btnPause = $("#btn-pause");
  const btnExitGame = $("#btn-exit-game");

  const overlay = $("#game-overlay");
  const overlayTitle = $("#overlay-title");
  const overlayBody = $("#overlay-body");
  const btnOverlayResume = $("#btn-overlay-resume");
  const btnOverlayRetry = $("#btn-overlay-retry");
  const btnOverlayBack = $("#btn-overlay-back");

  const canvas = $("#gameCanvas");
  const ctx = canvas.getContext("2d");

  const WORLD_W = 480;
  const WORLD_H = 640;

  const keys = new Set();

  const CHARACTERS = [
    {
      id: "nova",
      name: "Nova·疾风",
      tag: "平衡型：稳定输出",
      emoji: "⚡",
      shipStyle: "nova",
      speed: 260,
      lives: 3,
      fireIntervalMs: 260,
      bulletSpeed: 560,
      shootMode: "single",
      bulletColor: "#60a5fa",
      enemyColor: "#ef4444",
    },
    {
      id: "ace",
      name: "Ace·火力",
      tag: "快射型：更高DPS",
      emoji: "🚀",
      shipStyle: "ace",
      speed: 290,
      lives: 2,
      fireIntervalMs: 185,
      bulletSpeed: 585,
      shootMode: "single",
      bulletColor: "#fbbf24",
      enemyColor: "#fb7185",
    },
    {
      id: "guardian",
      name: "Guardian·护盾",
      tag: "散射型：更易清场",
      emoji: "🛡️",
      shipStyle: "guardian",
      speed: 230,
      lives: 4,
      fireIntervalMs: 330,
      bulletSpeed: 520,
      shootMode: "spread",
      bulletColor: "#34d399",
      enemyColor: "#f97316",
    },
  ];

  const POWERUP_DEFS = [
    { type: "heal",      label: "生命恢复", emoji: "❤️", color: "#fb7185", desc: "恢复1点生命值",           durationMs: 0 },
    { type: "speed",     label: "加速",     emoji: "💨", color: "#60a5fa", desc: "移动速度提升50%，持续5秒", durationMs: 5000 },
    { type: "rapid",     label: "急速射击", emoji: "🔥", color: "#fbbf24", desc: "射速翻倍，持续5秒",       durationMs: 5000 },
    { type: "spread",    label: "散射弹幕", emoji: "✨", color: "#34d399", desc: "切换为散射三连，持续5秒",  durationMs: 5000 },
    { type: "invincible",label: "无敌护盾", emoji: "🛡️", color: "#c084fc", desc: "免疫伤害，持续4秒",       durationMs: 4000 },
  ];

  const state = {
    screen: "start",
    selectedCharacterId: null,
    isPaused: false,
    running: false,
    gameOver: false,
    score: 0,
    difficulty: 1,
    wave: 1,
  };

  const inputCooldown = {
    pauseToggleLock: false,
  };

  function showScreen(target) {
    elStart.classList.toggle("is-active", target === "start");
    elSelect.classList.toggle("is-active", target === "select");
    elGame.classList.toggle("is-active", target === "game");
    state.screen = target;
  }

  function setSelectedCharacter(id) {
    state.selectedCharacterId = id;
    const c = CHARACTERS.find((x) => x.id === id);
    selectedNameEl.textContent = c ? c.name : "暂无";
    if (c) {
      selectedStatsEl.innerHTML = `
        <div>速度：${c.speed}</div>
        <div>射速：每 ${Math.round(c.fireIntervalMs)} ms</div>
        <div>生命：${c.lives}</div>
        <div>射击：${c.shootMode === "spread" ? "散射三连" : "单发"}</div>
      `;
    } else {
      selectedStatsEl.textContent = "";
    }

    btnSelectConfirm.disabled = !state.selectedCharacterId;
    [...characterGrid.querySelectorAll(".char-card")].forEach((card) => {
      card.classList.toggle("is-selected", card.dataset.id === id);
    });
  }

  function createCharacterCards() {
    characterGrid.innerHTML = "";
    for (const c of CHARACTERS) {
      const card = document.createElement("div");
      card.className = "char-card";
      card.dataset.id = c.id;
      card.setAttribute("role", "listitem");
      card.tabIndex = 0;
      card.innerHTML = `
        <div class="char-top">
          <div class="char-emoji">${c.emoji}</div>
          <div>
            <div class="char-name">${c.name}</div>
            <div class="char-tag">${c.tag}</div>
          </div>
        </div>
        <div class="char-bullets">
          <div>速度：${c.speed}</div>
          <div>生命：${c.lives}</div>
          <div>射速：${Math.round(1000 / c.fireIntervalMs)} 发/秒</div>
          <div>射击：${c.shootMode === "spread" ? "散射三连" : "单发"}</div>
        </div>
      `;

      const onSelect = () => setSelectedCharacter(c.id);
      card.addEventListener("click", onSelect);
      card.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          onSelect();
        }
      });

      characterGrid.appendChild(card);
    }
  }

  // -------------------- 游戏状态 --------------------
  const game = {
    player: null,
    bullets: [],
    enemies: [],
    particles: [],
    stars: [],
    powerups: [],
    activeEffects: [],
    spawnAcc: 0,
    powerupSpawnAcc: 0,
    lastT: 0,
    rafId: 0,
    pauseRequested: false,
    invincibleUntil: 0,
    cooldownFireMs: 0,
    enemySpawnIntervalMs: 900,
    nextWaveAtScore: 350,
  };

  function resetWorld() {
    game.player = null;
    game.bullets = [];
    game.enemies = [];
    game.particles = [];
    game.powerups = [];
    game.activeEffects = [];
    game.spawnAcc = 0;
    game.powerupSpawnAcc = 0;
    game.cooldownFireMs = 0;
    game.invincibleUntil = 0;
    game.enemySpawnIntervalMs = 900;
    game.nextWaveAtScore = 350;
    game.stars = Array.from({ length: 90 }, () => ({
      x: Math.random() * WORLD_W,
      y: Math.random() * WORLD_H,
      r: Math.random() * 1.8 + 0.4,
      v: Math.random() * 90 + 40,
      tw: Math.random() * Math.PI * 2,
      twV: Math.random() * 0.8 + 0.2,
    }));
  }

  function dprSetup() {
    const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));
    canvas.dataset.dpr = String(dpr);
    canvas.width = Math.floor(WORLD_W * dpr);
    canvas.height = Math.floor(WORLD_H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.imageSmoothingEnabled = true;
  }

  function initGame() {
    const c = CHARACTERS.find((x) => x.id === state.selectedCharacterId);
    if (!c) return;

    state.running = true;
    state.gameOver = false;
    state.isPaused = false;
    state.score = 0;
    state.wave = 1;
    state.difficulty = 1;

    hudScore.textContent = "0";
    hudLives.textContent = String(c.lives);
    hudDifficulty.textContent = "1";

    resetWorld();

    // 玩家
    game.player = {
      x: WORLD_W / 2,
      y: WORLD_H - 80,
      w: 42,
      h: 46,
      speed: c.speed,
      lives: c.lives,
      fireIntervalMs: c.fireIntervalMs,
      bulletSpeed: c.bulletSpeed,
      shootMode: c.shootMode,
      bulletColor: c.bulletColor,
      enemyColor: c.enemyColor,
      shipStyle: c.shipStyle || "nova",
      hitFlashUntil: 0,
    };

    overlay.hidden = true;
    showScreen("game");
    requestAnimationFrame(loop);
  }

  function stopGame() {
    state.running = false;
    state.isPaused = false;
    state.gameOver = false;
    overlay.hidden = true;
  }

  function spawnEnemy() {
    const difficulty = state.difficulty;
    const p = game.player;
    if (!p) return;

    const type = Math.random() < 0.55 ? "line" : "zig";
    const sizeScale = Math.min(1.3, 0.9 + difficulty * 0.04 + Math.random() * 0.15);
    const w = 30 * sizeScale;
    const h = 30 * sizeScale;
    const x = Math.random() * (WORLD_W - w) + w / 2;
    const y = -h / 2 - 10;
    const baseVy = 130 + difficulty * 18 + Math.random() * 40;
    const enemy = {
      x,
      y,
      w,
      h,
      vy: baseVy,
      vx: (Math.random() - 0.5) * (40 + difficulty * 10),
      rot: (Math.random() - 0.5) * 0.4,
      hp: 1,
      type,
      spawnT: performance.now(),
      sinAcc: Math.random() * Math.PI * 2,
      sinSpeed: 1.1 + Math.random() * 0.6,
      color: p.enemyColor,
    };
    game.enemies.push(enemy);
  }

  function spawnPowerup() {
    const def = POWERUP_DEFS[Math.floor(Math.random() * POWERUP_DEFS.length)];
    const r = 14;
    const x = Math.random() * (WORLD_W - r * 4) + r * 2;
    const y = -r * 2;
    game.powerups.push({
      x,
      y,
      r,
      vy: 80 + Math.random() * 40,
      def,
      spawnT: performance.now(),
    });
  }

  function shoot() {
    const p = game.player;
    if (!p) return;

    const now = performance.now();
    const effectiveInterval = getEffectiveFireInterval();
    if (game.cooldownFireMs > now) return;

    const fireTs = now;
    game.cooldownFireMs = fireTs + effectiveInterval;

    const mkBullet = (x, y, vx, vy, color) => ({
      x,
      y,
      r: 4,
      vx,
      vy,
      color,
      rgb: parseHexColor(color),
    });

    const bullets = [];
    const effectiveMode = getEffectiveShootMode();
    if (effectiveMode === "spread") {
      // 散射：三连，左右带偏移
      const speed = p.bulletSpeed;
      // 子弹向上飞：vy 为负值
      bullets.push(mkBullet(p.x, p.y - 26, -speed * 0.25, -speed, p.bulletColor));
      bullets.push(mkBullet(p.x, p.y - 26, 0, -speed, p.bulletColor));
      bullets.push(mkBullet(p.x, p.y - 26, speed * 0.25, -speed, p.bulletColor));
    } else {
      // 单发：直线
      // 子弹向上飞：vy 为负值
      bullets.push(mkBullet(p.x, p.y - 26, 0, -p.bulletSpeed, p.bulletColor));
    }
    game.bullets.push(...bullets);
  }

  function aabbHit(a, b) {
    return (
      Math.abs(a.x - b.x) < (a.w / 2 + b.w / 2) &&
      Math.abs(a.y - b.y) < (a.h / 2 + b.h / 2)
    );
  }

  function clamp(n, min, max) {
    return Math.max(min, Math.min(max, n));
  }

  function parseHexColor(hex) {
    if (!hex || typeof hex !== "string") return { r: 255, g: 255, b: 255 };
    const h = hex.trim().toLowerCase();
    if (!h.startsWith("#")) return { r: 255, g: 255, b: 255 };
    const raw = h.slice(1);
    if (raw.length === 3) {
      const r = parseInt(raw[0] + raw[0], 16);
      const g = parseInt(raw[1] + raw[1], 16);
      const b = parseInt(raw[2] + raw[2], 16);
      return { r, g, b };
    }
    if (raw.length === 6) {
      const r = parseInt(raw.slice(0, 2), 16);
      const g = parseInt(raw.slice(2, 4), 16);
      const b = parseInt(raw.slice(4, 6), 16);
      return { r, g, b };
    }
    return { r: 255, g: 255, b: 255 };
  }

  function mixRgb(a, b, t) {
    const tt = clamp(t, 0, 1);
    return {
      r: a.r + (b.r - a.r) * tt,
      g: a.g + (b.g - a.g) * tt,
      b: a.b + (b.b - a.b) * tt,
    };
  }

  function rgbToCss(c, alpha = 1) {
    const r = Math.round(c.r);
    const g = Math.round(c.g);
    const b = Math.round(c.b);
    return alpha >= 1 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${alpha})`;
  }

  function explode(x, y, color) {
    const useColor = color || "#ffffff";
    for (let i = 0; i < 18; i++) {
      const ang = Math.random() * Math.PI * 2;
      const sp = Math.random() * 220 + 60;
      game.particles.push({
        x,
        y,
        vx: Math.cos(ang) * sp,
        vy: Math.sin(ang) * sp,
        life: 520 + Math.random() * 350,
        t0: performance.now(),
        color: useColor,
        rgb: parseHexColor(useColor),
        r: Math.random() * 2 + 1,
      });
    }
  }

  function applyDamageToPlayer() {
    const p = game.player;
    if (!p) return;
    const now = performance.now();
    if (now < game.invincibleUntil) return;

    const hasInvincible = game.activeEffects.some(
      (e) => e.type === "invincible" && now < e.expireAt
    );
    if (hasInvincible) return;

    p.lives -= 1;
    p.hitFlashUntil = now + 140;
    game.invincibleUntil = now + 850;
    hudLives.textContent = String(p.lives);

    explode(p.x, p.y - 10, "#fb7185");

    if (p.lives <= 0) {
      state.gameOver = true;
      state.running = false;
      showGameOver();
    }
  }

  function applyPowerup(pu) {
    const p = game.player;
    if (!p) return;
    const now = performance.now();
    const def = pu.def;

    if (def.type === "heal") {
      p.lives += 1;
      hudLives.textContent = String(p.lives);
    } else {
      const existing = game.activeEffects.findIndex((e) => e.type === def.type);
      if (existing !== -1) {
        game.activeEffects[existing].expireAt = now + def.durationMs;
      } else {
        game.activeEffects.push({
          type: def.type,
          expireAt: now + def.durationMs,
          label: def.label,
          color: def.color,
          durationMs: def.durationMs,
        });
      }
    }

    explode(pu.x, pu.y, def.color);
  }

  function getEffectiveSpeed() {
    const p = game.player;
    if (!p) return 0;
    const now = performance.now();
    const hasSpeed = game.activeEffects.some(
      (e) => e.type === "speed" && now < e.expireAt
    );
    return hasSpeed ? p.speed * 1.5 : p.speed;
  }

  function getEffectiveFireInterval() {
    const p = game.player;
    if (!p) return 9999;
    const now = performance.now();
    const hasRapid = game.activeEffects.some(
      (e) => e.type === "rapid" && now < e.expireAt
    );
    const difficultyFactor = Math.max(0.45, 1 - (state.difficulty - 1) * 0.06);
    const base = p.fireIntervalMs * difficultyFactor;
    return hasRapid ? base * 0.5 : base;
  }

  function getEffectiveShootMode() {
    const p = game.player;
    if (!p) return "single";
    const now = performance.now();
    const hasSpread = game.activeEffects.some(
      (e) => e.type === "spread" && now < e.expireAt
    );
    return hasSpread ? "spread" : p.shootMode;
  }

  function showOverlayPause() {
    state.isPaused = true;
    // 不显示中间提示框：只保留暂停状态
    overlay.hidden = true;
  }

  function showGameOver() {
    const score = state.score;
    overlayTitle.textContent = "游戏结束";
    overlayBody.textContent = `你的分数：${score}。`;

    // 游戏结束：显示中间提示框并提供三种选择
    btnOverlayResume.textContent = "重新开始";
    btnOverlayResume.disabled = false;

    btnOverlayRetry.textContent = "重新选择角色";
    btnOverlayRetry.disabled = false;

    btnOverlayBack.textContent = "退出游戏";
    btnOverlayBack.disabled = false;

    overlay.hidden = false;
  }

  function togglePause() {
    if (!state.running || state.gameOver) return;
    if (state.isPaused) {
      state.isPaused = false;
      overlay.hidden = true;
      // 避免暂停瞬间 dt 很大
      game.lastT = performance.now();
    } else {
      showOverlayPause();
      overlayBody.textContent = "按 P 继续，或点击“继续”。";
    }
  }

  function updateDifficulty() {
    // 用分数分段提升难度
    state.difficulty = 1 + Math.floor(state.score / 260);
    state.wave = 1 + Math.floor(state.score / 420);
    hudDifficulty.textContent = String(state.difficulty);

    // 难度越高，敌机生成越快
    game.enemySpawnIntervalMs = Math.max(290, 900 - state.difficulty * 75);
  }

  function update(dt) {
    const p = game.player;
    if (!p) return;

    // 难度曲线
    updateDifficulty();

    // 移动
    let dir = 0;
    if (keys.has("ArrowLeft") || keys.has("a") || keys.has("A")) dir -= 1;
    if (keys.has("ArrowRight") || keys.has("d") || keys.has("D")) dir += 1;
    const effectiveSpeed = getEffectiveSpeed();
    p.x += dir * effectiveSpeed * dt;
    p.x = Math.max(p.w / 2 + 6, Math.min(WORLD_W - p.w / 2 - 6, p.x));

    // 射击：自动发射
    shoot();

    // 子弹
    for (let i = game.bullets.length - 1; i >= 0; i--) {
      const b = game.bullets[i];
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      if (b.y < -30 || b.x < -40 || b.x > WORLD_W + 40) {
        game.bullets.splice(i, 1);
      }
    }

    // 敌机生成
    game.spawnAcc += dt * 1000;
    while (game.spawnAcc >= game.enemySpawnIntervalMs) {
      game.spawnAcc -= game.enemySpawnIntervalMs;
      spawnEnemy();
      // 小概率额外加一波，提升紧张感
      if (Math.random() < Math.min(0.22, 0.06 + state.difficulty * 0.02)) {
        spawnEnemy();
      }
    }

    // 道具生成
    game.powerupSpawnAcc += dt * 1000;
    const powerupInterval = Math.max(3500, 7000 - state.difficulty * 400);
    while (game.powerupSpawnAcc >= powerupInterval) {
      game.powerupSpawnAcc -= powerupInterval;
      spawnPowerup();
    }

    // 道具移动、碰撞
    for (let i = game.powerups.length - 1; i >= 0; i--) {
      const pu = game.powerups[i];
      pu.y += pu.vy * dt;

      if (pu.y > WORLD_H + 40) {
        game.powerups.splice(i, 1);
        continue;
      }

      const dx = p.x - pu.x;
      const dy = p.y - pu.y;
      const dist = Math.hypot(dx, dy);
      if (dist < p.w / 2 + pu.r) {
        applyPowerup(pu);
        game.powerups.splice(i, 1);
      }
    }

    // 清理过期效果
    const now = performance.now();
    game.activeEffects = game.activeEffects.filter((e) => now < e.expireAt);

    // 敌机移动、碰撞
    for (let i = game.enemies.length - 1; i >= 0; i--) {
      const e = game.enemies[i];
      e.y += e.vy * dt;

      if (e.type === "zig") {
        e.sinAcc += dt * e.sinSpeed * 2.2;
        e.x += Math.sin(e.sinAcc) * (140 + state.difficulty * 10) * dt + e.vx * dt * 0.2;
      } else {
        e.x += e.vx * dt;
      }

      e.x = Math.max(e.w / 2, Math.min(WORLD_W - e.w / 2, e.x));

      // 出界
      if (e.y > WORLD_H + 60) {
        game.enemies.splice(i, 1);
        continue;
      }

      // 子弹击中
      let hitIndex = -1;
      for (let j = game.bullets.length - 1; j >= 0; j--) {
        const b = game.bullets[j];
        const bb = { x: b.x, y: b.y, w: b.r * 2, h: b.r * 2 };
        const eb = { x: e.x, y: e.y, w: e.w, h: e.h };
        if (aabbHit(bb, eb)) {
          hitIndex = j;
          break;
        }
      }

      if (hitIndex !== -1) {
        const b = game.bullets[hitIndex];
        game.bullets.splice(hitIndex, 1);
        explode(e.x, e.y, p.bulletColor);
        state.score += 20 + state.difficulty * 2;
        hudScore.textContent = String(state.score);
        game.enemies.splice(i, 1);
        continue;
      }

      // 玩家被击中
      const playerBox = { x: p.x, y: p.y, w: p.w, h: p.h };
      const enemyBox = { x: e.x, y: e.y, w: e.w, h: e.h };
      if (aabbHit(playerBox, enemyBox)) {
        applyDamageToPlayer();
        game.enemies.splice(i, 1);
      }
    }

    // 粒子
    for (let i = game.particles.length - 1; i >= 0; i--) {
      const pt = game.particles[i];
      pt.x += pt.vx * dt;
      pt.y += pt.vy * dt;
      pt.vy += 520 * dt; // 简单重力
      const age = performance.now() - pt.t0;
      if (age > pt.life) {
        game.particles.splice(i, 1);
      }
    }
  }

  function drawShip(
    x,
    y,
    w,
    h,
    color,
    flash = 0,
    isFiring = false,
    showShield = false,
    shipStyle = "nova",
  ) {
    ctx.save();
    ctx.translate(x, y);

    const rgb = parseHexColor(color);
    const white = { r: 255, g: 255, b: 255 };
    const black = { r: 0, g: 0, b: 0 };

    // 被击中闪烁：提升描边与光晕
    const hitBoost = flash ? 0.35 + (Math.sin(performance.now() / 50) * 0.25 + 0.25) : 0;
    const alpha = 0.95 + hitBoost;
    ctx.globalAlpha = alpha;

    ctx.shadowColor = rgbToCss(rgb, 0.55 + hitBoost * 0.7);
    ctx.shadowBlur = 18 + hitBoost * 20;

    // 机身主体渐变
    const top = mixRgb(rgb, white, 0.72);
    const bottom = mixRgb(rgb, black, 0.45);
    const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
    grad.addColorStop(0, rgbToCss(top, 1));
    grad.addColorStop(0.55, rgbToCss(rgb, 0.95));
    grad.addColorStop(1, rgbToCss(bottom, 1));

    ctx.fillStyle = grad;
    ctx.strokeStyle = rgbToCss(mixRgb(rgb, white, 0.22), 0.75);
    ctx.lineWidth = Math.max(1.5, w * 0.03);

    // 机身外形：更像“战机”轮廓
    ctx.beginPath();
    if (shipStyle === "ace") {
      // 更“锐”的推进战机：尖头、更宽的俯冲轮廓
      ctx.moveTo(0, -h / 2);
      ctx.quadraticCurveTo(w * 0.48, -h * 0.42, w / 2, -h * 0.1);
      ctx.quadraticCurveTo(w / 2, h * 0.36, w * 0.3, h / 2);
      ctx.lineTo(0, h * 0.6);
      ctx.lineTo(-w * 0.3, h / 2);
      ctx.quadraticCurveTo(-w / 2, h * 0.36, -w / 2, -h * 0.1);
      ctx.quadraticCurveTo(-w * 0.48, -h * 0.42, 0, -h / 2);
    } else if (shipStyle === "guardian") {
      // 更“厚”的护盾战机：圆润些、机身更宽更稳
      ctx.moveTo(0, -h / 2);
      ctx.quadraticCurveTo(w * 0.25, -h * 0.4, w * 0.42, -h * 0.14);
      ctx.quadraticCurveTo(w * 0.46, h * 0.12, w * 0.24, h / 2);
      ctx.lineTo(0, h * 0.58);
      ctx.lineTo(-w * 0.24, h / 2);
      ctx.quadraticCurveTo(-w * 0.46, h * 0.12, -w * 0.42, -h * 0.14);
      ctx.quadraticCurveTo(-w * 0.25, -h * 0.4, 0, -h / 2);
    } else {
      // Nova：平衡型轮廓
      ctx.moveTo(0, -h / 2);
      ctx.quadraticCurveTo(w * 0.35, -h * 0.36, w / 2, -h * 0.05);
      ctx.quadraticCurveTo(w / 2, h * 0.34, w * 0.22, h / 2);
      ctx.lineTo(0, h * 0.56);
      ctx.lineTo(-w * 0.22, h / 2);
      ctx.quadraticCurveTo(-w / 2, h * 0.34, -w / 2, -h * 0.05);
      ctx.quadraticCurveTo(-w * 0.35, -h * 0.36, 0, -h / 2);
    }
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 顶部高光线
    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgbToCss(white, 0.18 + hitBoost * 0.25);
    ctx.lineWidth = Math.max(1, w * 0.02);
    ctx.beginPath();
    ctx.moveTo(0, -h * 0.42);
    ctx.quadraticCurveTo(w * 0.18, -h * 0.34, w * 0.26, -h * 0.08);
    ctx.stroke();

    // 机舱/核心
    ctx.fillStyle = "rgba(255,255,255,0.18)";
    ctx.beginPath();
    if (shipStyle === "ace") {
      // 更小更集中：视觉上更“快”
      ctx.ellipse(0, -h * 0.075, w * 0.12, h * 0.12, 0, 0, Math.PI * 2);
    } else if (shipStyle === "guardian") {
      // 更厚重：核心更大、更稳
      ctx.ellipse(0, -h * 0.03, w * 0.18, h * 0.16, 0, 0, Math.PI * 2);
    } else {
      // Nova
      ctx.ellipse(0, -h * 0.06, w * 0.16, h * 0.14, 0, 0, Math.PI * 2);
    }
    ctx.fill();

    // Guardian：护盾环
    if (showShield) {
      const t = performance.now() / 220;
      const pulse = 0.65 + Math.sin(t) * 0.15;
      ctx.save();
      ctx.globalAlpha = 0.7 + pulse * 0.2 + hitBoost * 0.2;
      ctx.shadowBlur = 20 + hitBoost * 18;
      ctx.strokeStyle = rgbToCss(mixRgb(rgb, white, 0.22), 0.55);
      ctx.lineWidth = Math.max(2, w * 0.04);
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = "rgba(255,255,255,0.35)";
      ctx.lineWidth = Math.max(1, w * 0.02);
      ctx.beginPath();
      ctx.arc(0, 0, h * 0.62, 0, Math.PI * 2 * 0.74);
      ctx.stroke();
      ctx.restore();
    }

    // 两侧“翼”装饰线
    ctx.save();
    let wingAlpha = 0.65;
    let wingX1 = w * 0.12;
    let wingX2 = w * 0.28;
    let wingY1 = h * 0.02;
    let wingY2 = h * 0.25;
    let wingLineW = Math.max(1, w * 0.02);

    if (shipStyle === "ace") {
      wingAlpha = 0.72;
      wingX2 = w * 0.33;
      wingY2 = h * 0.28;
      wingLineW = Math.max(1, w * 0.018);
    } else if (shipStyle === "guardian") {
      wingAlpha = 0.58;
      wingX1 = w * 0.1;
      wingX2 = w * 0.22;
      wingY2 = h * 0.22;
      wingLineW = Math.max(1, w * 0.024);
    }

    ctx.globalAlpha = wingAlpha + hitBoost * 0.25;
    ctx.strokeStyle = rgbToCss(white, 0.26);
    ctx.lineWidth = wingLineW;
    ctx.beginPath();
    ctx.moveTo(wingX1, wingY1);
    ctx.lineTo(wingX2, wingY2);
    ctx.moveTo(-wingX1, wingY1);
    ctx.lineTo(-wingX2, wingY2);
    ctx.stroke();
    ctx.restore();

    // 尾部推进火焰
    const firing = isFiring ? 1 : 0;
    const jig = Math.sin(performance.now() / 50) * (0.6 + firing * 1.2);
    const flameLen = h * (0.18 + firing * 0.16 + jig * 0.01);
    const flameW = w * (0.22 + firing * 0.12);

    const flameGrad = ctx.createLinearGradient(0, h * 0.28, 0, h * 0.65 + flameLen);
    let flameC1 = "rgba(255,212,87,0.85)";
    let flameC2 = "rgba(94,234,212,0.45)";
    if (shipStyle === "ace") {
      flameC1 = "rgba(253,224,71,0.92)";
      flameC2 = "rgba(251,113,133,0.52)";
    } else if (shipStyle === "guardian") {
      flameC1 = "rgba(52,211,153,0.90)";
      flameC2 = "rgba(16,185,129,0.50)";
    }
    flameGrad.addColorStop(0, "rgba(255,255,255,0.85)");
    flameGrad.addColorStop(0.25, flameC1);
    flameGrad.addColorStop(0.6, flameC2);
    flameGrad.addColorStop(1, "rgba(0,0,0,0)");

    ctx.fillStyle = flameGrad;
    ctx.shadowColor = rgbToCss(white, 0.5);
    const flameShadow = shipStyle === "ace" ? 26 + firing * 18 : shipStyle === "guardian" ? 20 + firing * 14 : 22 + firing * 16;
    ctx.shadowBlur = flameShadow;

    ctx.beginPath();
    ctx.moveTo(0, h * 0.52);
    ctx.lineTo(flameW * 0.55, h * 0.52 + flameLen * 0.55);
    ctx.lineTo(0, h * 0.52 + flameLen);
    ctx.lineTo(-flameW * 0.55, h * 0.52 + flameLen * 0.55);
    ctx.closePath();
    ctx.fill();

    // 内核火点
    ctx.shadowBlur = 0;
    ctx.fillStyle = "rgba(255,255,255,0.55)";
    ctx.beginPath();
    let flameCoreR = w * (0.07 + firing * 0.04);
    if (shipStyle === "ace") flameCoreR = w * (0.085 + firing * 0.05);
    if (shipStyle === "guardian") flameCoreR = w * (0.06 + firing * 0.03);
    ctx.arc(0, h * 0.58 + flameLen * 0.15, flameCoreR, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawEnemy(e) {
    ctx.save();
    ctx.translate(e.x, e.y);
    const rgb = parseHexColor(e.color);
    const white = { r: 255, g: 255, b: 255 };
    const grad = ctx.createLinearGradient(0, -e.h / 2, 0, e.h / 2);
    grad.addColorStop(0, rgbToCss(mixRgb(rgb, white, 0.72), 1));
    grad.addColorStop(0.55, rgbToCss(rgb, 0.95));
    grad.addColorStop(1, rgbToCss(mixRgb(rgb, { r: 0, g: 0, b: 0 }, 0.55), 1));

    ctx.fillStyle = grad;
    ctx.strokeStyle = rgbToCss(mixRgb(rgb, white, 0.25), 0.35);
    ctx.lineWidth = 1.2;
    ctx.shadowColor = rgbToCss(rgb, 0.35);
    ctx.shadowBlur = 14;

    // 旋转小幅度
    ctx.rotate(e.rot);

    // 敌机外形：六边形-ish
    const w = e.w;
    const h = e.h;
    const r = Math.min(w, h) * 0.38;
    ctx.beginPath();
    ctx.moveTo(-w / 2, 0);
    ctx.lineTo(-w / 4, -h / 2);
    ctx.lineTo(w / 4, -h / 2);
    ctx.lineTo(w / 2, 0);
    ctx.lineTo(w / 4, h / 2);
    ctx.lineTo(-w / 4, h / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 眼睛
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.arc(-w * 0.12, -h * 0.07, r * 0.22, 0, Math.PI * 2);
    ctx.arc(w * 0.12, -h * 0.07, r * 0.22, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  function drawPowerup(pu) {
    ctx.save();
    ctx.translate(pu.x, pu.y);

    const t = performance.now() / 400;
    const pulse = 0.85 + Math.sin(t) * 0.15;
    const rgb = parseHexColor(pu.def.color);
    const r = pu.r * pulse;

    ctx.shadowColor = rgbToCss(rgb, 0.7);
    ctx.shadowBlur = 18;

    const grad = ctx.createRadialGradient(0, 0, 0, 0, 0, r);
    grad.addColorStop(0, rgbToCss(mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.6), 0.95));
    grad.addColorStop(0.6, rgbToCss(rgb, 0.85));
    grad.addColorStop(1, rgbToCss(rgb, 0.3));
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.fill();

    ctx.shadowBlur = 0;
    ctx.strokeStyle = rgbToCss(mixRgb(rgb, { r: 255, g: 255, b: 255 }, 0.4), 0.6);
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(0, 0, r + 3, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = `${Math.round(r * 1.1)}px sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(pu.def.emoji, 0, 1);

    ctx.restore();
  }

  function render() {
    // 背景
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);
    ctx.fillStyle = "rgba(0,0,0,0.18)";
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // 星星
    for (const s of game.stars) {
      const t = performance.now() / 650;
      const glow = 0.45 + (Math.sin(t * s.twV + s.tw) * 0.5 + 0.5) * 0.55;
      ctx.fillStyle = `rgba(255,255,255,${glow.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x, s.y, s.r * (0.8 + glow * 0.28), 0, Math.PI * 2);
      ctx.fill();
    }

    const dt = state.isPaused ? 0 : 1 / 60;
    // 星星下落（暂停时也会静止）
    if (!state.isPaused) {
      for (const s of game.stars) {
        s.y += s.v * dt;
        if (s.y > WORLD_H + 8) {
          s.y = -8;
          s.x = Math.random() * WORLD_W;
        }
      }
    }

    // 敌机
    for (const e of game.enemies) drawEnemy(e);

    // 道具
    for (const pu of game.powerups) drawPowerup(pu);

    // 当前激活效果 HUD
    const nowMs = performance.now();
    for (const eff of game.activeEffects) {
      const remaining = Math.max(0, eff.expireAt - nowMs);
      const pct = remaining / eff.durationMs;
      const barW = 60;
      const barH = 6;
      const bx = 8;
      const idx = game.activeEffects.indexOf(eff);
      const by = WORLD_H - 18 - idx * 18;

      ctx.fillStyle = "rgba(0,0,0,0.45)";
      ctx.fillRect(bx, by, barW + 4, barH + 2);

      const effRgb = parseHexColor(eff.color);
      ctx.fillStyle = rgbToCss(effRgb, 0.85);
      ctx.fillRect(bx + 2, by + 1, barW * pct, barH);

      ctx.font = "10px sans-serif";
      ctx.fillStyle = rgbToCss(effRgb, 0.95);
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(eff.label, bx + barW + 10, by + barH + 1);
    }

    // 子弹
    for (const b of game.bullets) {
      const dirLen = Math.hypot(b.vx, b.vy) || 1;
      const ux = b.vx / dirLen;
      const uy = b.vy / dirLen;
      const trail = 12;

      // 尾焰（与速度方向相反）
      ctx.strokeStyle = `rgba(${b.rgb.r},${b.rgb.g},${b.rgb.b},0.45)`;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(b.x, b.y);
      ctx.lineTo(b.x - ux * trail, b.y - uy * trail);
      ctx.stroke();

      // 核心光点
      const grad = ctx.createRadialGradient(b.x, b.y, 0, b.x, b.y, b.r * 3);
      grad.addColorStop(0, rgbToCss(b.rgb, 0.95));
      grad.addColorStop(1, rgbToCss(b.rgb, 0));
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r * 1.35, 0, Math.PI * 2);
      ctx.fill();
    }

    // 玩家
    if (game.player) {
      const flash = performance.now() < game.player.hitFlashUntil;
      const isFiring = !state.isPaused;
      const shipStyle = game.player.shipStyle || "nova";
      const showShield = shipStyle === "guardian" || game.activeEffects.some(
        (e) => e.type === "invincible" && performance.now() < e.expireAt
      );
      drawShip(
        game.player.x,
        game.player.y,
        game.player.w,
        game.player.h,
        game.player.bulletColor,
        flash,
        isFiring,
        showShield,
        shipStyle,
      );
    }

    // 粒子
    for (const pt of game.particles) {
      const age = performance.now() - pt.t0;
      const a = clamp(1 - age / pt.life, 0, 1);
      ctx.fillStyle = rgbToCss(pt.rgb, 0.95 * a);
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, pt.r * (0.75 + a * 0.7), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function loop(t) {
    if (!state.running) return;

    const now = t || performance.now();
    if (!game.lastT) game.lastT = now;
    const dt = Math.min(0.033, (now - game.lastT) / 1000);

    if (!state.isPaused) {
      update(dt);
      game.lastT = now;
    }

    render();
    game.rafId = requestAnimationFrame(loop);
  }

  // -------------------- 页面交互 --------------------
  btnToSelect.addEventListener("click", () => {
    showScreen("select");
  });

  btnBackToStart.addEventListener("click", () => {
    if (state.running) stopGame();
    showScreen("start");
  });

  btnQuickStart.addEventListener("click", () => {
    setSelectedCharacter(CHARACTERS[0].id);
    initGame();
  });

  btnSelectConfirm.addEventListener("click", () => {
    if (!state.selectedCharacterId) return;
    initGame();
  });

  btnPause.addEventListener("click", () => togglePause());
  btnExitGame.addEventListener("click", () => {
    stopGame();
    showScreen("start");
  });

  btnOverlayResume.addEventListener("click", () => {
    if (state.gameOver) {
      if (!state.selectedCharacterId) {
        stopGame();
        showScreen("select");
        return;
      }
      stopGame();
      initGame();
      return;
    }
    togglePause();
  });

  btnOverlayRetry.addEventListener("click", () => {
    // 重新选择角色（无论是否在游戏结束态）
    stopGame();
    showScreen("select");
  });

  btnOverlayBack.addEventListener("click", () => {
    // 退出游戏（回到开始界面）
    stopGame();
    showScreen("start");
  });

  // 键盘：移动、发射、暂停
  window.addEventListener("keydown", (e) => {
    const k = e.key;
    if (["ArrowLeft", "ArrowRight", "a", "A", "d", "D", " "].includes(k)) e.preventDefault();

    // 空格在部分浏览器 key 可能是 " "
    if (k === " " || k === "Spacebar" || k === "Space") {
      keys.add(" ");
      e.preventDefault();
    } else {
      keys.add(k);
    }

    if (k === "p" || k === "P") {
      if (!inputCooldown.pauseToggleLock) {
        inputCooldown.pauseToggleLock = true;
        togglePause();
        setTimeout(() => (inputCooldown.pauseToggleLock = false), 180);
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    const k = e.key;
    if (k === " " || k === "Spacebar" || k === "Space") {
      keys.delete(" ");
    } else {
      keys.delete(k);
    }
  });

  // 初始化角色列表
  createCharacterCards();
  setSelectedCharacter(null);

  // 画布 DPR
  dprSetup();
  window.addEventListener("resize", () => {
    // 仅重新设置 DPR，逻辑坐标不变
    dprSetup();
    render();
  });

  // 默认展示开始界面
  showScreen("start");
})();

