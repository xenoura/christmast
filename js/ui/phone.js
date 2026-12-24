import { el, clear } from "../utils/dom.js";
import { connectAs, getSavedIdentity, clearIdentity, disconnect } from "../net/client.js";
import { questionText } from "../data/question-text.js";

const PALETTE = ["#111111", "#e04b4b", "#2fb36d", "#3b82f6", "#f2c14e"];
const CANVAS_W = 600;
const CANVAS_H = 400;

// Ecrã do telemóvel: entrar com nome e responder a cada jogo.
// Antes da revelação o jogador só vê "Resposta enviada ✅", sem indicação de certo/errado.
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

  // Estado do desenho: sobrevive às repintagens feitas quando a sala muda.
  const pad = { key: "", deadline: 0, sketch: null, submitted: false, canvas: null, color: PALETTE[0], width: 6 };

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

  // Relógio do desenho: atualiza o número e envia automaticamente quando chega a zero.
  const created = Date.now();
  const tick = setInterval(() => {
    // Quando se sai deste ecrã, o relógio para sozinho.
    if (!wrap.isConnected && Date.now() - created > 3000) return clearInterval(tick);
    if (!pad.canvas?.isConnected) return;
    const left = secondsLeft();
    const clock = document.querySelector("[data-draw-clock]");
    if (clock) clock.textContent = String(left);
    if (left === 0 && state?.drawing?.active && !pad.submitted && !state.drawing.submitted) sendSketch();
  }, 250);

  function secondsLeft() {
    return Math.max(0, Math.ceil((pad.deadline - Date.now()) / 1000));
  }

  function sendSketch() {
    if (pad.submitted || !pad.canvas) return;
    pad.submitted = true;
    pad.sketch = pad.canvas.toDataURL("image/png");
    conn.send({ type: "player:drawing", dataUrl: pad.sketch });
  }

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

  function describeMine(a) {
    if (!a) return "—";
    if (a.value !== undefined) {
      if (typeof a.value === "boolean") return a.value ? "Verdadeiro" : "Falso";
      return String.fromCharCode(65 + Number(a.value));
    }
    return [a.title, a.artist, a.text].filter(Boolean).join(" — ") || "Enviada";
  }

  function drawingPad(s) {
    const d = s.drawing;
    const box = el("div", { class: "drawing-box" });

    if (!d.active) {
      box.append(el("p", { class: "muted" }, d.shown ? "Desenhos mostrados na TV." : "Espera que o host inicie o desenho."));
      return box;
    }
    const key = `${d.round}:${d.endsAt}`;
    if (pad.key !== key) {
      pad.key = key;
      pad.deadline = Date.now() + (d.remainingMs || 0);
      pad.sketch = null;
      pad.submitted = false;
    }
    if (d.submitted || pad.submitted) {
      box.append(el("div", { class: "notice" }, "✅ Desenho enviado. Espera pelos outros."));
      return box;
    }

    const canvas = el("canvas", { class: "draw-canvas", width: String(CANVAS_W), height: String(CANVAS_H) });
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
    if (pad.sketch) {
      const img = new Image();
      img.onload = () => ctx.drawImage(img, 0, 0);
      img.src = pad.sketch;
    }
    pad.canvas = canvas;

    let drawingNow = false;
    const pos = (e) => {
      const r = canvas.getBoundingClientRect();
      return [((e.clientX - r.left) * CANVAS_W) / r.width, ((e.clientY - r.top) * CANVAS_H) / r.height];
    };
    canvas.addEventListener("pointerdown", (e) => {
      drawingNow = true;
      canvas.setPointerCapture(e.pointerId);
      const [x, y] = pos(e);
      ctx.strokeStyle = pad.color;
      ctx.lineWidth = pad.width;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.beginPath();
      ctx.moveTo(x, y);
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!drawingNow) return;
      const [x, y] = pos(e);
      ctx.lineTo(x, y);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(x, y);
    });
    const endStroke = () => {
      if (!drawingNow) return;
      drawingNow = false;
      pad.sketch = canvas.toDataURL("image/png");
    };
    canvas.addEventListener("pointerup", endStroke);
    canvas.addEventListener("pointercancel", endStroke);

    const swatches = el("div", { class: "palette" },
      ...PALETTE.map((c) => el("button", {
        class: "swatch" + (pad.color === c ? " active" : ""),
        style: `background:${c}`,
        "aria-label": `Cor ${c}`,
        onClick: () => { pad.color = c; pad.width = 6; paint(); },
      }))
    );

    box.append(
      el("div", { class: "muted small" }, "Tempo restante: ", el("span", { class: "timer", "data-draw-clock": "" }, String(secondsLeft())), " s"),
      canvas,
      swatches,
      el("div", { class: "controls-row", style: "margin-top:10px" },
        el("button", { class: "btn btn-ghost", onClick: () => {
          ctx.fillStyle = "#ffffff";
          ctx.fillRect(0, 0, CANVAS_W, CANVAS_H);
          pad.sketch = null;
        } }, "Limpar"),
        el("button", { class: "btn", onClick: () => { pad.color = "#ffffff"; pad.width = 26; paint(); } }, "Borracha"),
        el("button", { class: "btn btn-primary", onClick: () => sendSketch() }, "📤 Enviar desenho")
      ),
      el("p", { class: "muted small", style: "margin-top:8px" }, "Envio automático quando o tempo acabar.")
    );
    return box;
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
      // A lista de memória só aparece na TV: os jogadores escrevem de cabeça.
      if (q.list && state.gameId !== "memory") {
        const ol = el("ol", { style: "columns:2; margin-top:12px" });
        q.list.forEach((it) => ol.append(el("li", {}, it)));
        main.append(ol);
      }

      const locked = state.hasAnswered || state.revealed;
      const answerBox = el("div", { style: "margin-top:16px" });

      if (state.hasAnswered) {
        answerBox.append(el("div", { class: "notice" },
          state.revealed ? `✅ Resposta enviada: ${describeMine(state.myAnswer)}` : "✅ Resposta enviada"));
      }

      if (state.revealed) {
        if (q.answer) answerBox.append(el("div", { class: "notice", style: "margin-top:10px" }, q.answer));
        const a = state.myAnswer;
        if (a) {
          const pts = a.points ?? a.award ?? 0;
          answerBox.append(el("div", { class: "badge", style: "margin-top:10px" },
            a.correct === true ? `✅ Correto — +${pts} pts` : a.correct === false ? `❌ Errado — ${pts} pts` : `Pontos: ${pts}`
          ));
        }
      }

      if (q.kind === "drawing") {
        answerBox.append(drawingPad(state));
      } else if (!locked) {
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
          const memory = state.gameId === "memory";
          const textInput = q.kind !== "title-artist"
            ? el("input", { class: "input", placeholder: q.placeholder || "A tua resposta", ...(memory ? {} : { maxlength: "140" }) })
            : null;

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
