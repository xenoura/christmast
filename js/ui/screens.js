import { el, fmtPoints } from "../utils/dom.js";
import { GAMES } from "../data/games.js";
import { getState, updateState, uid, ensurePlayerScoreShape } from "../state.js";
import { rankedPlayers, getPlayerTotal } from "../utils/scoring.js";

export function renderHome() {
  const state = getState();
  const players = state.players.length;
  const top = rankedPlayers(state.players)[0];
  const wrap = el("div", {},
    el("div", { class: "screen-header" },
      el("div", {},
        el("h2", {}, "Bem-vindos à noite de jogos 🎄"),
        el("p", {}, "Preparem a TV, escolham 2 a 5 jogadores e sigam os 8 jogos. Tudo local, sem orçamento.")
      ),
      el("span", { class: "badge" }, "Plano pronto para jogar")
    ),
    el("div", { class: "hero" },
      el("h3", { class: "hero-title" }, "Uma noite de Natal simples, divertida e competitiva."),
      el("p", {}, "Este projeto já inclui a estrutura da aplicação, os dados dos jogos do README e um mini-jogo 2D rápido: “Apanha os Presentes”."),
      el("div", { class: "hero-actions" },
        el("button", { class: "btn btn-primary", "data-goto": "lobby" }, "Abrir sala / QR (TV + telemóveis)"),
        el("button", { class: "btn btn-secondary", id: "enterRoomBtn" }, "Entrar na sala (telemóvel)"),
        el("button", { class: "btn", "data-goto": "players" }, "Jogadores locais"),
        el("button", { class: "btn", "data-goto": "games" }, "Ver jogos"),
        el("button", { class: "btn", "data-goto": "catch" }, "Mini-jogo 2D")
      ),
      el("div", { class: "stats-row" },
        stat("Jogadores", players ? `${players} / 5` : "Por definir"),
        stat("Jogos no plano", "8"),
        stat("Líder atual", top ? `${top.name} (${fmtPoints(getPlayerTotal(top))})` : "—"),
        stat("Melhor no mini-jogo", `${state.catchBest || 0} pts`)
      )
    )
  );

  queueMicrotask(() => {
    wrap.querySelector("#enterRoomBtn")?.addEventListener("click", async () => {
      let code = "";
      try {
        const r = await fetch("/api/info");
        if (r.ok) code = (await r.json()).roomCode || "";
      } catch {}
      code = prompt("Código da sala (mostrado no ecrã da TV):", code) || "";
      code = code.trim().toUpperCase();
      if (code) location.hash = `#join/${code}`;
    });
  });

  return wrap;
}

function stat(label, value) {
  return el("div", { class: "stat" },
    el("div", { class: "label" }, label),
    el("div", { class: "value" }, value)
  );
}

export function renderPlayers() {
  const state = getState();
  const wrap = el("div", {});
  wrap.append(
    el("div", { class: "screen-header" },
      el("div", {},
        el("h2", {}, "Jogadores"),
        el("p", {}, "Adiciona 2 a 5 jogadores. A pontuação fica guardada neste portátil (localStorage).")
      ),
      el("span", { class: "badge" }, `${state.players.length} jogador(es)`)
    )
  );

  const form = el("div", { class: "form-row" },
    el("div", { class: "field" },
      el("label", { for: "playerName" }, "Nome do jogador"),
      el("input", { id: "playerName", class: "input", placeholder: "Ex.: Ana", maxlength: "24" })
    ),
    el("button", { class: "btn btn-primary", id: "addPlayerBtn" }, "Adicionar"),
    el("span", { class: "muted small" }, "Mínimo 2 para começar. Máximo 5.")
  );

  const list = el("div", { class: "list" });
  if (state.players.length === 0) {
    list.append(el("div", { class: "empty" }, "Ainda não há jogadores. Adiciona os participantes para começar."));
  } else {
    state.players.forEach((p, i) => {
      ensurePlayerScoreShape(p);
      const item = el("div", { class: "list-item" },
        el("div", {},
          el("div", { class: "name" }, `${i + 1}. ${p.name}`),
          el("div", { class: "sub" }, `Total: ${fmtPoints(getPlayerTotal(p))}`)
        ),
        el("button", { class: "btn btn-ghost", "data-remove-player": p.id }, "Remover")
      );
      list.append(item);
    });
  }

  const note = el("p", { class: "notice" }, "Dica: podes renomear removendo e adicionando de novo (edição simples por agora).");
  wrap.append(form, list, el("div", { style: "height:12px" }), note);

  // wire
  queueMicrotask(() => {
    const input = wrap.querySelector("#playerName");
    const add = () => {
      const name = (input.value || "").trim();
      if (!name) return;
      const s = getState();
      if (s.players.length >= 5) { alert("Máximo de 5 jogadores."); return; }
      if (s.players.some((p) => p.name.toLowerCase() === name.toLowerCase())) { alert("Esse nome já existe."); return; }
      updateState((draft) => {
        draft.players.push({ id: uid(), name, scores: {} });
      });
      input.value = "";
      input.focus();
      window.dispatchEvent(new CustomEvent("app:render"));
    };
    wrap.querySelector("#addPlayerBtn").addEventListener("click", add);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") add(); });
    wrap.querySelectorAll("[data-remove-player]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-remove-player");
        updateState((draft) => { draft.players = draft.players.filter((p) => p.id !== id); });
        window.dispatchEvent(new CustomEvent("app:render"));
      });
    });
  });

  return wrap;
}

export function renderGames() {
  const wrap = el("div", {});
  wrap.append(
    el("div", { class: "screen-header" },
      el("div", {},
        el("h2", {}, "Os 8 jogos"),
        el("p", {}, "Conteúdo baseado no README. Podes usar esta app como guia/controlador na TV.")
      ),
      el("span", { class: "badge" }, "Duração total: 3h30")
    )
  );

  const grid = el("div", { class: "grid-cards" });
  GAMES.forEach((g) => {
    grid.append(
      el("article", { class: "card" },
        el("div", { class: "badge" }, `Jogo ${g.num} • ${g.duration}`),
        el("h3", { style: "margin-top:10px" }, g.name),
        el("p", {}, `${g.type} • ${g.players}`),
        el("p", { style: "margin-top:8px" }, `Pontuação: ${g.points}`),
        el("div", { class: "card-actions" },
          el("button", { class: "btn btn-secondary", "data-open-game": g.id }, "Abrir")
        )
      )
    );
  });
  wrap.append(grid);

  queueMicrotask(() => {
    wrap.querySelectorAll("[data-open-game]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-open-game");
        window.dispatchEvent(new CustomEvent("app:open-game", { detail: { id } }));
      });
    });
  });

  return wrap;
}

export function renderScoreboard() {
  const players = rankedPlayers(getState().players);
  const wrap = el("div", {});
  wrap.append(
    el("div", { class: "screen-header" },
      el("div", {},
        el("h2", {}, "Classificação"),
        el("p", {}, "Totais calculados automaticamente a partir dos pontos registados por jogo.")
      ),
      el("span", { class: "badge" }, players.length ? "Atualizado" : "Sem jogadores")
    )
  );

  if (!players.length) {
    wrap.append(el("div", { class: "empty" }, "Adiciona jogadores para veres a classificação."));
    return wrap;
  }

  const table = el("table", {},
    el("thead", {},
      el("tr", {},
        el("th", {}, "#"),
        el("th", {}, "Jogador"),
        el("th", {}, "Total"),
        el("th", {}, "Jogos com pontos")
      )
    ),
    el("tbody", {},
      ...players.map((p, i) => {
        const filled = Object.values(p.scores || {}).filter((n) => Number(n) > 0).length;
        return el("tr", {},
          el("td", {}, i === 0 ? "🏆 1" : String(i + 1)),
          el("td", {}, p.name),
          el("td", { class: "score-big" }, `${getPlayerTotal(p)} pts`),
          el("td", {}, String(filled))
        );
      })
    )
  );
  wrap.append(el("div", { class: "table-wrap card" }, table));
  return wrap;
}
