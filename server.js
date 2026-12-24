import http from "node:http";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import express from "express";
import { WebSocketServer, WebSocket } from "ws";
import QRCode from "qrcode";

import { GAMES } from "./js/data/games.js";
import { QUIZ_QUESTIONS } from "./js/data/quiz.js";
import { MUSIC_SUGGESTIONS } from "./js/data/music.js";
import { TRUE_FALSE_QUESTIONS } from "./js/data/true-false.js";
import * as spotify from "./spotify.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const VERBOSE = process.env.NGN_LOGS !== "0";

//LOG_BUFFER: últimas linhas para consulta no navegador (/api/logs) e em logs/server.log
const LOGS = [];
const LOG_DIR = path.join(__dirname, "logs");
const LOG_FILE = path.join(LOG_DIR, "server.log");
fs.mkdirSync(LOG_DIR, { recursive: true });
function log(level, msg) {
  const line = `[${new Date().toTimeString().slice(0, 8)}] [${level}] ${msg}`;
  if (VERBOSE) console.log(line);
  LOGS.push(line);
  if (LOGS.length > 200) LOGS.shift();
  try { fs.appendFileSync(LOG_FILE, line + "\n"); } catch {}
}

const ROUNDS = {
  quiz: QUIZ_QUESTIONS.length,
  movies: 10,
  memory: 1,
  music: MUSIC_SUGGESTIONS.length,
  truefalse: TRUE_FALSE_QUESTIONS.length,
  creativity: 7,
  observation: 5,
  final: 5,
};

function lanIp() {
  const nets = os.networkInterfaces();
  const candidates = [];
  for (const entries of Object.values(nets)) {
    for (const e of entries || []) {
      if (e.family === "IPv4" && !e.internal) candidates.push(e.address);
    }
  }
  return (
    candidates.find((ip) => ip.startsWith("192.168.")) ||
    candidates.find((ip) => ip.startsWith("10.")) ||
    candidates.find((ip) => ip.startsWith("172.")) ||
    candidates[0] ||
    "localhost"
  );
}

function code() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 4 }, () => chars[crypto.randomInt(chars.length)]).join("");
}

const app = express();
app.use((req, _res, next) => {
  if (req.path !== "/api/logs") log("HTTP", `${req.method} ${req.originalUrl} de ${req.socket.remoteAddress}`);
  next();
});
app.get("/api/logs", (_req, res) => {
  res.type("text/plain").send(LOGS.join("\n"));
});
app.get("/api/info", (_req, res) => {
  res.json({ lanUrl: baseUrl, hostUrl: hostJoinUrl, joinUrl: playerJoinUrl, roomCode: room.code, ip, port: PORT });
});
app.get("/api/spotify/status", (_req, res) => res.json(spotify.spotifyStatus()));
app.get("/api/spotify/auth", (_req, res) => {
  const url = spotify.authUrl();
  if (!url) return res.status(503).json({ error: "Spotify não configurado (faltam SPOTIFY_CLIENT_ID / SPOTIFY_CLIENT_SECRET)." });
  res.redirect(url);
});
app.get("/api/spotify/callback", async (req, res) => {
  try {
    if (!spotify.verifyState(req.query.state)) return res.status(400).send("Estado OAuth inválido.");
    await spotify.exchangeCode(req.query.code);
    res.redirect("/game/music");
  } catch (e) {
    log("ERRO", `Spotify callback: ${e.message}`);
    res.status(500).send(`Falha ao autenticar Spotify: ${e.message}`);
  }
});
app.get("/api/spotify/refresh", async (_req, res) => {
  const token = await spotify.getValidToken();
  if (!token) return res.status(401).json({ ok: false, error: "Sem sessão Spotify. Volta a entrar em /api/spotify/auth." });
  res.json({ ok: true });
});
app.get("/api/spotify/token", async (_req, res) => {
  const token = await spotify.getValidToken();
  if (!token) return res.status(401).json({ error: "Sem sessão Spotify" });
  res.json({ token });
});
app.get("/api/spotify/search", async (req, res) => {
  try {
    res.json({ tracks: await spotify.searchTracks(String(req.query.q || "")) });
  } catch (e) {
    res.status(502).json({ error: e.message });
  }
});
app.get("/logs", (_req, res) => {
  res.type("html").send(`<!doctype html><html lang="pt-PT"><head><meta charset="utf-8"><title>Logs — Natal Game Night</title><style>body{background:#0b1a14;color:#f4f7f5;font:14px/1.5 ui-monospace,monospace;padding:16px}pre{white-space:pre-wrap}h1{font-size:18px}</style></head><body><h1>🎄 Logs em tempo real</h1><pre id="l">A carregar…</pre><script>async function f(){try{const r=await fetch('/api/logs');document.getElementById('l').textContent=await r.text()}catch(e){document.getElementById('l').textContent='Erro: '+e}setTimeout(f,1000)}f();</script></body></html>`);
});
app.get(["/", "/join/:code", "/play/:code", "/lobby/:code", "/game/:id"], (_req, res) => {
  res.sendFile(path.join(__dirname, "index.html"));
});
app.use("/css", express.static(path.join(__dirname, "css")));
app.use("/js", express.static(path.join(__dirname, "js")));
app.use("/assets", express.static(path.join(__dirname, "assets")));
app.use((req, res) => {
  log("404", `${req.method} ${req.originalUrl} de ${req.socket.remoteAddress}`);
  res.status(404).send("Não encontrado");
});

const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: "/ws" });

const ip = lanIp();
process.env.NGN_IP = ip;
const baseUrl = `http://${ip}:${PORT}`;
const ROOM_FILE = path.join(LOG_DIR, "room.json");
function loadRoomCode() {
  if (process.env.ROOM_CODE) return String(process.env.ROOM_CODE).toUpperCase().slice(0, 8);
  try {
    const saved = JSON.parse(fs.readFileSync(ROOM_FILE, "utf8"));
    if (saved?.code) return saved.code;
  } catch {}
  const generated = code();
  try { fs.writeFileSync(ROOM_FILE, JSON.stringify({ code: generated })); } catch {}
  return generated;
}

const room = {
  code: loadRoomCode(),
  hostScreens: new Set(),
  players: new Map(),
  gameId: null,
  questionIndex: 0,
  revealed: false,
  answers: {}, // key `${gameId}:${index}` -> { [playerId]: { ...answer, points?, award? } }
  revealedKeys: new Set(), // perguntas já reveladas; só estas contam para a pontuação
  drawing: {
    active: false,
    round: 0,
    startedAt: 0,
    endsAt: 0,
    duration: 30,
    shown: false,
    drawings: {}, // `${round}` -> { [playerId]: dataUrl }
    awards: {}, // `${round}` -> { [playerId]: points }
  },
};

const questionKey = () => `${room.gameId}:${room.questionIndex}`;
const hostJoinUrl = `${baseUrl}/lobby/${room.code}`;
const playerJoinUrl = `${baseUrl}/join/${room.code}`;

const qrDataUrl = await QRCode.toDataURL(playerJoinUrl, {
  width: 460,
  margin: 2,
  errorCorrectionLevel: "M",
  color: { dark: "#0b1a14", light: "#ffffff" },
});

function send(ws, msg) {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

function err(ws, message) {
  log("ERRO", `${ws.role || "?"} (${ws.remote}) → ${message}`);
  send(ws, { type: "error", message });
}

function total(p) {
  return Object.values(p.scores || {}).reduce((s, n) => s + (Number(n) || 0), 0);
}

// Valores válidos que o host pode atribuir, por jogo. Devolve null se inválido.
function awardPoints(gameId, msg) {
  const raw = msg.correct === true ? 10 : msg.correct === false ? 0 : Number(msg.points);
  if (!Number.isInteger(raw)) return null;
  if (gameId === "memory") return raw >= 0 && raw <= 15 ? raw : null;
  if (gameId === "music") return [0, 5, 10].includes(raw) ? raw : null;
  if (gameId === "movies" || gameId === "observation") return [0, 10].includes(raw) ? raw : null;
  if (gameId === "final") return raw >= -20 && raw <= 20 ? raw : null;
  return raw >= -100 && raw <= 100 ? raw : null;
}

function recomputeScores() {
  for (const p of room.players.values()) p.scores = {};
  for (const [key, entries] of Object.entries(room.answers)) {
    const gameId = key.split(":")[0];
    for (const [pid, ans] of Object.entries(entries)) {
      const p = room.players.get(pid);
      if (!p) continue;
      // Nada de pontos (nem de certo/errado) antes de a pergunta ser revelada.
      if (!ans.manual && !room.revealedKeys.has(key)) continue;
      const pts = Number(ans.points ?? ans.award ?? 0);
      p.scores[gameId] = (p.scores[gameId] || 0) + pts;
    }
  }
  for (const awards of Object.values(room.drawing.awards)) {
    for (const [pid, pts] of Object.entries(awards)) {
      const p = room.players.get(pid);
      if (!p) continue;
      p.scores.creativity = (p.scores.creativity || 0) + (Number(pts) || 0);
    }
  }
}

function leaderboard() {
  return [...room.players.values()]
    .sort((a, b) => total(b) - total(a))
    .map((p, i) => ({
      rank: i + 1,
      id: p.id,
      name: p.name, // já é o nome limpo, sem pontos
      isHost: p.isHost,
      connected: p.connected,
      total: total(p),
    }));
}

// Todos os ligados enviaram (quiz, memória, música, etc.) ou o desenho já tem todos os envios.
function allSubmitted() {
  const connectedCount = [...room.players.values()].filter((p) => p.connected).length;
  if (!connectedCount) return false;
  if (room.gameId === "creativity") {
    return Object.keys(room.drawing.drawings[room.drawing.round] || {}).length >= connectedCount;
  }
  const entries = room.gameId ? room.answers[questionKey()] || {} : {};
  return Object.keys(entries).length >= connectedCount;
}

function drawingState(forPlayerId = null) {
  const d = room.drawing;
  const roundDrawings = d.drawings[d.round] || {};
  const roundAwards = d.awards[d.round] || {};
  return {
    ...d,
    remainingMs: d.active ? Math.max(0, d.endsAt - Date.now()) : 0,
    connectedCount: [...room.players.values()].filter((p) => p.connected).length,
    drawingCount: Object.keys(roundDrawings).length,
    drawings: forPlayerId
      ? (d.shown ? roundDrawings : (roundDrawings[forPlayerId] ? { [forPlayerId]: roundDrawings[forPlayerId] } : {}))
      : roundDrawings,
    awards: roundAwards,
    submitted: forPlayerId ? Boolean(roundDrawings[forPlayerId]) : false,
    myDrawing: forPlayerId ? (roundDrawings[forPlayerId] || null) : null,
  };
}

function buildHostState() {
  const key = room.gameId ? questionKey() : null;
  const entries = key ? room.answers[key] || {} : {};
  const game = GAMES.find((g) => g.id === room.gameId) || null;
  const connectedCount = [...room.players.values()].filter((p) => p.connected).length;
  return {
    type: "state",
    role: "host",
    roomCode: room.code,
    lanUrl: baseUrl,
    hostUrl: hostJoinUrl,
    joinUrl: playerJoinUrl,
    qrDataUrl,
    hostScreens: room.hostScreens.size,
    games: GAMES,
    gameId: room.gameId,
    game,
    rounds: room.gameId ? ROUNDS[room.gameId] : 0,
    questionIndex: room.questionIndex,
    revealed: room.revealed,
    allAnswered: allSubmitted(),
    connectedCount,
    players: [...room.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      isHost: p.isHost,
      connected: p.connected,
      total: total(p),
      scores: p.scores,
      answered: Boolean(entries[p.id]) || (room.gameId === "creativity" && Boolean((room.drawing.drawings[room.drawing.round] || {})[p.id])),
    })),
    answers: room.revealed
      ? Object.entries(entries).map(([pid, a]) => ({
          playerId: pid,
          name: room.players.get(pid)?.name || "—",
          ...a,
        }))
      : [],
    answerCount: Object.keys(entries).length,
    drawing: drawingState(),
    leaderboard: leaderboard(),
  };
}

function buildPlayerState(p) {
  const key = room.gameId ? questionKey() : null;
  const entries = key ? room.answers[key] || {} : {};
  const game = GAMES.find((g) => g.id === room.gameId) || null;
  const own = entries[p.id] || null;
  // Antes da revelação, o jogador só recebe "enviada": nada sobre certo/errado ou pontos.
  const publicOwn = own ? (room.revealed ? own : { sent: true }) : null;
  return {
    type: "player-state",
    role: "player",
    roomCode: room.code,
    me: { id: p.id, token: p.token, name: p.name, isHost: p.isHost, total: total(p), scores: p.scores },
    gameId: room.gameId,
    game,
    rounds: room.gameId ? ROUNDS[room.gameId] : 0,
    questionIndex: room.questionIndex,
    revealed: room.revealed,
    answerCount: Object.keys(entries).length,
    hasAnswered: Boolean(own),
    myAnswer: publicOwn,
    drawing: drawingState(p.id),
    leaderboard: leaderboard(),
    players: [...room.players.values()].map((x) => ({
      id: x.id,
      name: x.name,
      isHost: x.isHost,
      connected: x.connected,
    })),
  };
}

function broadcastStates() {
  const hs = buildHostState();
  for (const ws of room.hostScreens) send(ws, hs);
  for (const p of room.players.values()) if (p.ws) send(p.ws, buildPlayerState(p));
}

function parseName(raw) {
  const trimmed = String(raw || "").trim();
  const hostMatch = trimmed.match(/^\.(.+)\.$/);
  const isHost = Boolean(hostMatch);
  const name = (hostMatch ? hostMatch[1] : trimmed).trim();
  if (name.length < 1 || name.length > 24) return null;
  if (/[<>\\]/.test(name)) return null;
  return { name, isHost };
}

function attachPlayerSocket(p, ws) {
  if (p.ws && p.ws !== ws) {
    p.ws.connected = false;
  }
  p.ws = ws;
  p.connected = true;
  ws.playerId = p.id;
}

function handleMessage(ws, data) {
  let msg;
  try { msg = JSON.parse(data); } catch { log("AVISO", `Mensagem inválida de ${ws.remote}`); return; }
  if (!msg || typeof msg.type !== "string") return;
  log("RECV", `${ws.role || "?"} (${ws.remote}) → ${msg.type}${msg.gameId ? ` game=${msg.gameId}` : ""}${msg.name !== undefined ? ` nome="${String(msg.name).replace(/^\.|\.$/g, "")}"${/^\..+\.$/.test(String(msg.name).trim()) ? " [marcado HOST]" : ""}` : ""}${msg.roomCode ? ` sala=${msg.roomCode}` : ""}`);

  if (msg.type === "hello") {
    if (msg.role === "host") {
      room.hostScreens.add(ws);
      ws.role = "host";
      log("INFO", `Ecrã do host ligado (${ws.remote}). Total host screens: ${room.hostScreens.size}`);
      send(ws, buildHostState());
      broadcastStates();
      return;
    }
    if (msg.role === "player" && msg.token) {
      const existing = [...room.players.values()].find((p) => p.token === msg.token);
      if (existing) {
        attachPlayerSocket(existing, ws);
        ws.role = "player";
        log("INFO", `Jogador reconectado: ${existing.name}${existing.isHost ? " [HOST]" : ""} (${ws.remote})`);
        broadcastStates();
        return;
      }
      log("INFO", `Token desconhecido de ${ws.remote}; a pedir nome`);
    }
    log("INFO", `welcome enviado a ${ws.remote} (sala esperada=${room.code}, recebida=${msg.roomCode || "nenhuma"})`);
    send(ws, { type: "welcome", roomCode: room.code });
    return;
  }

  if (msg.type === "join") {
    if (msg.roomCode && String(msg.roomCode).toUpperCase() !== room.code) {
      err(ws, `Código da sala inválido (esperado ${room.code}, recebido ${msg.roomCode}).`);
      return;
    }
    const parsed = parseName(msg.name);
    if (!parsed) {
      err(ws, "Escreve um nome válido (1 a 24 caracteres).");
      return;
    }
    const lower = parsed.name.toLocaleLowerCase("pt-PT");

    // Reconnect by token
    if (msg.token) {
      const existing = [...room.players.values()].find((p) => p.token === msg.token);
      if (existing) {
        attachPlayerSocket(existing, ws);
        ws.role = "player";
        log("INFO", `Jogador reconectado no join: ${existing.name} (${ws.remote})`);
        broadcastStates();
        return;
      }
    }

    if (parsed.isHost && [...room.players.values()].some((p) => p.isHost)) {
      err(ws, "Já existe um host na sala.");
      return;
    }
    if ([...room.players.values()].some((p) => p.name.toLocaleLowerCase("pt-PT") === lower)) {
      err(ws, "Esse nome já está na sala.");
      return;
    }
    const p = {
      id: crypto.randomUUID(),
      token: typeof msg.token === "string" && msg.token.length > 8 ? msg.token : crypto.randomUUID(),
      name: parsed.name,
      isHost: parsed.isHost,
      ws: null,
      connected: false,
      scores: {},
    };
    room.players.set(p.id, p);
    attachPlayerSocket(p, ws);
    ws.role = "player";
    log("INFO", `ENTROU: ${p.name}${p.isHost ? " [HOST]" : ""} de ${ws.remote} | jogadores=${room.players.size}`);
    broadcastStates();
    return;
  }

  // A partir daqui, só controlos do ecrã do host no portátil/TV
  if (ws.role !== "host") {
    err(ws, "Só o ecrã do host pode controlar o jogo.");
    return;
  }

  switch (msg.type) {
    case "host:select-game": {
      const g = GAMES.find((x) => x.id === msg.gameId);
      if (!g) return;
      room.gameId = g.id;
      room.questionIndex = 0;
      room.revealed = false;
      broadcastStates();
      break;
    }
    case "host:next":
    case "host:prev": {
      if (!room.gameId) return;
      const max = ROUNDS[room.gameId] - 1;
      room.questionIndex = Math.max(0, Math.min(max, room.questionIndex + (msg.type === "host:next" ? 1 : -1)));
      room.revealed = false;
      broadcastStates();
      break;
    }
    case "host:reveal": {
      if (!room.gameId) return;
      const wantReveal = typeof msg.value === "boolean" ? msg.value : !room.revealed;
      // Revelar só quando todos os ligados responderam, salvo se o host forçar.
      if (wantReveal && !room.revealed && !msg.force && !allSubmitted()) {
        err(ws, "Ainda faltam respostas. Usa 'Forçar revelação' se alguém se desligou.");
        return;
      }
      room.revealed = wantReveal;
      if (wantReveal) room.revealedKeys.add(questionKey());
      else room.revealedKeys.delete(questionKey());
      recomputeScores();
      log("INFO", `Respostas ${room.revealed ? "reveladas" : "ocultadas"} em ${questionKey()}${msg.force ? " (forçado)" : ""}`);
      broadcastStates();
      break;
    }
    case "host:restart-game": {
      if (!room.gameId) return;
      for (const key of Object.keys(room.answers)) {
        if (key.startsWith(`${room.gameId}:`)) {
          delete room.answers[key];
          room.revealedKeys.delete(key);
        }
      }
      room.questionIndex = 0;
      room.revealed = false;
      recomputeScores();
      broadcastStates();
      break;
    }
    case "host:award": {
      if (!room.gameId) return;
      const key = questionKey();
      const pid = String(msg.playerId || "");
      const p = room.players.get(pid);
      if (!p) return;
      const bucket = (room.answers[key] ||= {});
      const prev = bucket[pid] || { text: "" };
      // Pontuação só pode ser atribuída depois da revelação, e cada jogo tem os seus valores válidos.
      if (!room.revealed) return err(ws, "Revela as respostas antes de marcar.");
      const points = awardPoints(room.gameId, msg);
      if (points === null) return err(ws, "Pontuação inválida para este jogo.");
      bucket[pid] = { ...prev, award: points, manual: true, marked: true };
      log("INFO", `Host marcou ${p.name}: ${points} pts em ${key}`);
      recomputeScores();
      broadcastStates();
      break;
    }
    case "host:start-drawing": {
      if (room.gameId !== "creativity") return;
      const d = room.drawing;
      // Cada tema (pergunta) tem a sua ronda de desenho.
      d.round = room.questionIndex;
      d.duration = 30;
      d.startedAt = Date.now();
      d.endsAt = d.startedAt + d.duration * 1000;
      d.active = true;
      d.shown = false;
      d.drawings[d.round] = {};
      d.awards[d.round] = {};
      log("INFO", `Ronda de desenho ${d.round} iniciada (30s)`);
      broadcastStates();
      break;
    }
    case "host:show-drawings": {
      if (room.gameId !== "creativity") return;
      // Dá 2 s de margem para o envio automático dos telemóveis chegar antes da galeria.
      const timeUp = Date.now() >= room.drawing.endsAt + 2000;
      if (!allSubmitted() && !timeUp && !msg.force) {
        return err(ws, "Ainda faltam desenhos e o tempo não acabou.");
      }
      room.drawing.active = false;
      room.drawing.shown = true;
      log("INFO", `Desenhos da ronda ${room.drawing.round} revelados`);
      broadcastStates();
      break;
    }
    case "host:award-drawing": {
      const pid = String(msg.playerId || "");
      if (!room.players.has(pid)) return;
      const r = room.drawing.round;
      if (!room.drawing.shown) return err(ws, "Mostra os desenhos antes de os marcar.");
      const pts = Number(msg.points);
      if (![0, 5, 10].includes(pts)) return err(ws, "Desenhos: só 0, 5 ou 10 pontos.");
      (room.drawing.awards[r] ||= {})[pid] = pts;
      recomputeScores();
      broadcastStates();
      break;
    }
    case "host:kick": {
      const pid = String(msg.playerId || "");
      const p = room.players.get(pid);
      if (!p) return;
      if (p.ws) {
        try { p.ws.close(4001, "Removido da sala"); } catch {}
      }
      room.players.delete(pid);
      for (const key of Object.keys(room.answers)) {
        delete room.answers[key][pid];
      }
      recomputeScores();
      broadcastStates();
      break;
    }
    case "host:reset-room": {
      for (const p of room.players.values()) {
        if (p.ws) { try { p.ws.close(4002, "Sala reiniciada"); } catch {} }
      }
      room.players.clear();
      room.answers = {};
      room.revealedKeys.clear();
      room.gameId = null;
      room.questionIndex = 0;
      room.revealed = false;
      room.drawing = {
        active: false, round: 0, startedAt: 0, endsAt: 0, duration: 30,
        shown: false, drawings: {}, awards: {},
      };
      broadcastStates();
      break;
    }
    default:
      break;
  }
}

function handleAnswer(ws, msg) {
  if (ws.role !== "player" || !ws.playerId) {
    err(ws, "Entra na sala primeiro.");
    return;
  }
  const p = room.players.get(ws.playerId);
  if (!p || p.ws !== ws) return;
  if (!room.gameId) {
    err(ws, "O host ainda não escolheu um jogo.");
    return;
  }
  if (room.revealed) {
    err(ws, "Esta pergunta já foi revelada.");
    return;
  }
  const key = questionKey();
  const bucket = (room.answers[key] ||= {});
  if (bucket[p.id]) {
    err(ws, "Já respondeste a esta pergunta.");
    return;
  }

  const gameId = room.gameId;
  const idx = room.questionIndex;
  let entry;

  if (gameId === "quiz") {
    const q = QUIZ_QUESTIONS[idx];
    const value = Number(msg.value);
    if (!q || !Number.isInteger(value) || value < 0 || value > 2) return;
    const correct = value === q.answer;
    entry = { value, correct, points: correct ? 10 : 0 };
  } else if (gameId === "truefalse") {
    const q = TRUE_FALSE_QUESTIONS[idx];
    if (!q || typeof msg.value !== "boolean") return;
    const correct = msg.value === q.answer;
    entry = { value: msg.value, correct, points: correct ? 10 : 0 };
  } else if (gameId === "final") {
    const bet = Number(msg.bet);
    if (![0, 5, 10, 15, 20].includes(bet)) return;
    const spent = Object.entries(room.answers)
      .filter(([k]) => k.startsWith("final:"))
      .reduce((sum, [, e]) => sum + (e[p.id]?.award || 0), 0);
    const available = Math.max(0, total(p) - spent);
    const actualBet = Math.min(bet, available);
    entry = { text: String(msg.text || "").trim().slice(0, 140), bet: actualBet, award: 0 };
  } else {
    entry = {
      text: String(msg.text || "").trim().slice(0, gameId === "memory" ? 1000 : 140),
      title: String(msg.title || "").trim().slice(0, 100),
      artist: String(msg.artist || "").trim().slice(0, 100),
      award: 0,
    };
  }

  bucket[p.id] = entry;
  log("RESP", `${p.name} respondeu em ${key}: ${JSON.stringify(entry)}`);
  recomputeScores();
  broadcastStates();
}

function handleDrawing(ws, msg) {
  if (ws.role !== "player" || !ws.playerId) return err(ws, "Entra na sala primeiro.");
  if (room.gameId !== "creativity" || !room.drawing.active) return err(ws, "Não há ronda de desenho ativa.");
  if (Date.now() > room.drawing.endsAt + 3000) return err(ws, "O tempo do desenho acabou.");
  const p = room.players.get(ws.playerId);
  if (!p) return;
  const r = room.drawing.round;
  const bucket = (room.drawing.drawings[r] ||= {});
  if (bucket[p.id]) return err(ws, "Já enviaste o desenho desta ronda.");
  const data = String(msg.dataUrl || "");
  if (!/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/.test(data) || data.length > 900_000) {
    return err(ws, "Desenho inválido ou demasiado grande.");
  }
  bucket[p.id] = data;
  log("RESP", `${p.name} enviou desenho na ronda ${r} (${Math.round(data.length / 1024)} KB)`);
  broadcastStates();
}

wss.on("connection", (ws, req) => {
  ws.role = null;
  ws.playerId = null;
  ws.remote = req.socket.remoteAddress;
  log("WS", `Nova ligação WebSocket de ${ws.remote}`);
  ws.on("message", (data) => {
    try {
      const parsed = JSON.parse(data);
      if (parsed?.type === "player:answer") handleAnswer(ws, parsed);
      else if (parsed?.type === "player:drawing") handleDrawing(ws, parsed);
      else handleMessage(ws, data);
    } catch {
      // ignora mensagens inválidas
    }
  });
  ws.on("close", (code, reason) => {
    log("WS", `Ligação fechada: ${ws.role || "?"} (${ws.remote}) code=${code} ${reason?.toString() || ""}`.trim());
    if (ws.role === "host") {
      room.hostScreens.delete(ws);
      log("INFO", `Host screens restantes: ${room.hostScreens.size}`);
    }
    if (ws.playerId) {
      const p = room.players.get(ws.playerId);
      if (p && p.ws === ws) {
        p.ws = null;
        p.connected = false;
        log("INFO", `Jogador desligado (mantido na sala para reconexão): ${p.name}`);
      }
    }
    broadcastStates();
  });
});

server.listen(PORT, "0.0.0.0", () => {
  console.log("\n🎄 Natal Game Night 2026 — servidor local pronto\n");
  console.log(`   Ecrã do host (TV/portátil): ${hostJoinUrl}`);
  console.log(`   Entrada dos jogadores:      ${playerJoinUrl}`);
  console.log(`   Código da sala:             ${room.code}`);
  console.log(`   IP local detetado:          ${ip}`);
  console.log(`   Logs em tempo real também em: ${baseUrl}/api/logs`);
  console.log("\n   Todos na mesma rede Wi-Fi. Ctrl+C para encerrar.\n");
  log("INFO", `Servidor iniciado na porta ${PORT}, IP ${ip}, sala ${room.code}`);
});

function onServerError(e) {
  if (e.code === "EADDRINUSE") {
    console.error(`\n❌ A porta ${PORT} já está ocupada por outro processo.\n`);
    console.error("   Para libertar:  ss -ltnp '( sport = :" + PORT + " )'  e depois  kill <PID>");
    console.error(`   Ou usa outra porta:  PORT=3001 npm start\n`);
    log("ERRO", `Porta ${PORT} já ocupada (EADDRINUSE)`);
  } else {
    console.error("❌ Erro do servidor:", e);
    log("ERRO", `Erro do servidor: ${e.message}`);
  }
  process.exit(1);
}
server.on("error", onServerError);
wss.on("error", onServerError);
