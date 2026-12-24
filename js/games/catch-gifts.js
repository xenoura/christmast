import { el } from "../utils/dom.js";
import { CATCH_CONFIG } from "../data/catch-gifts.js";
import { getState, setState } from "../state.js";

// Mini-jogo 2D simples: apanha presentes (funciona para 2-5 jogadores por turnos)
export function renderCatchGifts() {
  const wrap = el("div", { class: "game-shell" });
  wrap.append(
    el("div", { class: "screen-header" },
      el("div", {},
        el("h2", {}, "Mini-jogo 2D — Apanha os Presentes 🎁"),
        el("p", {}, "Cada jogador faz uma ronda de 60s. Move o Pai Natal para apanhar presentes e evitar carvão.")
      ),
      el("span", { class: "badge" }, "Rápido e simples")
    )
  );

  const hud = el("div", { class: "hud" },
    el("div", { class: "meta-pill" }, "Jogador: ", el("strong", { id: "cgPlayer" }, "—")),
    el("div", { class: "meta-pill" }, "Tempo: ", el("strong", { id: "cgTime" }, `${CATCH_CONFIG.duration}s`)),
    el("div", { class: "meta-pill" }, "Pontos: ", el("strong", { id: "cgScore" }, "0")),
    el("div", { class: "meta-pill" }, "Vidas: ", el("strong", { id: "cgLives" }, String(CATCH_CONFIG.lives))),
    el("div", { class: "meta-pill" }, "Melhor: ", el("strong", { id: "cgBest" }, String(getState().catchBest || 0)))
  );

  const canvasWrap = el("div", { class: "canvas-wrap" });
  const canvas = el("canvas", { id: "catchCanvas", width: "900", height: "520" });
  canvasWrap.append(canvas);

  const controls = el("div", { class: "controls-row" },
    el("button", { class: "btn btn-primary", id: "cgStart" }, "Começar / Reiniciar ronda"),
    el("button", { class: "btn", id: "cgNext" }, "Próximo jogador"),
    el("span", { class: "muted small" }, "Controlos: ", el("span", { class: "kbd" }, "←"), " ", el("span", { class: "kbd" }, "→"), " ou ", el("span", { class: "kbd" }, "A"), " ", el("span", { class: "kbd" }, "D"))
  );

  const note = el("div", { class: "notice", id: "cgNote" }, "Dica: adiciona jogadores no menu Jogadores. Se não houver, joga como “Convidado”.");
  wrap.append(hud, canvasWrap, controls, note);

  queueMicrotask(() => initCatchGame(canvas, wrap));
  return wrap;
}

function initCatchGame(canvas, root) {
  const ctx = canvas.getContext("2d");
  const W = canvas.width;
  const H = canvas.height;
  const groundY = H - 55;

  const ui = {
    player: root.querySelector("#cgPlayer"),
    time: root.querySelector("#cgTime"),
    score: root.querySelector("#cgScore"),
    lives: root.querySelector("#cgLives"),
    best: root.querySelector("#cgBest"),
    note: root.querySelector("#cgNote"),
    start: root.querySelector("#cgStart"),
    next: root.querySelector("#cgNext"),
  };

  const keys = new Set();
  let raf = 0;
  let last = 0;
  let spawnAcc = 0;
  let elapsed = 0;
  let running = false;
  let ended = false;
  let playerIndex = 0;

  const game = {
    score: 0,
    lives: CATCH_CONFIG.lives,
    timeLeft: CATCH_CONFIG.duration,
    playerX: W / 2,
    playerW: 90,
    playerH: 50,
    items: [], // {x,y,vy,type,r}
  };

  function currentPlayerName() {
    const players = getState().players;
    if (!players.length) return "Convidado";
    return players[playerIndex % players.length].name;
  }

  function resetRound() {
    game.score = 0;
    game.lives = CATCH_CONFIG.lives;
    game.timeLeft = CATCH_CONFIG.duration;
    game.playerX = W / 2;
    game.items = [];
    elapsed = 0;
    spawnAcc = 0;
    ended = false;
    running = true;
    last = 0;
    ui.note.textContent = "Apanha 🎁 (+10). Evita 🪨 (-5 e perde vida).";
    syncHud();
  }

  function syncHud() {
    ui.player.textContent = currentPlayerName();
    ui.time.textContent = `${Math.max(0, Math.ceil(game.timeLeft))}s`;
    ui.score.textContent = String(game.score);
    ui.lives.textContent = String(game.lives);
    ui.best.textContent = String(getState().catchBest || 0);
  }

  function spawnItem() {
    const isCoal = Math.random() < 0.22;
    game.items.push({
      x: 40 + Math.random() * (W - 80),
      y: -20,
      r: 18,
      vy: CATCH_CONFIG.baseFallSpeed + Math.random() * 60 + (elapsed / 10) * CATCH_CONFIG.fallSpeedGrowth,
      type: isCoal ? "coal" : "gift",
    });
  }

  function update(dt) {
    if (!running) return;
    elapsed += dt;
    game.timeLeft -= dt;
    spawnAcc += dt * 1000;
    while (spawnAcc >= CATCH_CONFIG.spawnMs) {
      spawnAcc -= CATCH_CONFIG.spawnMs;
      spawnItem();
    }

    const dir = (keys.has("ArrowRight") || keys.has("KeyD") ? 1 : 0) - (keys.has("ArrowLeft") || keys.has("KeyA") ? 1 : 0);
    game.playerX += dir * CATCH_CONFIG.playerSpeed * dt;
    game.playerX = Math.max(game.playerW / 2, Math.min(W - game.playerW / 2, game.playerX));

    const px = game.playerX;
    const py = groundY - 10;
    for (const item of game.items) {
      item.y += item.vy * dt;
      // colisão simples AABB/círculo aproximada
      const dx = Math.abs(item.x - px);
      const dy = Math.abs(item.y - py);
      if (!item.hit && dx < game.playerW * 0.45 && dy < 40) {
        item.hit = true;
        if (item.type === "gift") {
          game.score += CATCH_CONFIG.pointsGift;
        } else {
          game.score += CATCH_CONFIG.pointsCoal;
          game.lives -= 1;
        }
      }
    }
    game.items = game.items.filter((it) => !it.hit && it.y < H + 40);

    if (game.lives <= 0 || game.timeLeft <= 0) {
      endRound();
    }
    syncHud();
  }

  function endRound() {
    running = false;
    ended = true;
    const best = Math.max(getState().catchBest || 0, game.score);
    setState({ catchBest: best });
    ui.best.textContent = String(best);
    ui.note.textContent = `Ronda terminada! ${currentPlayerName()} fez ${game.score} pontos. ${game.lives <= 0 ? "Ficaste sem vidas." : "O tempo acabou."}`;
    syncHud();
  }

  function draw() {
    ctx.clearRect(0, 0, W, H);

    // céu/estrelas
    ctx.fillStyle = "rgba(255,255,255,0.8)";
    for (let i = 0; i < 40; i++) {
      const x = (i * 97) % W;
      const y = (i * 53) % 220;
      ctx.fillRect(x, y, 2, 2);
    }

    // neve no chão
    ctx.fillStyle = "#eaf6ff";
    ctx.fillRect(0, groundY + 25, W, H - (groundY + 25));
    ctx.fillStyle = "#d7edf8";
    ctx.fillRect(0, groundY + 15, W, 14);

    // árvore simples
    drawTree(90, groundY + 18);
    drawTree(W - 110, groundY + 18);

    // itens
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "28px serif";
    for (const item of game.items) {
      ctx.fillText(item.type === "gift" ? "🎁" : "🪨", item.x, item.y);
    }

    // jogador (Pai Natal)
    ctx.font = "44px serif";
    ctx.fillText("🎅", game.playerX, groundY - 8);
    ctx.font = "16px sans-serif";
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillText(currentPlayerName(), game.playerX, groundY + 38);

    // mensagens
    if (!running) {
      ctx.fillStyle = "rgba(0,0,0,0.35)";
      ctx.fillRect(140, 150, W - 280, 160);
      ctx.strokeStyle = "rgba(255,255,255,0.25)";
      ctx.strokeRect(140, 150, W - 280, 160);
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.font = "bold 34px system-ui, sans-serif";
      ctx.fillText(ended ? "Ronda terminada!" : "Apanha os Presentes", W / 2, 205);
      ctx.font = "20px system-ui, sans-serif";
      ctx.fillStyle = "#e7f2ec";
      ctx.fillText(ended ? `Pontuação: ${game.score}` : "Carrega em 'Começar / Reiniciar ronda'", W / 2, 245);
      ctx.fillText("Usa ← → ou A D para mover", W / 2, 275);
    }
  }

  function drawTree(x, baseY) {
    ctx.fillStyle = "#6b4a2f";
    ctx.fillRect(x - 10, baseY - 30, 20, 30);
    ctx.fillStyle = "#1f8a52";
    triangle(x, baseY - 95, 46, 45);
    triangle(x, baseY - 70, 56, 50);
    triangle(x, baseY - 40, 68, 55);
    ctx.fillStyle = "#f2c14e";
    ctx.beginPath();
    ctx.arc(x, baseY - 102, 6, 0, Math.PI * 2);
    ctx.fill();
  }
  function triangle(cx, topY, halfW, h) {
    ctx.beginPath();
    ctx.moveTo(cx, topY);
    ctx.lineTo(cx - halfW, topY + h);
    ctx.lineTo(cx + halfW, topY + h);
    ctx.closePath();
    ctx.fill();
  }

  function loop(ts) {
    if (!last) last = ts;
    const dt = Math.min(0.033, (ts - last) / 1000);
    last = ts;
    update(dt);
    draw();
    raf = requestAnimationFrame(loop);
  }

  function onKeyDown(e) {
    if (["ArrowLeft", "ArrowRight", "KeyA", "KeyD"].includes(e.code)) {
      e.preventDefault();
      keys.add(e.code);
    }
  }
  function onKeyUp(e) { keys.delete(e.code); }

  ui.start.addEventListener("click", resetRound);
  ui.next.addEventListener("click", () => {
    const players = getState().players;
    if (players.length > 0) playerIndex = (playerIndex + 1) % players.length;
    ui.note.textContent = `Próximo jogador: ${currentPlayerName()}. Carrega em começar para jogar.`;
    running = false;
    ended = false;
    game.timeLeft = CATCH_CONFIG.duration;
    game.score = 0;
    game.lives = CATCH_CONFIG.lives;
    game.items = [];
    syncHud();
    draw();
  });

  window.addEventListener("keydown", onKeyDown);
  window.addEventListener("keyup", onKeyUp);

  // cleanup when screen rerenders
  const observer = new MutationObserver(() => {
    if (!document.body.contains(canvas)) {
      cancelAnimationFrame(raf);
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  syncHud();
  draw();
  cancelAnimationFrame(raf);
  raf = requestAnimationFrame(loop);
}
