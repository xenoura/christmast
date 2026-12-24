import { el } from "../utils/dom.js";

// Reprodução no ecrã do host (Jogo 4). Com login Spotify Premium usa o Web Playback SDK
// (dispositivo "Natal Game Night"). Sem login, SDK ou DRM, cai para ficheiros locais ou embed.
// O SDK só funciona em localhost (127.0.0.1) ou HTTPS: num endereço da LAN em HTTP usa o fallback.
const SDK_URL = "https://sdk.scdn.co/spotify-player.js";
const DURATIONS = [5, 10, 15];

export function mountSpotifyPanel(container, getPreset) {
  const msg = el("p", { class: "muted small" }, "A verificar Spotify…");
  const audioHost = el("div", { style: "margin-top:10px" });
  const results = el("div", { class: "list", style: "margin-top:8px" });
  const query = el("input", { class: "input", placeholder: "Pesquisar faixa no Spotify" });

  container.append(
    el("h3", {}, "🎧 Reprodução"),
    msg,
    el("div", { class: "controls-row", style: "margin-top:8px" },
      el("span", { class: "muted small" }, "Duração:"),
      ...DURATIONS.map((d) => el("button", {
        class: "btn " + (d === previewSec ? "btn-secondary" : "btn-ghost"),
        "data-dur": String(d),
        onClick: () => setDuration(d),
      }, `${d} s`)),
      el("button", { class: "btn btn-primary", onClick: () => playPreset() }, "▶ Tocar"),
      el("button", { class: "btn btn-ghost", onClick: () => stop() }, "■ Parar")
    ),
    audioHost,
    el("div", { class: "controls-row", style: "margin-top:12px" },
      query,
      el("button", { class: "btn", onClick: () => search(query.value) }, "Pesquisar")
    ),
    results
  );

  let authed = false;
  let ready = false;
  let deviceId = null;
  let player = null;
  let timer = null;
  let previewSec = 10;
  const previewMs = () => previewSec * 1000;

  const say = (t) => { msg.textContent = t; };

  // Escolhe a duração do excerto (5, 10 ou 15 s) e atualiza os botões.
  function setDuration(sec) {
    previewSec = sec;
    container.querySelectorAll("[data-dur]").forEach((b) => {
      b.className = "btn " + (Number(b.dataset.dur) === sec ? "btn-secondary" : "btn-ghost");
    });
  }

  async function getToken(retry = true) {
    const r = await fetch("/api/spotify/token");
    if (r.status === 401 && retry) {
      await fetch("/api/spotify/refresh").catch(() => {});
      return getToken(false);
    }
    if (!r.ok) throw new Error("Sem sessão Spotify");
    return (await r.json()).token;
  }

  function fallback(text) {
    ready = false;
    say(`${text} Fallback: ficheiros locais em assets/audio/music/ ou embed, se estiverem definidos.`);
  }

  function armStop() {
    clearTimeout(timer);
    timer = setTimeout(stop, previewMs());
  }

  function stop() {
    clearTimeout(timer);
    timer = null;
    try { player?.pause()?.catch?.(() => {}); } catch {}
    audioHost.replaceChildren();
  }

  async function playUri(uri) {
    if (!ready || !deviceId) return say("O dispositivo Spotify ainda não está pronto.");
    try {
      const token = await getToken();
      const r = await fetch(`https://api.spotify.com/v1/me/player/play?device_id=${encodeURIComponent(deviceId)}`, {
        method: "PUT",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({ uris: [uri] }),
      });
      if (!r.ok) return say(`O Spotify recusou a reprodução (HTTP ${r.status}).`);
      say(`🟢 A tocar (${previewSec} s).`);
      armStop();
    } catch (e) {
      say(`Erro Spotify: ${e.message}`);
    }
  }

  function playLocal(m) {
    stop();
    if (m?.src) {
      audioHost.append(el("audio", { controls: "", autoplay: "", src: m.src }));
      armStop();
      return;
    }
    if (m?.embedId) {
      audioHost.append(el("iframe", {
        src: `https://open.spotify.com/embed/track/${encodeURIComponent(m.embedId)}`,
        width: "100%", height: "152", allow: "encrypted-media", title: "Excerto Spotify",
      }));
      say(`Embed Spotify: pára manualmente aos ${previewSec} s.`);
      return;
    }
    say("Sem áudio para esta música. Pesquisa e liga o Spotify, ou adiciona o ficheiro em assets/audio/music/.");
  }

  async function playPreset() {
    const m = getPreset();
    if (!m) return say("Sem música nesta posição.");
    stop();
    if (!ready) return playLocal(m);
    try {
      const data = await (await fetch(`/api/spotify/search?${new URLSearchParams({ q: `${m.title} ${m.artist}` })}`)).json();
      const t = data.tracks?.[0];
      if (!t) return say("Não encontrei a faixa no Spotify. Pesquisa manualmente.");
      playUri(t.uri);
    } catch (e) {
      say(`Erro na pesquisa: ${e.message}`);
    }
  }

  async function search(q) {
    results.replaceChildren();
    if (!q.trim()) return;
    if (!authed) return say("A pesquisa precisa de login Spotify.");
    const r = await fetch(`/api/spotify/search?${new URLSearchParams({ q })}`);
    const data = await r.json().catch(() => ({}));
    if (!r.ok) return say(data.error || "Erro na pesquisa.");
    (data.tracks || []).forEach((t) => results.append(el("div", { class: "list-item" },
      el("div", {}, el("div", { class: "name" }, t.title), el("div", { class: "sub" }, t.artist)),
      el("button", { class: "btn btn-secondary", onClick: () => playUri(t.uri) }, "▶ Tocar")
    )));
  }

  function loadSdk() {
    window.onSpotifyWebPlaybackSDKReady = () => {
      player = new window.Spotify.Player({
        name: "Natal Game Night",
        getOAuthToken: async (cb) => {
          try { cb(await getToken()); } catch { fallback("Sessão Spotify expirada. Volta a ligar em /api/spotify/auth."); }
        },
        volume: 0.6,
      });
      player.addListener("ready", ({ device_id }) => {
        deviceId = device_id;
        ready = true;
        say("🟢 Dispositivo 'Natal Game Night' pronto.");
      });
      player.addListener("not_ready", () => { ready = false; say("Dispositivo Spotify desligado."); });
      for (const ev of ["initialization_error", "authentication_error", "account_error"]) {
        player.addListener(ev, ({ message }) => fallback(`Spotify: ${message}. Confirma Premium e usa Chrome ou Edge (DRM).`));
      }
      player.connect();
    };
    const s = document.createElement("script");
    s.src = SDK_URL;
    s.onerror = () => fallback("Não foi possível carregar o Web Playback SDK.");
    document.head.append(s);
  }

  async function init() {
    let st = { configured: false, authenticated: false };
    try { st = await (await fetch("/api/spotify/status")).json(); } catch {}
    if (!st.configured) return fallback("Spotify não configurado (faltam SPOTIFY_CLIENT_ID e SPOTIFY_CLIENT_SECRET).");
    if (!st.authenticated) {
      say("Sem login Spotify. ");
      container.append(el("a", { class: "btn btn-secondary", href: "/api/spotify/auth" }, "Ligar Spotify Premium"));
      return;
    }
    authed = true;
    if (!window.isSecureContext) {
      return fallback(`Web Playback precisa de 127.0.0.1 ou HTTPS. No portátil abre http://127.0.0.1:${location.port || 3000}/game/music.`);
    }
    say("Login Spotify OK. A carregar o leitor…");
    loadSdk();
  }

  init();
  return { stop };
}
