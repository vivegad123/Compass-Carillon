(() => {
  "use strict";

  const canvas = document.getElementById("gameCanvas");
  const ctx = canvas.getContext("2d");
  const $ = (id) => document.getElementById(id);

  const W = 960;
  const H = 600;
  const BELL_INTERACT_RADIUS = 56;
  const GATE_RADIUS = 43;
  const STORM_RADIUS = 43;
  const DASH_COST = 18;
  const DASH_BATTERY_COST = 4;
  const DASH_DISTANCE = 78;

  const BELL_PALETTE = [
    { note: "C", freq: 523.25, color: "#ffcf70", icon: "♪" },
    { note: "D", freq: 587.33, color: "#8fe0d0", icon: "♫" },
    { note: "E", freq: 659.25, color: "#ff927e", icon: "♬" },
    { note: "G", freq: 783.99, color: "#b8c7ff", icon: "✦" },
    { note: "A", freq: 880.0,  color: "#a8e67a", icon: "✧" }
  ];

  const LEVELS = [
    {
      name: "First Navigation",
      hint: "Find the three bell stations and play their melody in order.",
      seq: [0, 2, 1],
      bells: [[240, 185], [510, 365], [745, 180]],
      gate: [850, 300],
      storm: 0
    },
    {
      name: "Musical Challenge",
      hint: "Follow the melody and unlock the northern passage.",
      seq: [2, 0, 1],
      bells: [[190, 400], [470, 160], [730, 390]],
      gate: [850, 150],
      storm: 1
    },
    {
      name: "Battery Challenge",
      hint: "Plan your route across all four bells and save dash energy.",
      seq: [1, 0, 2, 3],
      bells: [[180, 180], [380, 420], [650, 170], [780, 420]],
      gate: [875, 300],
      storm: 1
    },
    {
      name: "Declination Storm",
      hint: "Storms sweep across the chart. Time your crossing carefully.",
      seq: [2, 0, 3, 1],
      bells: [[170, 300], [400, 150], [650, 430], [790, 180]],
      gate: [875, 300],
      storm: 3
    },
    {
      name: "Final Carillon",
      hint: "Play the full five-bell melody and reach the final acoustic gate.",
      seq: [0, 3, 1, 4, 2],
      bells: [[160, 160], [360, 420], [550, 160], [730, 420], [810, 170]],
      gate: [890, 300],
      storm: 4
    }
  ];

  const ISLANDS = [
    { x: 90, y: 95, rx: 60, ry: 30 },
    { x: 880, y: 500, rx: 70, ry: 32 },
    { x: 490, y: 520, rx: 48, ry: 22 },
    { x: 770, y: 75, rx: 42, ry: 20 }
  ];

  const ui = {
    overlay: $("overlay"),
    overlayTitle: $("overlayTitle"),
    overlayText: $("overlayText"),
    mainBtn: $("mainBtn"),
    levelName: $("levelName"),
    levelNumber: $("levelNumber"),
    levelHint: $("levelHint"),
    levelProgress: $("levelProgress"),
    batteryOne: $("batteryOne"),
    batteryTwo: $("batteryTwo"),
    batteryOneText: $("batteryOneText"),
    batteryTwoText: $("batteryTwoText"),
    sequence: $("sequence"),
    needle: $("needle"),
    directionText: $("directionText"),
    objective: $("objective"),
    score: $("score"),
    soundBtn: $("soundBtn"),
    pauseBtn: $("pauseBtn"),
    strikeBtn: $("strikeBtn"),
    dashBtn: $("dashBtn"),
    melodyBtn: $("melodyBtn")
  };

  let level = 0;
  let score = 0;
  let levelStartScore = 0;
  let state = "menu"; // menu | playing | paused | levelup | over | won
  let sound = true;

  let player = { x: 85, y: 300, r: 17, angle: 0, wakeTimer: 0, dashFlash: 0 };
  let battery = 100;
  let dash = 100;
  let played = [];
  let storms = [];
  let particles = [];
  let ripples = [];

  let nearBell = -1;
  let gateOpen = false;
  let message = "";
  let messageTimer = 0;

  let lastFrame = 0;
  let levelElapsed = 0;
  let stormClock = 0;
  let waveClock = 0;

  let renderedSeqLevel = -1;
  let renderedSeqPlayed = -1;
  let lastCompassDeg = -1;

  const keys = {};
  const touch = { up: false, down: false, left: false, right: false };
  let audioCtx = null;
  let melodyTimers = [];

  function currentLevel() {
    return LEVELS[level];
  }

  function distance(a, b) {
    return Math.hypot(a.x - b[0], a.y - b[1]);
  }

  function clearMelodyTimers() {
    melodyTimers.forEach((id) => clearTimeout(id));
    melodyTimers = [];
  }

  function tone(freq = 440, duration = 0.18, gainPeak = 0.12) {
    if (!sound) return;
    try {
      const AudioContextCtor = window.AudioContext || window.webkitAudioContext;
      if (!AudioContextCtor) return;
      audioCtx = audioCtx || new AudioContextCtor();
      if (audioCtx.state === "suspended") {
        audioCtx.resume().catch(() => {});
      }
      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(freq, now);
      gain.gain.setValueAtTime(gainPeak, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + duration);
      osc.connect(gain);
      gain.connect(audioCtx.destination);
      osc.start(now);
      osc.stop(now + duration);
    } catch {
      // Ignore audio errors on restricted environments
    }
  }

  function playMelodyPreview() {
    clearMelodyTimers();
    if (!sound) return;
    const seq = currentLevel().seq;
    seq.forEach((bellIdx, step) => {
      const id = setTimeout(() => {
        if (state === "paused") return;
        const spec = BELL_PALETTE[bellIdx];
        tone(spec.freq, 0.24, 0.09);
        const pos = currentLevel().bells[bellIdx];
        ripples.push({ x: pos[0], y: pos[1], r: 16, maxR: 48, life: 0.55, maxLife: 0.55, color: spec.color });
      }, step * 300);
      melodyTimers.push(id);
    });
  }

  function setMessage(text, duration = 2.1) {
    message = text;
    messageTimer = duration;
  }

  function updateStormPositions(t) {
    storms.forEach((storm, i) => {
      storm.x = 300 + i * 145 + Math.sin(t * 0.55 * storm.speed + storm.phase) * 120;
      storm.y = 300 + Math.cos(t * 0.7 * storm.speed + storm.phase) * 190;
    });
  }

  function resetLevel(restoreScore = false) {
    clearMelodyTimers();
    if (restoreScore) {
      score = levelStartScore;
    } else {
      levelStartScore = score;
    }

    const lvl = currentLevel();
    player = { x: 85, y: 300, r: 17, angle: 0, wakeTimer: 0, dashFlash: 0 };
    battery = 100;
    dash = 100;
    played = [];
    gateOpen = false;
    nearBell = -1;
    levelElapsed = 0;
    stormClock = 0;
    particles = [];
    ripples = [];
    message = "";
    messageTimer = 0;

    storms = Array.from({ length: lvl.storm }, (_, i) => ({
      x: 0,
      y: 0,
      phase: i * 2,
      speed: 0.7 + i * 0.12
    }));
    updateStormPositions(stormClock);

    renderedSeqLevel = -1;
    renderedSeqPlayed = -1;
    updateUI();
    updateCompass();
  }

  function showOverlay(title, text, buttonText) {
    ui.overlayTitle.textContent = title;
    ui.overlayText.textContent = text;
    ui.mainBtn.textContent = buttonText;
    ui.overlay.classList.remove("hidden");
  }

  function start(restoreScore = false) {
    state = "playing";
    ui.overlay.classList.add("hidden");
    resetLevel(restoreScore);
    lastFrame = performance.now();
    playMelodyPreview();
  }

  function pause() {
    if (state === "playing") {
      state = "paused";
      clearMelodyTimers();
      showOverlay(
        "Voyage paused",
        "Take a breath, navigator. Your progress in this level is safe.",
        "Resume voyage"
      );
    } else if (state === "paused") {
      state = "playing";
      ui.overlay.classList.add("hidden");
      lastFrame = performance.now();
    }
  }

  function renderSequenceBadges() {
    const seq = currentLevel().seq;
    if (renderedSeqLevel !== level) {
      ui.sequence.innerHTML = seq
        .map((bellIdx, i) => {
          const spec = BELL_PALETTE[bellIdx];
          return `<span data-step="${i}" title="Bell ${bellIdx + 1} (${spec.note})">${bellIdx + 1}</span>`;
        })
        .join("");
      renderedSeqLevel = level;
      renderedSeqPlayed = -1;
    }

    if (renderedSeqPlayed !== played.length) {
      const chips = ui.sequence.children;
      for (let i = 0; i < seq.length; i++) {
        const chip = chips[i];
        const bellIdx = seq[i];
        const spec = BELL_PALETTE[bellIdx];
        chip.classList.toggle("done", i < played.length);
        chip.classList.toggle("next", i === played.length);
        chip.textContent = i < played.length ? `${spec.icon}${bellIdx + 1}` : String(bellIdx + 1);
      }
      renderedSeqPlayed = played.length;
    }
  }

  function updateUI() {
    const lvl = currentLevel();
    ui.levelName.textContent = `Level ${level + 1}`;
    ui.levelNumber.textContent = `${level + 1} / ${LEVELS.length}`;
    ui.levelHint.textContent = lvl.hint;
    ui.batteryOne.style.width = `${battery}%`;
    ui.batteryTwo.style.width = `${dash}%`;
    ui.batteryOneText.textContent = `${Math.ceil(battery)}%`;
    ui.batteryTwoText.textContent = `${Math.ceil(dash)}%`;
    renderSequenceBadges();
    ui.levelProgress.style.width = `${(played.length / lvl.seq.length) * 100}%`;
    ui.score.textContent = `SCORE ${String(score).padStart(4, "0")}`;

    if (gateOpen) {
      ui.objective.textContent = "OBJECTIVE: Sail through the open gate";
    } else {
      const nextBell = lvl.seq[played.length];
      ui.objective.textContent = `OBJECTIVE: Ring Bell ${nextBell + 1} (${BELL_PALETTE[nextBell].note})`;
    }
  }

  function updateCompass() {
    const deg = Math.round((player.angle * 180 / Math.PI + 90 + 360) % 360) % 360;
    if (deg === lastCompassDeg) return;
    lastCompassDeg = deg;
    ui.needle.style.transform = `translate(-50%, -50%) rotate(${deg}deg)`;
    const cardinal = ["NORTH", "EAST", "SOUTH", "WEST"][Math.round(deg / 90) % 4];
    ui.directionText.textContent = `${cardinal} • ${String(deg).padStart(3, "0")}°`;
  }

  function getMoveVector() {
    const right = keys.arrowright || keys.d || touch.right ? 1 : 0;
    const left = keys.arrowleft || keys.a || touch.left ? 1 : 0;
    const down = keys.arrowdown || keys.s || touch.down ? 1 : 0;
    const up = keys.arrowup || keys.w || touch.up ? 1 : 0;
    return { dx: right - left, dy: down - up };
  }

  function clampPlayer() {
    player.x = Math.max(25, Math.min(W - 25, player.x));
    player.y = Math.max(35, Math.min(H - 35, player.y));
  }

  function spawnParticles(x, y, count, color, speed = 150) {
    for (let i = 0; i < count; i++) {
      particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * speed,
        vy: (Math.random() - 0.5) * speed,
        life: 0.7 + Math.random() * 0.4,
        maxLife: 1.1,
        c: color,
        size: 3 + Math.random() * 2
      });
    }
  }

  function strike() {
    if (state !== "playing") return;
    const lvl = currentLevel();
    const idx = lvl.bells.findIndex((b, i) => distance(player, b) < BELL_INTERACT_RADIUS && !played.includes(i));
    if (idx < 0) {
      setMessage("Move closer to an unplayed bell.");
      return;
    }

    const expected = lvl.seq[played.length];
    if (idx === expected) {
      const spec = BELL_PALETTE[expected];
      const bellPos = lvl.bells[idx];
      played.push(idx);
      score += 100;
      tone(spec.freq, 0.3, 0.14);
      spawnParticles(bellPos[0], bellPos[1], 18, spec.color, 160);
      ripples.push({ x: bellPos[0], y: bellPos[1], r: 18, maxR: 72, life: 0.65, maxLife: 0.65, color: spec.color });
      setMessage(`Perfect note! Bell ${idx + 1} (${spec.note}) rings true.`);

      if (played.length === lvl.seq.length) {
        gateOpen = true;
        score += 250;
        tone(880, 0.55, 0.14);
        ripples.push({ x: lvl.gate[0], y: lvl.gate[1], r: 24, maxR: 92, life: 0.9, maxLife: 0.9, color: "#ffd166" });
        setMessage("Harmonic chord complete! The gate is open.");
      }
      updateUI();
    } else {
      battery = Math.max(0, battery - 10);
      tone(180, 0.28, 0.12);
      setMessage(`Wrong bell! Next in melody: Bell ${expected + 1}.`);
      updateUI();
    }
  }

  function dashMove() {
    if (state !== "playing" || dash < DASH_COST) {
      if (state === "playing") setMessage("Dash reserve too low!", 1.2);
      return;
    }

    let { dx, dy } = getMoveVector();
    if (!dx && !dy) {
      dx = Math.cos(player.angle);
      dy = Math.sin(player.angle);
    } else {
      const len = Math.hypot(dx, dy);
      dx /= len;
      dy /= len;
      player.angle = Math.atan2(dy, dx);
    }

    const startX = player.x;
    const startY = player.y;
    player.x += dx * DASH_DISTANCE;
    player.y += dy * DASH_DISTANCE;
    clampPlayer();

    for (let s = 0; s < 5; s++) {
      const t = s / 5;
      spawnParticles(
        startX + (player.x - startX) * t,
        startY + (player.y - startY) * t,
        2,
        "#fff2b2",
        50
      );
    }

    player.dashFlash = 0.25;
    dash = Math.max(0, dash - DASH_COST);
    battery = Math.max(0, battery - DASH_BATTERY_COST);
    tone(260, 0.09, 0.1);
    updateUI();
    updateCompass();
  }

  function update(dt) {
    waveClock += dt;
    if (state !== "playing") return;

    levelElapsed += dt;
    stormClock += dt;

    const { dx: rawDx, dy: rawDy } = getMoveVector();
    if (rawDx || rawDy) {
      const len = Math.hypot(rawDx, rawDy);
      const dx = rawDx / len;
      const dy = rawDy / len;
      player.x += dx * 185 * dt;
      player.y += dy * 185 * dt;
      player.angle = Math.atan2(dy, dx);
      battery = Math.max(0, battery - dt * 1.2);

      player.wakeTimer += dt;
      if (player.wakeTimer >= 0.07) {
        player.wakeTimer = 0;
        particles.push({
          x: player.x - dx * 16,
          y: player.y - dy * 16,
          vx: -dx * 24 + (Math.random() - 0.5) * 18,
          vy: -dy * 24 + (Math.random() - 0.5) * 18,
          life: 0.45,
          maxLife: 0.45,
          c: "rgba(225, 255, 245, 0.75)",
          size: 3
        });
      }
    } else {
      battery = Math.min(100, battery + dt * 1.8);
      dash = Math.min(100, dash + dt * 1.6);
    }

    clampPlayer();
    updateCompass();

    updateStormPositions(stormClock);
    for (const storm of storms) {
      if (Math.hypot(player.x - storm.x, player.y - storm.y) < STORM_RADIUS) {
        battery = Math.max(0, battery - dt * 13);
        dash = Math.max(0, dash - dt * 6);
        if (Math.random() < 0.03) {
          setMessage("Storm contact! Find a safer route.");
        }
      }
    }

    const lvl = currentLevel();
    nearBell = lvl.bells.findIndex((b, i) => distance(player, b) < BELL_INTERACT_RADIUS && !played.includes(i));

    if (gateOpen && distance(player, lvl.gate) < GATE_RADIUS) {
      score += Math.max(0, Math.floor(300 - levelElapsed));
      clearMelodyTimers();
      tone(990, 0.5, 0.14);
      if (level === LEVELS.length - 1) {
        state = "won";
        showOverlay(
          "Voyage complete!",
          `You mastered all five charts and restored the Compass Carillon. Final score: ${score}`,
          "Play again"
        );
      } else {
        level += 1;
        state = "levelup";
        showOverlay(
          "Gate unlocked!",
          `Excellent navigation. Prepare for ${currentLevel().name}.`,
          "Next level"
        );
      }
      updateUI();
      return;
    }

    if (battery <= 0) {
      clearMelodyTimers();
      state = "over";
      showOverlay(
        "Power depleted",
        "Your navigation battery ran out. Restart this level and manage your energy carefully.",
        "Try again"
      );
    }

    particles.forEach((p) => {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.life -= dt;
    });
    particles = particles.filter((p) => p.life > 0);

    ripples.forEach((rp) => {
      rp.life -= dt;
      const progress = 1 - Math.max(0, rp.life / rp.maxLife);
      rp.r = 16 + (rp.maxR - 16) * progress;
    });
    ripples = ripples.filter((rp) => rp.life > 0);

    if (player.dashFlash > 0) player.dashFlash = Math.max(0, player.dashFlash - dt);
    if (messageTimer > 0) messageTimer -= dt;
    updateUI();
  }

  function drawIsland(x, y, rx, ry) {
    ctx.fillStyle = "#287a68";
    ctx.beginPath();
    ctx.ellipse(x, y + 7, rx + 5, ry + 5, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#f4d49a";
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#73bd81";
    ctx.beginPath();
    ctx.ellipse(x - 5, y - 5, rx * 0.75, ry * 0.68, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = "#438b69";
    for (let i = 0; i < 4; i++) {
      ctx.beginPath();
      ctx.arc(x - rx * 0.4 + i * rx * 0.25, y - ry * 0.25, 5, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawRoundedRect(x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) {
      ctx.roundRect(x, y, w, h, r);
    } else {
      ctx.rect(x, y, w, h);
    }
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    const bg = ctx.createLinearGradient(0, 0, W, H);
    bg.addColorStop(0, "#5fc2bd");
    bg.addColorStop(0.5, "#328c9e");
    bg.addColorStop(1, "#1d617e");
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    // Animated water waves
    for (let y = 35; y < H; y += 42) {
      ctx.beginPath();
      for (let x = 0; x <= W; x += 12) {
        const yy = y + Math.sin(x * 0.018 + y * 0.02 + waveClock * 0.7) * 5;
        if (x === 0) ctx.moveTo(x, yy);
        else ctx.lineTo(x, yy);
      }
      ctx.strokeStyle = "rgba(218, 255, 239, 0.15)";
      ctx.lineWidth = 2;
      ctx.stroke();
    }

    // Nautical chart path
    ctx.strokeStyle = "#bce8d9";
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 9]);
    ctx.beginPath();
    ctx.moveTo(35, 300);
    ctx.bezierCurveTo(250, 220, 300, 480, 510, 300);
    ctx.bezierCurveTo(690, 150, 770, 460, 920, 300);
    ctx.stroke();
    ctx.setLineDash([]);

    ISLANDS.forEach((isl) => drawIsland(isl.x, isl.y, isl.rx, isl.ry));

    const lvl = currentLevel();
    const expectedBell = lvl.seq[played.length];

    // Bells
    lvl.bells.forEach((b, i) => {
      const done = played.includes(i);
      const isNext = !done && i === expectedBell;
      const spec = BELL_PALETTE[i];

      if (isNext && state === "playing") {
        const pulse = 24 + Math.sin(waveClock * 4.5) * 4;
        ctx.strokeStyle = "rgba(255, 240, 168, 0.55)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.arc(b[0], b[1], pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      ctx.save();
      ctx.translate(b[0], b[1]);
      ctx.shadowColor = done ? "#ffe08a" : spec.color;
      ctx.shadowBlur = done ? 22 : isNext ? 18 : 10;
      ctx.fillStyle = done ? "#ffd166" : spec.color;
      ctx.beginPath();
      ctx.arc(0, 0, done ? 19 : 16, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#4d3519";
      ctx.font = "bold 18px sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(spec.icon, 0, 1);
      ctx.restore();

      ctx.fillStyle = "#fff";
      ctx.font = "bold 11px Nunito, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(`BELL ${i + 1} • ${spec.note}`, b[0], b[1] + 31);
    });

    // Expanding acoustic ripples
    ripples.forEach((rp) => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, rp.life / rp.maxLife);
      ctx.strokeStyle = rp.color;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(rp.x, rp.y, rp.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    });

    // Gate
    const gate = lvl.gate;
    ctx.save();
    ctx.translate(gate[0], gate[1]);
    if (gateOpen) {
      ctx.shadowColor = "#ffe694";
      ctx.shadowBlur = 18;
    }
    ctx.fillStyle = gateOpen ? "#ffd166" : "#34536a";
    ctx.strokeStyle = gateOpen ? "#fff0a8" : "#b2d9d5";
    ctx.lineWidth = 5;
    drawRoundedRect(-23, -39, 46, 78, 20);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = gateOpen ? "#fff" : "#9fc5c8";
    ctx.font = "26px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(gateOpen ? "✧" : "🔒", 0, 1);
    ctx.restore();

    // Storms
    storms.forEach((storm) => {
      ctx.save();
      ctx.translate(storm.x, storm.y);

      ctx.strokeStyle = "rgba(213, 202, 255, 0.25)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, STORM_RADIUS, 0, Math.PI * 2);
      ctx.stroke();

      ctx.fillStyle = "#5c577eaa";
      ctx.beginPath();
      ctx.arc(0, 0, 34, 0, Math.PI * 2);
      ctx.arc(-22, 7, 22, 0, Math.PI * 2);
      ctx.arc(23, 8, 24, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = "#d5caff";
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(5, -10);
      ctx.lineTo(-5, 7);
      ctx.lineTo(8, 7);
      ctx.lineTo(-7, 24);
      ctx.stroke();
      ctx.restore();
    });

    // Player vessel
    ctx.save();
    ctx.translate(player.x, player.y);
    ctx.rotate(player.angle + Math.PI / 2);
    ctx.shadowColor = player.dashFlash > 0 ? "#ffe29a" : "#09283a";
    ctx.shadowBlur = player.dashFlash > 0 ? 20 : 12;
    ctx.fillStyle = player.dashFlash > 0 ? "#ffd166" : "#ff8d73";
    ctx.beginPath();
    ctx.moveTo(0, -23);
    ctx.lineTo(17, 17);
    ctx.lineTo(0, 10);
    ctx.lineTo(-17, 17);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#fff5d7";
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = "#ffe29a";
    ctx.beginPath();
    ctx.arc(0, 0, 6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Particles
    particles.forEach((p) => {
      ctx.globalAlpha = Math.max(0, p.life / (p.maxLife || 1));
      ctx.fillStyle = p.c;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size || 4, 0, Math.PI * 2);
      ctx.fill();
    });
    ctx.globalAlpha = 1;

    // Floating toast message
    if (messageTimer > 0) {
      ctx.fillStyle = "#082b43dd";
      drawRoundedRect(240, 18, 480, 42, 13);
      ctx.fill();
      ctx.fillStyle = "#fff";
      ctx.font = "bold 15px Nunito, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(message, 480, 44);
    }

    // Nearby bell prompt
    if (nearBell >= 0 && state === "playing") {
      ctx.fillStyle = "#fff";
      ctx.font = "bold 13px Nunito, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("PRESS SPACE / STRIKE", player.x, player.y - 35);
    }
  }

  function loop(now) {
    const dt = Math.min(0.035, (now - lastFrame) / 1000 || 0);
    lastFrame = now;
    update(dt);
    draw();
    requestAnimationFrame(loop);
  }

  function bindControls() {
    window.addEventListener("keydown", (e) => {
      const key = e.key.toLowerCase();
      if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) {
        e.preventDefault();
      }
      keys[key] = true;
      if (key === " " && !e.repeat) strike();
      if (key === "shift" && !e.repeat) dashMove();
      if (key === "p" && !e.repeat) pause();
      if (key === "m" && !e.repeat) playMelodyPreview();
      if (key === "r" && !e.repeat && state === "playing") {
        start(true);
        setMessage("Level restarted.", 1.4);
      }
    });

    window.addEventListener("keyup", (e) => {
      keys[e.key.toLowerCase()] = false;
    });

    window.addEventListener("blur", () => {
      Object.keys(keys).forEach((k) => {
        keys[k] = false;
      });
      Object.keys(touch).forEach((k) => {
        touch[k] = false;
      });
    });

    document.querySelectorAll("[data-move]").forEach((btn) => {
      const dir = btn.dataset.move;
      btn.addEventListener("pointerdown", (e) => {
        e.preventDefault();
        touch[dir] = true;
      });
      ["pointerup", "pointerleave", "pointercancel"].forEach((ev) => {
        btn.addEventListener(ev, () => {
          touch[dir] = false;
        });
      });
    });

    ui.strikeBtn.addEventListener("click", strike);
    ui.dashBtn.addEventListener("click", dashMove);
    ui.pauseBtn.addEventListener("click", pause);
    if (ui.melodyBtn) {
      ui.melodyBtn.addEventListener("click", playMelodyPreview);
    }

    ui.soundBtn.addEventListener("click", () => {
      sound = !sound;
      ui.soundBtn.textContent = sound ? "♫ Sound: On" : "♫ Sound: Off";
      if (!sound) clearMelodyTimers();
      else tone();
    });

    ui.mainBtn.addEventListener("click", () => {
      if (state === "menu" || state === "over" || state === "won") {
        if (state === "won") {
          level = 0;
          score = 0;
          levelStartScore = 0;
        }
        start(state === "over");
      } else if (state === "paused") {
        state = "playing";
        ui.overlay.classList.add("hidden");
        lastFrame = performance.now();
      } else if (state === "levelup") {
        start(false);
      }
    });
  }

  bindControls();
  ui.overlayTitle.textContent = "The sea is calling.";
  resetLevel(false);
  lastFrame = performance.now();
  requestAnimationFrame(loop);
})();
