import { el, clear } from "../utils/dom.js";
import { connectAs } from "../net/client.js";
import { GAMES } from "../data/games.js";
import { questionText } from "../data/question-text.js";
import { MEMORY_ITEMS } from "../data/memory.js";
import { MUSIC_SUGGESTIONS } from "../data/music.js";
import { mountMusicPanel } from "./music-panel.js";

// Página de um desafio (/game/<id>): cabeçalho, controlos, apresentação na TV e marcação do host.
// Está ligada ao servidor por WebSocket. Quiz e V/F corrigem sozinhos; os restantes são marcados pelo host
// depois da revelação. A pontuação é sempre recalculada no servidor.
const MEMORY_LIST_MS = 30000;
const OBSERVATION_MS = 30000;
const DRAW_GRACE_MS = 2000;
const AUTO_SCORE = new Set(["quiz", "truefalse"]);

export function renderGame(gameId) {
  const game = GAMES.find((g) => g.id === gameId);
  const wrap = el("div", { class: "game-shell game-page" });
  if (!game) {
    wrap.append(
      el("div", { class: "notice" }, "Jogo não encontrado."),
      el("a", { class: "btn", href: "#home" }, "⬅ Voltar ao início")
    );
    return wrap;
  }

  const banner = el("div", { class: "notice" }, "A ligar ao servidor local…");
  const salaLink = el("a", { class: "btn btn-ghost", href: "#lobby" }, "🎄 Ir para a sala");
  const presentation = el("div", {});
  const controls = el("div", {});
  const marking = el("div", {});
  const musicBox = gameId === "music" ? el("div", { class: "card", style: "margin-top:14px" }) : null;

  wrap.append(
    el("div", { class: "screen-header" },
      el("div", {},
        el("h2", {}, `Jogo ${game.num} — ${game.name}`),
        el("p", {}, `${game.duration} • Pontuação: ${game.points}`)
      ),
      el("div", { class: "controls-row" },
        el("a", { class: "btn", href: "#home" }, "⬅ Voltar ao início"),
        salaLink
      )
    ),
    banner,
    presentation,
    controls,
    marking
  );
  if (musicBox) wrap.append(musicBox);

  const conn = connectAs("host");
  if (musicBox) mountMusicPanel(musicBox, () => (state ? MUSIC_SUGGESTIONS[state.questionIndex] : null));
  let state = null;
  let selectSent = false;
  let memoryUntil = 0;
  let memoryTimer = null;
  let obsHidden = false;
  let obsEndsAt = 0;
  let drawEndsAt = 0;
  let drawKey = "";
  let drawTimer = null;
  let obsRang = false;
  let drawRang = false;
  const timeUpSound = new Audio("/assets/audio/sfx/time-up.wav");
  const ring = () => timeUpSound.play().catch(() => {});

  // Barra de espaço revela ou oculta as respostas (ou abre a galeria de desenhos), sem rato.
  const onSpace = (e) => {
    if (e.code !== "Space" || e.repeat) return;
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
    if (!state) return;
    e.preventDefault();
    if (gameId === "creativity") {
      const d = state.drawing;
      if (d.active && (state.allAnswered || Date.now() >= drawEndsAt + DRAW_GRACE_MS)) conn.send({ type: "host:show-drawings" });
      return;
    }
    if (state.revealed || state.allAnswered) conn.send({ type: "host:reveal", value: !state.revealed });
  };
  document.addEventListener("keydown", onSpace);

  conn.onState((s) => {
    state = s;
    clear(banner);
    banner.append(el("span", {}, `🎄 Sala ${s.roomCode} • ${s.connectedCount}/${s.players.length} ligados`));
    salaLink.setAttribute("href", `#lobby/${s.roomCode}`);
    if (s.gameId !== gameId && !selectSent) {
      selectSent = true;
      conn.send({ type: "host:select-game", gameId });
    }
    if (s.drawing?.active) {
      const key = `${s.drawing.round}:${s.drawing.endsAt}`;
      if (key !== drawKey) {
        drawKey = key;
        drawRang = false;
        drawEndsAt = Date.now() + (s.drawing.remainingMs || 0);
        // Repinta quando o tempo acabar, para ativar "Mostrar desenhos".
        clearTimeout(drawTimer);
        drawTimer = setTimeout(paint, (s.drawing.remainingMs || 0) + DRAW_GRACE_MS + 100);
      }
    }
    paint();
  });
  conn.onError((m) => {
    clear(banner);
    banner.append(el("span", {}, `⚠️ ${m}`));
  });

  // Relógios (memória, observação e desenho) atualizam só o número, sem repintar o ecrã.
  const clock = setInterval(() => {
    if (!wrap.isConnected) {
      if (Date.now() > created + 3000) {
        clearInterval(clock);
        document.removeEventListener("keydown", onSpace);
      }
      return;
    }
    const now = Date.now();
    const sec = (end) => String(Math.max(0, Math.ceil((end - now) / 1000)));
    if (obsEndsAt && now >= obsEndsAt && !obsRang) { obsRang = true; ring(); }
    if (drawEndsAt && now >= drawEndsAt && !drawRang) { drawRang = true; ring(); }
    const d = wrap.querySelector("[data-clock='draw']");
    if (d) d.textContent = sec(drawEndsAt);
    const o = wrap.querySelector("[data-clock='obs']");
    if (o) o.textContent = sec(obsEndsAt);
  }, 250);
  const created = Date.now();

  function paint() {
    if (!state) return;
    paintPresentation();
    paintControls();
    paintMarking();
  }

  // ---------- Apresentação na TV ----------
  function paintPresentation() {
    clear(presentation);
    const q = questionText(gameId, state.questionIndex, state.revealed);
    const box = el("div", { class: "question-box" });
    presentation.append(box);
    if (!q) {
      box.append(el("div", { class: "q-text" }, "Sem pergunta nesta posição."));
      return;
    }
    box.append(el("div", { class: "q-label" }, q.label));

    if (gameId === "creativity") {
      const d = state.drawing;
      box.append(el("div", { class: "q-text" }, q.text));
      if (d.active) {
        box.append(el("p", { class: "big-clock" }, "⏱ ", el("span", { "data-clock": "draw" }, "30")));
        box.append(el("p", { class: "muted small" }, `Desenhos enviados: ${d.drawingCount}/${d.connectedCount}`));
      } else if (d.shown) {
        box.append(el("p", { class: "muted" }, "Desenhos mostrados (galeria abaixo)."));
      } else {
        box.append(el("p", { class: "muted" }, "Inicia o desenho quando todos estiverem prontos."));
      }
      return;
    }

    if (gameId === "memory") {
      const showing = Date.now() < memoryUntil;
      if (showing) {
        box.append(memoryImage());
      } else {
        box.append(el("p", { class: "muted", style: "margin-top:10px" }, "Lista escondida. Os jogadores escrevem o que se lembram no telemóvel."));
      }
      if (state.revealed) box.append(el("div", { class: "notice", style: "margin-top:14px" }, q.answer));
      return;
    }

    box.append(el("div", { class: "q-text", style: q.big ? "font-size:clamp(2rem,5vw,4rem)" : "" }, q.text));
    if (gameId === "observation") {
      if (q.image && !obsHidden) {
        box.append(el("img", { src: q.image, alt: "Imagem do desafio de observação", style: "margin-top:12px; max-height:50vh; border-radius:10px;" }));
      } else if (!q.image) {
        box.append(el("p", { class: "muted", style: "margin-top:10px" }, "Sem imagem ligada. Ver assets/images/observation/CREDITS.md e js/data/observation.js."));
      } else {
        box.append(el("p", { class: "muted", style: "margin-top:10px" }, "Imagem escondida."));
      }
    }
    if (q.options?.length && gameId !== "music") {
      const opts = el("div", { class: "options", style: "margin-top:14px" });
      q.options.forEach((o) => opts.append(el("div", { class: "option" }, o)));
      box.append(opts);
    }
    if (q.answer) box.append(el("div", { class: "notice", style: "margin-top:14px" }, q.answer));
  }

  function memoryImage() {
    const fallback = el("ol", { style: "columns:2; gap:24px; font-size:1.2rem; margin-top:10px" },
      ...MEMORY_ITEMS.map((it) => el("li", {}, it)));
    const img = el("img", {
      src: "/assets/images/ui/memory-list.png",
      alt: "Lista de 15 itens para memorizar",
      style: "width:100%; max-width:900px; border-radius:12px; margin-top:12px",
    });
    img.addEventListener("error", () => img.replaceWith(fallback));
    return img;
  }

  // ---------- Controlos ----------
  function paintControls() {
    clear(controls);
    const idx = state.questionIndex;
    const nav = el("div", { class: "controls-row", style: "margin-top:12px" },
      el("button", { class: "btn", disabled: idx <= 0, onClick: () => conn.send({ type: "host:prev" }) }, "Anterior"),
      el("button", { class: "btn btn-secondary", disabled: idx >= state.rounds - 1, onClick: () => conn.send({ type: "host:next" }) }, "Seguinte")
    );
    const extra = el("div", { class: "controls-row", style: "margin-top:10px" });

    if (gameId === "creativity") {
      const d = state.drawing;
      const timeUp = Date.now() >= drawEndsAt + DRAW_GRACE_MS;
      const ready = state.allAnswered || (d.active && timeUp);
      extra.append(
        el("button", { class: "btn btn-primary", disabled: d.active, onClick: () => conn.send({ type: "host:start-drawing" }) }, "🎨 Iniciar desenho (30s)"),
        el("button", { class: "btn btn-secondary", disabled: !d.active || !ready, onClick: () => conn.send({ type: "host:show-drawings" }) }, "🖼️ Mostrar desenhos"),
        el("button", { class: "btn btn-ghost", disabled: !d.active || ready, onClick: () => { if (confirm("Mostrar os desenhos já, sem esperar?")) conn.send({ type: "host:show-drawings", force: true }); } }, "Forçar galeria"),
        el("span", { class: "badge" }, `Desenhos: ${d.drawingCount}/${d.connectedCount}`)
      );
    } else {
      extra.append(
        el("button", { class: "btn btn-primary", disabled: state.revealed || !state.allAnswered, onClick: () => conn.send({ type: "host:reveal", value: true }) }, "👁️ Revelar respostas"),
        el("button", { class: "btn btn-secondary", disabled: state.revealed || state.allAnswered, onClick: () => { if (confirm("Revelar sem todas as respostas? (alguém se desligou)")) conn.send({ type: "host:reveal", value: true, force: true }); } }, "⚠️ Forçar revelação"),
        el("button", { class: "btn", disabled: !state.revealed, onClick: () => conn.send({ type: "host:reveal", value: false }) }, "Ocultar respostas")
      );
      if (gameId === "memory") {
        extra.append(el("button", { class: "btn btn-secondary", onClick: () => {
          memoryUntil = Date.now() + MEMORY_LIST_MS;
          clearTimeout(memoryTimer);
          memoryTimer = setTimeout(paint, MEMORY_LIST_MS + 50);
          paint();
        } }, "🧠 Mostrar lista (30s)"));
      }
      if (gameId === "observation") {
        extra.append(
          el("button", { class: "btn btn-ghost", onClick: () => { obsHidden = !obsHidden; paint(); } }, obsHidden ? "Mostrar imagem" : "Esconder imagem"),
          el("button", { class: "btn btn-ghost", onClick: () => { obsEndsAt = Date.now() + OBSERVATION_MS; obsRang = false; } }, "⏱ Observação 30s"),
          el("span", { class: "big-clock" }, el("span", { "data-clock": "obs" }, "0"), " s")
        );
      }
      extra.append(el("button", { class: "btn btn-ghost", onClick: () => { if (confirm("Limpar respostas e pontos deste jogo?")) conn.send({ type: "host:restart-game" }); } }, "Reiniciar jogo"));
      extra.append(el("span", { class: "badge" }, `Respostas: ${state.answerCount}/${state.connectedCount}`));
    }
    controls.append(nav, extra);
  }

  // ---------- Marcação do host ----------
  function paintMarking() {
    clear(marking);
    if (gameId === "creativity") return paintGallery();

    const card = el("section", { class: "card", style: "margin-top:14px" }, el("h3", {}, "✍️ Respostas e pontuação"));
    if (!state.revealed) {
      card.append(el("p", { class: "muted small", style: "margin-top:8px" },
        `Respostas escondidas até revelares (${state.answerCount}/${state.connectedCount} enviadas).`));
      marking.append(card);
      return;
    }
    const byId = Object.fromEntries((state.answers || []).map((a) => [a.playerId, a]));
    const list = el("div", { class: "list" });
    state.players.forEach((p) => list.append(answerRow(p, byId[p.id] || null)));
    card.append(el("div", { style: "height:10px" }), list);
    marking.append(card);
  }

  function describe(a) {
    if (!a) return "Sem resposta";
    if (gameId === "quiz") return `Resposta: ${String.fromCharCode(65 + Number(a.value))} • ${a.correct ? "✅ Certo" : "❌ Errado"}`;
    if (gameId === "truefalse") return `Resposta: ${a.value ? "Verdadeiro" : "Falso"} • ${a.correct ? "✅ Certo" : "❌ Errado"}`;
    if (gameId === "music") return [a.title, a.artist].filter(Boolean).join(" — ") || "Sem texto";
    if (gameId === "final") return `Aposta: ${a.bet} pts${a.text ? ` • "${a.text}"` : ""}`;
    return a.text || "Sem texto";
  }

  function answerRow(p, a) {
    const pts = a ? Number(a.points ?? a.award ?? 0) : 0;
    const info = el("div", {}, el("div", { class: "name" }, p.name), el("div", { class: "sub" }, describe(a)));
    const right = el("div", {}, el("span", { class: "pill" }, `${pts} pts`));

    if (AUTO_SCORE.has(gameId)) return el("div", { class: "list-item" }, info, right);
    if (!a) return el("div", { class: "list-item" }, info, right);

    const pid = p.id;
    const award = (points) => conn.send({ type: "host:award", playerId: pid, points });

    if (gameId === "memory") {
      const input = el("input", { class: "input", type: "number", min: "0", max: "15", value: String(pts), style: "width:90px" });
      right.append(el("div", { class: "controls-row" },
        input,
        el("button", { class: "btn btn-secondary", onClick: () => award(Number(input.value)) }, "Guardar")
      ));
    } else if (gameId === "music") {
      right.append(el("div", { class: "controls-row" },
        ...[0, 5, 10].map((v) => el("button", { class: pts === v ? "btn btn-secondary" : "btn btn-ghost", onClick: () => award(v) }, `${v}`))
      ));
    } else if (gameId === "final") {
      const bet = Number(a.bet || 0);
      right.append(el("div", { class: "controls-row" },
        el("button", { class: "btn btn-secondary", onClick: () => award(bet) }, `Acertou (+${bet})`),
        el("button", { class: "btn btn-ghost", onClick: () => award(-bet) }, `Errou (-${bet})`)
      ));
    } else {
      // movies, observation: certo/errado → 10/0
      right.append(el("div", { class: "controls-row" },
        el("button", { class: pts === 10 ? "btn btn-secondary" : "btn btn-ghost", onClick: () => conn.send({ type: "host:award", playerId: pid, correct: true }) }, "✅ Certo"),
        el("button", { class: pts === 0 ? "btn btn-secondary" : "btn btn-ghost", onClick: () => conn.send({ type: "host:award", playerId: pid, correct: false }) }, "❌ Errado")
      ));
    }
    return el("div", { class: "list-item" }, info, right);
  }

  function paintGallery() {
    const card = el("section", { class: "card", style: "margin-top:14px" }, el("h3", {}, "🖼️ Galeria de desenhos"));
    const d = state.drawing;
    if (!d.shown) {
      card.append(el("p", { class: "muted small", style: "margin-top:8px" },
        `Desenhos: ${d.drawingCount}/${d.connectedCount}. Mostra a galeria quando estiverem todos prontos ou o tempo acabar.`));
      marking.append(card);
      return;
    }
    const names = Object.fromEntries(state.players.map((p) => [p.id, p.name]));
    const entries = Object.entries(d.drawings || {});
    if (!entries.length) {
      card.append(el("p", { class: "muted", style: "margin-top:8px" }, "Ninguém enviou desenho nesta ronda."));
    } else {
      const grid = el("div", { class: "gallery" });
      entries.forEach(([pid, url]) => {
        const cur = d.awards?.[pid];
        grid.append(el("figure", { class: "gallery-item" },
          el("img", { src: url, alt: `Desenho de ${names[pid] || "—"}` }),
          el("figcaption", {}, `${names[pid] || "—"} • ${cur != null ? `${cur} pts` : "por marcar"}`),
          el("div", { class: "controls-row" },
            ...[10, 5, 0].map((v) => el("button", {
              class: cur === v ? "btn btn-secondary" : "btn btn-ghost",
              onClick: () => conn.send({ type: "host:award-drawing", playerId: pid, points: v }),
            }, `${v}`))
          )
        ));
      });
      card.append(grid);
    }
    marking.append(card);
  }

  return wrap;
}
