const TOKEN_KEY = "ngn2026_player_token";
const NAME_KEY = "ngn2026_player_name";
const LOG = (...args) => console.log("[NGN net]", ...args);

export function getSavedIdentity() {
  return {
    token: localStorage.getItem(TOKEN_KEY) || "",
    name: localStorage.getItem(NAME_KEY) || "",
  };
}

export function saveIdentity(token, name) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(NAME_KEY, name);
}

export function clearIdentity() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(NAME_KEY);
}

class NetClient {
  constructor(role, roomCode, token) {
    this.role = role;
    this.roomCode = roomCode;
    this.token = token;
    this.ws = null;
    this.connected = false;
    this.closed = false;
    this.stateHandlers = new Set();
    this.errorHandlers = new Set();
    this.welcomeHandlers = new Set();
    this.statusHandlers = new Set();
    this.retry = null;
    LOG(`criar cliente role=${role} room=${roomCode || "-"} token=${token ? "sim" : "não"}`);
    this.connect();
  }

  emitStatus(text, level = "info") {
    this.statusHandlers.forEach((fn) => fn({ text, level, connected: this.connected }));
  }

  connect() {
    if (this.closed) return;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    const url = `${proto}//${location.host}/ws`;
    LOG("a ligar a", url);
    this.emitStatus("A ligar ao servidor…", "info");
    try {
      this.ws = new WebSocket(url);
    } catch (e) {
      LOG("falha ao criar WebSocket:", e);
      this.scheduleReconnect();
      return;
    }
    this.ws.addEventListener("open", () => {
      this.connected = true;
      LOG("WebSocket ABERTO");
      this.emitStatus("Ligado ao servidor", "ok");
      if (this.role === "host") {
        this.rawSend({ type: "hello", role: "host" });
      } else {
        this.rawSend({ type: "hello", role: "player", token: this.token, roomCode: this.roomCode });
      }
    });
    this.ws.addEventListener("message", (ev) => {
      let msg;
      try { msg = JSON.parse(ev.data); } catch { return; }
      LOG("recebido", msg.type, msg.type === "error" ? msg.message : "");
      if (msg.type === "state" || msg.type === "player-state") {
        if (msg.type === "player-state" && msg.me?.token) {
          this.token = msg.me.token;
          saveIdentity(msg.me.token, msg.me.name);
        }
        this.stateHandlers.forEach((fn) => fn(msg));
      } else if (msg.type === "welcome") {
        this.welcomeHandlers.forEach((fn) => fn(msg));
      } else if (msg.type === "error") {
        this.errorHandlers.forEach((fn) => fn(msg.message));
      }
    });
    this.ws.addEventListener("close", (ev) => {
      this.connected = false;
      LOG("WebSocket FECHADO", "code=" + ev.code, ev.reason || "");
      this.emitStatus("Sem ligação ao servidor — a tentar novamente…", "error");
      this.scheduleReconnect();
    });
    this.ws.addEventListener("error", (ev) => {
      LOG("WebSocket ERRO", ev);
    });
  }

  scheduleReconnect() {
    if (this.closed || this.retry) return;
    LOG("nova tentativa em 2s…");
    this.retry = setTimeout(() => {
      this.retry = null;
      this.connect();
    }, 2000);
  }

  rawSend(obj) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      LOG("enviar", obj.type);
      this.ws.send(JSON.stringify(obj));
      return true;
    }
    LOG("NÃO ENVIADO (sem ligação)", obj.type);
    this.errorHandlers.forEach((fn) => fn("Sem ligação ao servidor. Verifica se o portátil tem `npm start` a correr e se o telemóvel está na mesma Wi-Fi."));
    return false;
  }

  send(obj) {
    if (this.role === "player" && this.token) obj.token = this.token;
    return this.rawSend(obj);
  }

  onState(fn) { this.stateHandlers.add(fn); return () => this.stateHandlers.delete(fn); }
  onError(fn) { this.errorHandlers.add(fn); return () => this.errorHandlers.delete(fn); }
  onWelcome(fn) { this.welcomeHandlers.add(fn); return () => this.welcomeHandlers.delete(fn); }
  onStatus(fn) { this.statusHandlers.add(fn); return () => this.statusHandlers.delete(fn); }

  close() {
    this.closed = true;
    if (this.retry) clearTimeout(this.retry);
    if (this.ws) this.ws.close();
  }
}

let current = null;

export function connectAs(role, roomCode = null) {
  const identity = getSavedIdentity();
  const key = `${role}:${roomCode || ""}`;
  if (current && current.key === key && role === "player" && current.token === identity.token) {
    return current;
  }
  if (current && current.key === key && role === "host") return current;
  if (current) current.close();
  const client = new NetClient(role, roomCode, identity.token);
  client.key = key;
  current = client;
  return client;
}

export function disconnect() {
  if (current) {
    current.close();
    current = null;
  }
}
