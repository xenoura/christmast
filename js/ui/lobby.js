import { el, clear } from "../utils/dom.js";
import { connectAs } from "../net/client.js";
import { questionText } from "../data/question-text.js";

// Ecrã do host (portátil/TV): QR, sala, jogadores, controlos e apresentação.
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
    banner.append(el("span", {}, `🎄 Sala ${s.roomCode} • ${s.hostScreens} ecrã(s) de host • ${s.players.length}/${s.maxPlayers} jogadores`));
    paint();
  });
  conn.onError((msg) => {
    clear(banner);
    banner.append(el("span", {}, `⚠️ ${msg}`));
  });

  async function refreshLogs() {
    try {
      const res = await fetch("/api/logs");
      const txt = await res.text();
      const pre = body.querySelector("#lobbyLogs");
      if (pre) {
        pre.textContent = txt || "(sem logs ainda)";
        pre.scrollTop = pre.scrollHeight;
      }
    } catch { /* servidor indisponível */ }
  }
  const logTimer = setInterval(refreshLogs, 1500);
  refreshLogs();

  const observer = new MutationObserver(() => {
    if (!document.body.contains(wrap)) {
      clearInterval(logTimer);
      observer.disconnect();
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });

  function paint() {
    if (!state) return;
    clear(body);

    const qrCard = el("section", { class: "card" },
      el("h3", {}, "📱 Entrar no jogo"),
      el("p", { class: "muted small" }, "Todos na mesma rede Wi-Fi lêem o QR ou abrem o link no telemóvel."),
      el("div", { style: "text-align:center; margin:12px 0" },
        el("img", { src: state.qrDataUrl, alt: "QR code para entrar na sala", style: "width:220px; max-width:100%; border-radius:12px; background:#fff; padding:8px;" })
      ),
      el("div", { class: "badge" }, `Sala: ${state.roomCode}`),
      el("p", { class: "small muted", style: "margin-top:10px; word-break:break-all" }, state.joinUrl),
      el("div", { class: "controls-row", style: "margin-top:10px" },
        el("button", { class: "btn btn-secondary", onClick: () => navigator.clipboard?.writeText(state.joinUrl) }, "Copiar link"),
        el("a", { class: "btn btn-ghost", href: "/logs", target: "_blank", rel: "noopener" }, "Ver logs em tempo real")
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
              el("div", { class: "sub" }, `${p.connected ? "🟢 Ligado" : "⚪ Desligado"} • ${p.total} pts${p.answered ? " • respondeu" : ""}`)
            ),
            el("button", { class: "btn btn-ghost", onClick: () => conn.send({ type: "host:kick", playerId: p.id }) }, "Remover")
          )
        );
      });
    }

    const playersCard = el("section", { class: "card" },
      el("h3", {}, "👥 Jogadores na sala"),
      el("div", { style: "height:10px" }),
      playerList,
      el("div", { class: "controls-row", style: "margin-top:12px" },
        el("button", { class: "btn btn-ghost", onClick: () => { if (confirm("Reiniciar a sala? Todos os jogadores e pontos serão removidos.")) conn.send({ type: "host:reset-room" }); } }, "Reiniciar sala")
      )
    );

    const gameButtons = el("div", { class: "controls-row" });
    state.games.forEach((g) => {
      gameButtons.append(
        el("button", {
          class: "btn " + (state.gameId === g.id ? "btn-secondary" : ""),
          onClick: () => conn.send({ type: "host:select-game", gameId: g.id }),
        }, `${g.num}. ${g.name.split(" ")[0]}`)
      );
    });

    const q = state.gameId ? questionText(state.gameId, state.questionIndex, state.revealed) : null;
    const presentation = el("div", { class: "question-box" });
    if (!q) {
      presentation.append(
        el("div", { class: "q-label" }, "Apresentação"),
        el("div", { class: "q-text" }, "Escolhe um jogo para começar."),
        el("p", { class: "muted", style: "margin-top:10px" }, "O ecrã da TV mostra a pergunta; os jogadores respondem no telemóvel.")
      );
    } else {
      presentation.append(
        el("div", { class: "q-label" }, q.label),
        el("div", { class: "q-text", style: q.big ? "font-size:clamp(2rem,5vw,4rem)" : "" }, q.text)
      );
      if (q.options?.length && state.gameId !== "music") {
        const opts = el("div", { class: "options", style: "margin-top:14px" });
        q.options.forEach((o) => opts.append(el("div", { class: "option" }, o)));
        presentation.append(opts);
      }
      if (q.list) {
        const ol = el("ol", { style: "columns:2; gap:24px; font-size:1.1rem; margin-top:12px" });
        q.list.forEach((it) => ol.append(el("li", {}, it)));
        presentation.append(ol);
      }
      if (q.answer) presentation.append(el("div", { class: "notice", style: "margin-top:14px" }, q.answer));
    }

    const controls = el("div", { class: "controls-row", style: "margin-top:12px" },
      el("button", { class: "btn", disabled: !state.gameId || state.questionIndex <= 0, onClick: () => conn.send({ type: "host:prev" }) }, "Anterior"),
      el("button", { class: "btn btn-secondary", disabled: !state.gameId || state.questionIndex >= state.rounds - 1, onClick: () => conn.send({ type: "host:next" }) }, "Seguinte"),
      el("button", { class: "btn btn-primary", disabled: !state.gameId, onClick: () => conn.send({ type: "host:reveal", value: !state.revealed }) }, state.revealed ? "Ocultar resposta" : "Revelar resposta"),
      el("button", { class: "btn btn-ghost", disabled: !state.gameId, onClick: () => { if (confirm("Limpar respostas e pontos deste jogo?")) conn.send({ type: "host:restart-game" }); } }, "Reiniciar jogo"),
      el("span", { class: "badge" }, `Respostas: ${state.answerCount}/${state.players.length}`)
    );

    const answersCard = el("section", { class: "card" });
    answersCard.append(el("h3", {}, "✍️ Respostas e pontuação"));
    if (!state.gameId) {
      answersCard.append(el("p", { class: "muted small", style: "margin-top:8px" }, "Sem jogo ativo."));
    } else if (state.gameId === "quiz" || state.gameId === "truefalse") {
      if (!state.revealed) {
        answersCard.append(el("p", { class: "muted small", style: "margin-top:8px" }, "Respostas ficam escondidas até revelares. Já responderam: " + state.answerCount));
      } else {
        const list = el("div", { class: "list" });
        (state.answers || []).forEach((a) => {
          const val = typeof a.value === "boolean" ? (a.value ? "Verdadeiro" : "Falso") : `${String.fromCharCode(65 + Number(a.value))}`;
          list.append(el("div", { class: "list-item" },
            el("div", {}, el("div", { class: "name" }, a.name), el("div", { class: "sub" }, `Resposta: ${val} • ${a.correct ? "✅ Certo" : "❌ Errado"}`)),
            el("span", { class: "pill" }, `${a.points} pts`)
          ));
        });
        answersCard.append(el("div", { style: "height:10px" }), list.length ? list : el("div", { class: "empty" }, "Ninguém respondeu."));
      }
    } else {
      // Jogos com resposta livre / aposta: host atribui pontos
      const list = el("div", { class: "list" });
      (state.answers || []).forEach((a) => {
        const isFinal = state.gameId === "final";
        const desc = isFinal
          ? `Aposta: ${a.bet} pts` + (a.text ? ` • "${a.text}"` : "")
          : [a.title, a.artist, a.text].filter(Boolean).join(" — ") || "Resposta enviada";
        const award = Number(a.award || 0);
        const bet = Number(a.bet || 0);
        const rowBtns = el("div", { class: "controls-row" });
        if (isFinal) {
          rowBtns.append(
            el("button", { class: "btn btn-secondary", onClick: () => conn.send({ type: "host:award", playerId: a.playerId, points: bet }) }, `Acertou (+${bet})`),
            el("button", { class: "btn btn-ghost", onClick: () => conn.send({ type: "host:award", playerId: a.playerId, points: -bet }) }, `Errou (-${bet})`)
          );
        } else {
          rowBtns.append(
            el("button", { class: "btn btn-secondary", onClick: () => conn.send({ type: "host:award", playerId: a.playerId, points: 10 }) }, "+10"),
            el("button", { class: "btn btn-ghost", onClick: () => conn.send({ type: "host:award", playerId: a.playerId, points: 5 }) }, "+5"),
            el("button", { class: "btn btn-ghost", onClick: () => conn.send({ type: "host:award", playerId: a.playerId, points: 0 }) }, "0")
          );
        }
        list.append(el("div", { class: "list-item" },
          el("div", {}, el("div", { class: "name" }, a.name), el("div", { class: "sub" }, desc)),
          el("div", {}, el("span", { class: "pill" }, `${award} pts`), rowBtns)
        ));
      });
      answersCard.append(el("div", { style: "height:10px" }), list.childNodes.length ? list : el("div", { class: "empty" }, "Ainda não há respostas."));
    }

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

    const logsPre = el("pre", {
      id: "lobbyLogs",
      style: "max-height:220px; overflow:auto; font-size:0.78rem; white-space:pre-wrap; background:rgba(0,0,0,0.25); padding:10px; border-radius:8px;",
    }, "A carregar logs…");
    const logsCard = el("section", { class: "card" },
      el("h3", {}, "📄 Logs do servidor (ao vivo)"),
      el("p", { class: "muted small", style: "margin:6px 0 10px" }, "Também disponíveis no terminal e em /api/logs"),
      logsPre
    );

    body.append(
      el("div", { class: "split" },
        el("div", {}, qrCard, el("div", { style: "height:14px" }), playersCard, el("div", { style: "height:14px" }), logsCard),
        el("div", {},
          el("div", { class: "card" },
            el("h3", {}, "🎮 Escolher jogo"),
            el("div", { style: "height:10px" }),
            gameButtons,
            el("div", { style: "height:14px" }),
            presentation,
            controls
          ),
          el("div", { style: "height:14px" }),
          answersCard,
          el("div", { style: "height:14px" }),
          el("section", { class: "card" }, el("h3", {}, "🏆 Classificação ao vivo"), el("div", { class: "table-wrap", style: "margin-top:10px" }, table))
        )
      )
    );
  }

  return wrap;
}
