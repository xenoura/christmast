import { el, clear } from "../utils/dom.js";
import { connectAs } from "../net/client.js";

// Ecrã final para a TV: pódio com os 3 primeiros e a classificação completa.
export function renderPodium() {
  const wrap = el("div", { class: "game-shell" });
  const banner = el("div", { class: "notice" }, "A ligar ao servidor local…");
  const body = el("div", {});
  const salaLink = el("a", { class: "btn btn-ghost", href: "#lobby" }, "🎄 Voltar à sala");
  wrap.append(
    el("div", { class: "screen-header" },
      el("div", {}, el("h2", {}, "🏆 Pódio final"), el("p", {}, "Os 3 primeiros e a classificação completa.")),
      el("div", { class: "controls-row" }, el("a", { class: "btn", href: "#home" }, "⬅ Voltar ao início"), salaLink)
    ),
    banner,
    body
  );

  const conn = connectAs("host");
  conn.onState((s) => {
    clear(banner);
    banner.append(el("span", {}, `🎄 Sala ${s.roomCode} • ${s.connectedCount}/${s.players.length} ligados`));
    salaLink.setAttribute("href", `#lobby/${s.roomCode}`);
    clear(body);

    const top = s.leaderboard.slice(0, 3);
    const slot = (rank, medal, height) => {
      const p = top[rank - 1];
      return el("div", { class: "podium-slot", style: `flex:1; text-align:center` },
        el("div", { style: "font-size:2.4rem" }, medal),
        el("div", { style: "font-weight:700; font-size:1.3rem; margin:6px 0" }, p ? p.name : "—"),
        el("div", { class: "score-big" }, p ? `${p.total} pts` : ""),
        el("div", {
          style: `margin-top:10px; height:${height}px; border-radius:12px 12px 0 0; background:rgba(47,179,109,${rank === 1 ? 0.9 : 0.55})`,
        })
      );
    };
    body.append(
      el("section", { class: "card", style: "margin-top:14px" },
        el("div", { style: "display:flex; align-items:flex-end; gap:16px; padding:10px" },
          slot(2, "🥈", 140),
          slot(1, "🥇", 200),
          slot(3, "🥉", 100)
        )
      ),
      el("section", { class: "card", style: "margin-top:14px" },
        el("h3", {}, "Classificação completa"),
        el("div", { class: "table-wrap", style: "margin-top:10px" },
          el("table", {},
            el("thead", {}, el("tr", {}, el("th", {}, "#"), el("th", {}, "Jogador"), el("th", {}, "Total"))),
            el("tbody", {},
              ...s.leaderboard.map((p) => el("tr", {},
                el("td", {}, String(p.rank)),
                el("td", {}, p.name, p.isHost ? el("span", { class: "badge", style: "margin-left:8px" }, "🎙️ Host") : null),
                el("td", { class: "score-big" }, `${p.total} pts`)
              ))
            )
          )
        )
      )
    );
  });
  conn.onError((m) => { clear(banner); banner.append(el("span", {}, `⚠️ ${m}`)); });
  return wrap;
}
