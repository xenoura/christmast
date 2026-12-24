import { el, clear } from "../utils/dom.js";
import { connectAs } from "../net/client.js";

// Ecrã do host (portátil/TV): QR, link, código, jogadores ligados, menu dos 8 jogos e classificação.
// Os jogos são controlados nas páginas /game/<id> (ver game-view.js).
export function renderLobby(roomCode) {
  const wrap = el("div", { class: "game-shell" });
  const banner = el("div", { class: "notice" }, "A ligar ao servidor local…");
  const body = el("div", {});
  wrap.append(banner, body);

  const conn = connectAs("host");
  let state = null;

  conn.onState((s) => {
    state = s;
    clear(banner);
    banner.append(el("span", {}, `🎄 Sala ${s.roomCode} • ${s.hostScreens} ecrã(s) de host • ${s.connectedCount} ligado(s)`));
    paint();
  });
  conn.onError((msg) => {
    clear(banner);
    banner.append(el("span", {}, `⚠️ ${msg}`));
  });

  function paint() {
    if (!state) return;
    clear(body);

    const qrCard = el("section", { class: "card" },
      el("h3", {}, "📱 Entrar no jogo"),
      el("p", { class: "muted small" }, "Todos na mesma rede Wi-Fi leem o QR ou abrem o link no telemóvel."),
      el("div", { style: "text-align:center; margin:12px 0" },
        el("img", { src: state.qrDataUrl, alt: "QR code para entrar na sala", style: "width:220px; max-width:100%; border-radius:12px; background:#fff; padding:8px;" })
      ),
      el("div", { class: "badge" }, `Sala: ${state.roomCode}`),
      el("p", { class: "small muted", style: "margin-top:10px; word-break:break-all" }, state.joinUrl),
      el("div", { class: "controls-row", style: "margin-top:10px" },
        el("button", { class: "btn btn-secondary", onClick: () => navigator.clipboard?.writeText(state.joinUrl) }, "Copiar link")
      )
    );

    const playerList = el("div", { class: "list" });
    if (!state.players.length) {
      playerList.append(el("div", { class: "empty" }, "Ninguém entrou ainda. Mostra o QR na televisão."));
    } else {
      state.players.forEach((p) => {
        playerList.append(
          el("div", { class: "list-item" },
            el("div", {},
              el("div", { class: "name" }, p.name, p.isHost ? el("span", { class: "badge", style: "margin-left:8px" }, "🎙️ Host") : null),
              el("div", { class: "sub" }, `${p.connected ? "🟢 Ligado" : "⚪ Desligado"} • ${p.total} pts`)
            ),
            el("button", { class: "btn btn-ghost", onClick: () => conn.send({ type: "host:kick", playerId: p.id }) }, "Remover")
          )
        );
      });
    }

    const playersCard = el("section", { class: "card" },
      el("h3", {}, "👥 Jogadores ligados"),
      el("div", { style: "height:10px" }),
      playerList,
      el("div", { class: "controls-row", style: "margin-top:12px" },
        el("button", { class: "btn btn-ghost", onClick: () => { if (confirm("Reiniciar a sala? Todos os jogadores e pontos serão removidos.")) conn.send({ type: "host:reset-room" }); } }, "Reiniciar sala")
      )
    );

    const menu = el("section", { class: "card" },
      el("h3", {}, "🎮 Jogos"),
      el("p", { class: "muted small", style: "margin:6px 0 10px" }, "Cada jogo tem a sua página de controlo e apresentação na TV."),
      el("div", { class: "controls-row" },
        ...state.games.map((g) => el("a", {
          class: "btn " + (state.gameId === g.id ? "btn-secondary" : ""),
          href: `#game/${g.id}`,
        }, `${g.num}. ${g.name.split(" ")[0]}`)),
        el("a", { class: "btn btn-ghost", href: "#podium" }, "🏆 Pódio")
      )
    );

    const table = el("table", {},
      el("thead", {}, el("tr", {}, el("th", {}, "#"), el("th", {}, "Jogador"), el("th", {}, "Total"))),
      el("tbody", {},
        ...state.leaderboard.map((p) => el("tr", {},
          el("td", {}, p.rank === 1 ? "🏆 1" : String(p.rank)),
          el("td", {}, p.name, p.isHost ? el("span", { class: "badge", style: "margin-left:8px" }, "🎙️ Host") : null),
          el("td", { class: "score-big" }, `${p.total} pts`)
        ))
      )
    );
    const board = el("section", { class: "card" }, el("h3", {}, "🏆 Classificação"), el("div", { class: "table-wrap", style: "margin-top:10px" }, table));

    body.append(
      el("div", { class: "split" },
        el("div", {}, qrCard, el("div", { style: "height:14px" }), playersCard),
        el("div", {}, menu, el("div", { style: "height:14px" }), board)
      )
    );
  }

  return wrap;
}
