import { getState, setState, subscribe, hardReset } from "./state.js";
import { clear, qs, qsa } from "./utils/dom.js";
import { renderHome, renderPlayers, renderGames, renderScoreboard } from "./ui/screens.js";
import { renderGame } from "./ui/game-view.js";
import { renderCatchGifts } from "./games/catch-gifts.js";
import { renderLobby } from "./ui/lobby.js";
import { renderPodium } from "./ui/podium.js";
import { renderPhone } from "./ui/phone.js";
import { disconnect } from "./net/client.js";
import { rankedPlayers, getPlayerTotal } from "./utils/scoring.js";

const root = qs("#screenRoot");

function screenFromHash() {
  const h = (location.hash || "").replace(/^#/, "");
  if (h) {
    const [screen, param] = h.split("/");
    return { screen: screen || "home", param: param || null };
  }
  // Fallback para leitores de QR que removem o fragmento #
  const parts = location.pathname.replace(/^\/+|\/+$/g, "").split("/");
  if (["join", "play", "lobby", "game", "podium"].includes(parts[0])) {
    return { screen: parts[0], param: parts[1] || null };
  }
  return { screen: "home", param: null };
}

function navigate(screen, param = null) {
  location.hash = param ? `#${screen}/${param}` : `#${screen}`;
}

function render() {
  const { screen, param } = screenFromHash();
  setState({ currentScreen: screen, activeGameId: param });
  syncHeader();
  syncNav(screen);
  document.body.classList.toggle("phone-mode", screen === "join" || screen === "play");
  disconnect();

  clear(root);
  let node;
  switch (screen) {
    case "home": node = renderHome(); break;
    case "players": node = renderPlayers(); break;
    case "games": node = renderGames(); break;
    case "scoreboard": node = renderScoreboard(); break;
    case "game": node = renderGame(param); break;
    case "catch": node = renderCatchGifts(); break;
    case "lobby": node = renderLobby(param); break;
    case "podium": node = renderPodium(); break;
    case "join":
    case "play": node = renderPhone(param); break;
    default: node = renderHome();
  }
  root.append(node);
  wireGoto(root);
}

function syncHeader() {
  const state = getState();
  const playersEl = qs("#headerPlayers");
  const scoreEl = qs("#headerScore");
  playersEl.textContent = `Jogadores: ${state.players.length ? state.players.length : "—"}`;
  const leader = rankedPlayers(state.players)[0];
  scoreEl.textContent = leader ? `Líder: ${leader.name} (${getPlayerTotal(leader)} pts)` : "Pontuação: —";
}

function syncNav(active) {
  qsa(".nav-btn").forEach((btn) => {
    const s = btn.getAttribute("data-screen");
    btn.classList.toggle("active", s === active || (active === "game" && s === "games"));
  });
}

function wireGoto(scope = document) {
  scope.querySelectorAll("[data-goto]").forEach((btn) => {
    if (btn._wiredGoto) return;
    btn._wiredGoto = true;
    btn.addEventListener("click", () => navigate(btn.getAttribute("data-goto")));
  });
}

function bindGlobal() {
  qsa(".nav-btn").forEach((btn) => {
    btn.addEventListener("click", () => navigate(btn.getAttribute("data-screen")));
  });

  qs("#btnReset").addEventListener("click", () => {
    if (confirm("Reiniciar jogadores e pontuações guardadas neste navegador?")) {
      hardReset();
      navigate("home");
      render();
    }
  });

  window.addEventListener("hashchange", render);
  window.addEventListener("app:render", render);
  window.addEventListener("app:open-game", (e) => navigate("game", e.detail.id));

  // initial hash (apenas na raiz, para não clobberar URLs /join/CODE de QR)
  if (!location.hash && location.pathname === "/") location.hash = "#home";
}

subscribe(() => {
  syncHeader();
});

bindGlobal();
render();
