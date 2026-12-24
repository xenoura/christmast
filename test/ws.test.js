// Testes WebSocket ponta a ponta: arranca o servidor real e liga clientes host e jogadores.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const PORT = 4300 + Math.floor(Math.random() * 500);
const ROOM = "TEST";
const PNG = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";
let server;

before(async () => {
  server = spawn(process.execPath, ["server.js"], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), ROOM_CODE: ROOM, NGN_LOGS: "0" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("servidor não arrancou a tempo")), 15000);
    server.stdout.on("data", (d) => { if (String(d).includes("servidor local pronto")) { clearTimeout(t); resolve(); } });
    server.on("exit", (c) => reject(new Error(`servidor terminou com código ${c}`)));
  });
});
after(() => server?.kill());

function connect() {
  const ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
  ws.msgs = [];
  ws.on("message", (d) => ws.msgs.push(JSON.parse(d)));
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve(ws));
    ws.once("error", reject);
  });
}
const send = (ws, obj) => ws.send(JSON.stringify(obj));
const settle = (ms = 80) => new Promise((r) => setTimeout(r, ms));
const latest = (ws, type) => [...ws.msgs].reverse().find((m) => m.type === type);
async function until(ws, pred, ms = 3000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const m = ws.msgs.find(pred);
    if (m) return m;
    await settle(15);
  }
  throw new Error("timeout à espera de mensagem");
}
const errIncludes = (text) => (m) => m.type === "error" && m.message.includes(text);

test("rotas e assets existem", async () => {
  const base = `http://127.0.0.1:${PORT}`;
  for (const path of ["/", "/lobby/TEST", "/join/TEST", "/game/quiz", "/game/music", "/logs",
    "/assets/images/ui/memory-list.png", "/js/ui/game-view.js", "/css/components.css"]) {
    const r = await fetch(base + path);
    assert.equal(r.status, 200, `${path} devia responder 200`);
  }
  const st = await (await fetch(`${base}/api/spotify/status`)).json();
  assert.equal(typeof st.configured, "boolean");
  assert.equal(st.configured, false, "sem variáveis SPOTIFY_* o estado é não configurado");
  assert.equal((await fetch(`${base}/api/spotify/refresh`)).status, 401);
});

let host, a, b, aId, bId;

test("entrada, resposta sem feedback, revelação forçada e pontuação no servidor (quiz)", async () => {
  host = await connect();
  send(host, { type: "hello", role: "host" });
  await until(host, (m) => m.type === "state");

  a = await connect();
  b = await connect();
  send(a, { type: "join", name: "Ana", roomCode: ROOM, token: "tok-ana-000001" });
  send(b, { type: "join", name: "Bruno", roomCode: ROOM, token: "tok-bruno-0001" });
  await settle();
  aId = latest(a, "player-state").me.id;
  bId = latest(b, "player-state").me.id;

  send(host, { type: "host:select-game", gameId: "quiz" });
  await settle();
  send(a, { type: "player:answer", value: 1 }); // "Canberra" é a resposta certa
  await settle();

  const before = latest(a, "player-state");
  assert.equal(before.hasAnswered, true);
  assert.deepEqual(before.myAnswer, { sent: true }, "antes da revelação só 'enviada'");
  assert.equal(JSON.stringify(before).includes('"correct"'), false, "nenhum campo 'correct' antes da revelação");
  assert.equal(before.me.total, 0, "sem pontos antes da revelação");

  send(host, { type: "host:reveal", value: true });
  await until(host, errIncludes("Ainda faltam respostas"));

  send(host, { type: "host:reveal", value: true, force: true });
  await settle();
  const after = latest(a, "player-state");
  assert.equal(after.revealed, true);
  assert.equal(after.myAnswer.correct, true);
  assert.equal(after.me.total, 10);

  send(b, { type: "host:reveal", value: false }); // jogador não pode controlar
  await until(b, errIncludes("Só o ecrã do host"));
});

test("memória: 0–15 pela TV depois de revelar; sem feedback no telemóvel", async () => {
  send(host, { type: "host:select-game", gameId: "memory" });
  await settle();
  send(a, { type: "player:answer", text: "Chave, Maçã, Bola" });
  send(b, { type: "player:answer", text: "Bola" });
  await settle();
  assert.deepEqual(latest(a, "player-state").myAnswer, { sent: true });

  send(host, { type: "host:award", playerId: aId, points: 3 });
  await until(host, errIncludes("Revela as respostas antes de marcar"));

  send(host, { type: "host:reveal", value: true });
  await settle();
  send(host, { type: "host:award", playerId: aId, points: 16 });
  await until(host, errIncludes("Pontuação inválida"));
  send(host, { type: "host:award", playerId: aId, points: 3 });
  await settle();
  const st = latest(host, "state");
  assert.equal(st.players.find((p) => p.id === aId).scores.memory, 3);
});

test("música: só 0, 5 ou 10; memória e música não mudam a pontuação de outros jogos", async () => {
  send(host, { type: "host:select-game", gameId: "music" });
  await settle();
  send(a, { type: "player:answer", title: "Last Christmas", artist: "Wham!" });
  send(b, { type: "player:answer", title: "Jingle Bell Rock", artist: "Bobby Helms" });
  await settle();
  send(host, { type: "host:reveal", value: true });
  await settle();
  send(host, { type: "host:award", playerId: bId, points: 7 });
  await until(host, errIncludes("Pontuação inválida"));
  send(host, { type: "host:award", playerId: bId, points: 5 });
  await settle();
  const st = latest(host, "state");
  assert.equal(st.players.find((p) => p.id === bId).scores.music, 5);
  assert.equal(st.players.find((p) => p.id === bId).scores.quiz ?? 0, 0);
});

test("desenhos rápidos: 30 s, galeria só depois de mostrar, marcação 0/5/10", async () => {
  send(host, { type: "host:select-game", gameId: "creativity" });
  await settle();
  send(host, { type: "host:start-drawing" });
  await settle();
  send(a, { type: "player:drawing", dataUrl: PNG });
  await settle();
  assert.equal(latest(a, "player-state").drawing.submitted, true);

  send(host, { type: "host:show-drawings" });
  await until(host, errIncludes("Ainda faltam desenhos"));

  send(host, { type: "host:show-drawings", force: true });
  await settle();
  const d = latest(host, "state").drawing;
  assert.equal(d.shown, true);
  assert.ok(d.drawings[aId], 'o desenho da Ana aparece na galeria');

  send(host, { type: "host:award-drawing", playerId: aId, points: 7 });
  await until(host, errIncludes("só 0, 5 ou 10"));
  send(host, { type: "host:award-drawing", playerId: aId, points: 10 });
  await settle();
  const st = latest(host, "state");
  assert.equal(st.players.find((p) => p.id === aId).scores.creativity, 10);
});

test("reconexão com o mesmo token mantém o jogador e a pontuação", async () => {
  a.close();
  await settle(100);
  const a2 = await connect();
  send(a2, { type: "hello", role: "player", token: "tok-ana-000001", roomCode: ROOM });
  await until(a2, (m) => m.type === "player-state");
  const me = latest(a2, "player-state").me;
  assert.equal(me.id, aId);
  assert.equal(me.name, "Ana");
  a2.close();
});
