import { el, clear } from "../utils/dom.js";
import { connectAs, getSavedIdentity, clearIdentity, disconnect } from "../net/client.js";
import { questionText } from "../data/question-text.js";

// Ecrã do telemóvel: entrar com nome e responder aos jogos (excepto o mini-jogo 2D).
export function renderPhone(roomCode) {
  const wrap = el("div", { class: "game-shell" });
  const statusBar = el("div", { class: "notice" }, `A ligar a ${location.host}…`);
  const body = el("div", {});
  wrap.append(statusBar, body);

  const conn = connectAs("player", roomCode);
  const saved = getSavedIdentity();
  let state = null;
  let errorMsg = "";
  let formName = saved.name || "";

  conn.onStatus((s) => {
    statusBar.textContent = s.connected ? `🟢 ${s.text}` : `🔴 ${s.text}`;
  });
  conn.onWelcome(() => {
    if (saved.name && !state) submitJoin(saved.name);
    else paint();
  });
  conn.onState((s) => {
    state = s;
    errorMsg = "";
    paint();
  });
  conn.onError((msg) => {
    errorMsg = msg;
    paint();
  });

  function submitJoin(name) {
    formName = (name || "").trim();
    conn.send({ type: "join", name: formName, roomCode, token: getSavedIdentity().token });
    paint();
  }

  function paint() {
    clear(body);
    if (state?.me) return paintPlay();
    paintJoin();
  }

  function paintJoin() {
    body.append(
      el("div", { class: "card", style: "max-width:460px; margin:20px auto" },
        el("div", { class: "badge" }, `Sala ${roomCode}`),
        el("h2", { style: "margin:12px 0 6px" }, "Entrar na noite de jogos 🎄"),
        el("p", { class: "muted small" }, "Escreve o teu nome para apareceres no ecrã da televisão."),
        el("div", { class: "field", style: "margin-top:16px" },
          el("label", { for: "joinName" }, "Nome de utilizador"),
          el("input", { id: "joinName", class: "input", value: formName, placeholder: "O teu nome", maxlength: "26", autocomplete: "off" })
        ),
        errorMsg ? el("p", { class: "notice", style: "margin-top:10px" }, errorMsg) : null,
        el("button", { class: "btn btn-primary", style: "margin-top:14px; width:100%", onClick: () => submitJoin(body.querySelector("#joinName").value) }, "Entrar"),
        el("p", { class: "muted small", style: "margin-top:14px" }, "Ligado à rede local — sem internet e sem contas."),
        el("p", { class: "small", style: "margin-top:8px" }, "Não carrega? ", el("a", { href: "/api/info", target: "_blank" }, "Testar ligação ao servidor"))
      )
    );
    queueMicrotask(() => {
      const input = body.querySelector("#joinName");
      if (input) {
        input.focus();
        input.addEventListener("keydown", (e) => { if (e.key === "Enter") submitJoin(input.value); });
      }
    });
  }

  function paintPlay() {
    const me = state.me;
    const q = state.gameId ? questionText(state.gameId, state.questionIndex, state.revealed) : null;

    body.append(
      el("div", { class: "card", style: "max-width:640px; margin:12px auto" },
        el("div", { style: "display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap" },
          el("div", {},
            el("div", { class: "name", style: "font-weight:700; font-size:1.15rem" }, me.name,
              me.isHost ? el("span", { class: "badge", style: "margin-left:8px" }, "🎙️ Host") : null),
            el("div", { class: "muted small" }, `${me.total} pts • Sala ${state.roomCode}`)
          ),
          el("button", { class: "btn btn-ghost", onClick: () => { clearIdentity(); disconnect(); location.hash = "#home"; } }, "Sair")
        ),
        el("div", { style: "height:12px" })
      )
    );

    const main = el("div", { class: "card", style: "max-width:640px; margin:0 auto" });
    if (!q) {
      main.append(
        el("h3", {}, "À espera do host ⏳"),
        el("p", { class: "muted", style: "margin-top:8px" }, "O apresentador vai escolher o próximo jogo na televisão."),
        el("div", { style: "height:12px" }),
        el("div", { class: "list" }, ...state.players.map((p) =>
          el("div", { class: "list-item" },
            el("span", {}, p.name, p.isHost ? el("span", { class: "badge", style: "margin-left:8px" }, "🎙️ Host") : null),
            el("span", { class: "badge" }, p.connected ? "🟢" : "⚪")
          )
        ))
      );
    } else {
      main.append(
        el("div", { class: "q-label muted small" }, q.label + (state.gameId ? ` • ${state.game.name}` : "")),
        el("div", { class: "q-text", style: `margin-top:8px; font-size:${q.big ? "3rem" : "1.35rem"}` }, q.text)
      );
      if (q.list) {
        const ol = el("ol", { style: "columns:2; margin-top:12px" });
        q.list.forEach((it) => ol.append(el("li", {}, it)));
        main.append(ol);
      }

      const locked = state.hasAnswered || state.revealed;
      const answerBox = el("div", { style: "margin-top:16px" });

      if (state.hasAnswered) {
        const a = state.myAnswer;
        const desc = a.value !== undefined
          ? (typeof a.value === "boolean" ? (a.value ? "Verdadeiro" : "Falso") : `${String.fromCharCode(65 + Number(a.value))}`)
          : [a.title, a.artist, a.text].filter(Boolean).join(" — ") || "Enviada";
        answerBox.append(el("div", { class: "notice" }, `✅ Resposta enviada: ${desc}`));
      }

      if (state.revealed) {
        if (q.answer) answerBox.append(el("div", { class: "notice", style: "margin-top:10px" }, q.answer));
        const a = state.myAnswer;
        if (a) {
          const pts = a.points ?? a.award ?? 0;
          answerBox.append(el("div", { class: "badge", style: "margin-top:10px" },
            a.correct === true ? `✅ Correto — +${pts} pts` : a.correct === false ? `❌ Errado — 0 pts` : `Pontos atribuídos pelo host: ${pts} pts`
          ));
        }
      }

      if (!locked) {
        if (q.kind === "choice") {
          const opts = el("div", { class: "options" });
          q.options.forEach((o, i) => {
            opts.append(el("button", { class: "btn btn-secondary", onClick: () => conn.send({ type: "player:answer", value: i }) }, o));
          });
          answerBox.append(opts);
        } else if (q.kind === "boolean") {
          answerBox.append(
            el("div", { class: "options" },
              el("button", { class: "btn btn-secondary", onClick: () => conn.send({ type: "player:answer", value: true }) }, "☑️ Verdadeiro"),
              el("button", { class: "btn btn-secondary", onClick: () => conn.send({ type: "player:answer", value: false }) }, "❌ Falso")
            )
          );
        } else {
          const titleInput = q.kind === "title-artist" ? el("input", { class: "input", placeholder: "Título da música" }) : null;
          const artistInput = q.kind === "title-artist" ? el("input", { class: "input", placeholder: "Artista" }) : null;
          const textInput = q.kind !== "title-artist" ? el("input", { class: "input", placeholder: q.placeholder || "A tua resposta", maxlength: "140" }) : null;

          let bet = 0;
          let betLabel = null;
          if (q.kind === "final") {
            const available = Math.max(0, me.total);
            betLabel = el("div", { class: "muted small" }, `Aposta: ${bet} pts (saldo: ${available} pts)`);
            const row = el("div", { class: "controls-row" });
            [0, 5, 10, 15, 20].forEach((b) => {
              row.append(el("button", {
                class: "btn " + (b === 0 ? "btn-secondary" : ""),
                disabled: b > available,
                onClick: () => {
                  bet = b;
                  row.querySelectorAll("button").forEach((x, i) => x.classList.toggle("btn-secondary", [0, 5, 10, 15, 20][i] === b));
                  betLabel.textContent = `Aposta: ${bet} pts (saldo: ${available} pts)`;
                },
              }, String(b)));
            });
            answerBox.append(el("div", { class: "muted small", style: "margin-bottom:6px" }, "Escolhe a aposta antes de responder:"), row, el("div", { style: "height:8px" }), betLabel, el("div", { style: "height:8px" }));
          }

          const fields = el("div", { style: "display:grid; gap:8px" });
          if (titleInput) fields.append(titleInput, artistInput);
          if (textInput) fields.append(textInput);
          answerBox.append(fields);

          const submit = () => {
            const payload = q.kind === "title-artist"
              ? { title: titleInput.value, artist: artistInput.value }
              : q.kind === "final"
                ? { text: textInput.value, bet }
                : { text: textInput.value };
            if (!Object.values(payload).some((v) => String(v || "").trim())) return;
            conn.send({ type: "player:answer", ...payload });
          };
          answerBox.append(el("button", { class: "btn btn-primary", style: "margin-top:10px; width:100%", onClick: submit }, "Enviar resposta"));
          queueMicrotask(() => {
            const first = titleInput || textInput;
            first?.addEventListener("keydown", (e) => { if (e.key === "Enter") submit(); });
          });
        }
      }

      main.append(answerBox);
    }

    body.append(main);

    const board = el("div", { class: "card", style: "max-width:640px; margin:12px auto" },
      el("h3", {}, "🏆 Classificação"),
      el("div", { class: "list", style: "margin-top:10px" },
        ...state.leaderboard.map((p) => el("div", { class: "list-item" },
          el("span", {}, `${p.rank}. ${p.name}`, p.isHost ? el("span", { class: "badge", style: "margin-left:8px" }, "🎙️ Host") : null),
          el("strong", {}, `${p.total} pts`)
        ))
      )
    );
    body.append(board);
  }

  return wrap;
}
