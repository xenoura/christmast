import { el } from "../utils/dom.js";
import { getGameById } from "../data/games.js";
import { QUIZ_QUESTIONS } from "../data/quiz.js";
import { MOVIE_EMOJI_QUESTIONS } from "../data/movies.js";
import { MEMORY_ITEMS } from "../data/memory.js";
import { MUSIC_SUGGESTIONS } from "../data/music.js";
import { TRUE_FALSE_QUESTIONS } from "../data/true-false.js";
import { CREATIVITY_PROMPTS } from "../data/creativity.js";
import { OBSERVATION_CHALLENGES } from "../data/observation.js";
import { FINAL_QUESTIONS, FINAL_TIEBREAKER } from "../data/final.js";
import { createTimer } from "../utils/timer.js";

export function renderGame(gameId) {
  const game = getGameById(gameId);
  if (!game) return el("div", {}, el("p", {}, "Jogo não encontrado."));

  const wrap = el("div", { class: "game-placeholder" });
  wrap.append(
    el("div", { class: "screen-header" },
      el("div", {},
        el("h2", {}, `Jogo ${game.num} — ${game.name}`),
        el("p", {}, `${game.duration} • ${game.players} • Pontuação: ${game.points}`)
      ),
      el("button", { class: "btn", "data-goto": "games" }, "Voltar aos jogos")
    )
  );

  if (gameId === "quiz") wrap.append(renderQuiz());
  else if (gameId === "movies") wrap.append(renderMovies());
  else if (gameId === "memory") wrap.append(renderMemory());
  else if (gameId === "music") wrap.append(renderMusic());
  else if (gameId === "truefalse") wrap.append(renderTrueFalse());
  else if (gameId === "creativity") wrap.append(renderCreativity());
  else if (gameId === "observation") wrap.append(renderObservation());
  else if (gameId === "final") wrap.append(renderFinal());
  else wrap.append(el("div", { class: "empty" }, "Este jogo ainda não tem ecrã dedicado."));

  return wrap;
}

function navControls(onPrev, onNext, extra = null) {
  return el("div", { class: "controls-row" },
    el("button", { class: "btn", onClick: onPrev }, "Anterior"),
    el("button", { class: "btn btn-secondary", onClick: onNext }, "Seguinte"),
    extra
  );
}

function renderQuiz() {
  let i = 0;
  let reveal = false;
  const box = el("div", { class: "question-box" });
  const opts = el("div", { class: "options" });
  const meta = el("div", { class: "muted small" });
  const timerEl = el("span", { class: "timer" }, "15s");
  const timer = createTimer({ duration: 15, onTick: (r) => { timerEl.textContent = `${r}s`; }, onEnd: () => { reveal = true; paint(); } });

  function paint() {
    const q = QUIZ_QUESTIONS[i];
    box.innerHTML = "";
    opts.innerHTML = "";
    box.append(el("div", { class: "q-label" }, `Pergunta ${i + 1} de ${QUIZ_QUESTIONS.length}`), el("div", { class: "q-text" }, q.q));
    q.options.forEach((op, idx) => {
      const cls = "option" + (reveal && idx === q.answer ? " correct" : "");
      opts.append(el("div", { class: cls }, `${String.fromCharCode(65 + idx)}) ${op}`));
    });
    meta.textContent = reveal ? `Resposta: ${String.fromCharCode(65 + q.answer)}) ${q.options[q.answer]}` : "Mostra a pergunta, conta 15s e revela a resposta.";
  }
  paint();
  return el("div", { class: "game-shell" },
    el("div", { class: "hud" }, el("div", { class: "meta-pill" }, "Tempo: ", timerEl)),
    box, opts, meta,
    navControls(() => { i = (i - 1 + QUIZ_QUESTIONS.length) % QUIZ_QUESTIONS.length; reveal = false; timer.reset(15); paint(); },
               () => { i = (i + 1) % QUIZ_QUESTIONS.length; reveal = false; timer.reset(15); paint(); },
               el("div", { class: "controls-row" },
                 el("button", { class: "btn btn-primary", onClick: () => { timer.reset(15); timer.start(); } }, "Iniciar 15s"),
                 el("button", { class: "btn", onClick: () => { reveal = !reveal; paint(); } }, "Mostrar/ocultar resposta")
               ))
  );
}

function renderMovies() {
  let i = 0; let reveal = false;
  const box = el("div", { class: "question-box" });
  const answer = el("div", { class: "notice" });
  function paint() {
    const q = MOVIE_EMOJI_QUESTIONS[i];
    box.innerHTML = "";
    box.append(el("div", { class: "q-label" }, `Filme ${i + 1} de ${MOVIE_EMOJI_QUESTIONS.length}`), el("div", { class: "q-text", style: "font-size:clamp(2rem,5vw,4rem)" }, q.emojis));
    answer.textContent = reveal ? `Resposta: ${q.answer}` : "Resposta escondida (revela depois de todos responderem).";
  }
  paint();
  return el("div", { class: "game-shell" }, box, answer,
    navControls(() => { i = (i - 1 + MOVIE_EMOJI_QUESTIONS.length) % MOVIE_EMOJI_QUESTIONS.length; reveal = false; paint(); },
               () => { i = (i + 1) % MOVIE_EMOJI_QUESTIONS.length; reveal = false; paint(); },
               el("button", { class: "btn btn-primary", onClick: () => { reveal = !reveal; paint(); } }, "Revelar/ocultar")));
}

function renderMemory() {
  let showList = true;
  const timerEl = el("span", { class: "timer" }, "30s");
  const box = el("div", { class: "question-box" });
  const timer = createTimer({ duration: 30, onTick: (r) => { timerEl.textContent = `${r}s`; }, onEnd: () => { showList = false; paint(); } });
  function paint() {
    box.innerHTML = "";
    box.append(el("div", { class: "q-label" }, showList ? "Memoriza estes 15 itens (30s)" : "Lista escondida — escreve o máximo que te lembrares (60s)"));
    if (showList) {
      const ul = el("ol", { style: "columns:2; gap:24px; font-size:1.2rem; margin-top:10px" });
      MEMORY_ITEMS.forEach((it) => ul.append(el("li", {}, it)));
      box.append(ul);
    } else {
      box.append(el("p", { class: "muted", style: "margin-top:10px" }, "Quando terminar o tempo de resposta, mostra a lista para corrigir (1 ponto por item correto)."));
    }
  }
  paint();
  return el("div", { class: "game-shell" },
    el("div", { class: "hud" }, el("div", { class: "meta-pill" }, "Cronómetro: ", timerEl)),
    box,
    el("div", { class: "controls-row" },
      el("button", { class: "btn btn-primary", onClick: () => { showList = true; paint(); timer.reset(30); timer.start(); } }, "Mostrar lista (30s)"),
      el("button", { class: "btn", onClick: () => { showList = false; paint(); timer.reset(60); timer.start(); } }, "Esconder / Resposta (60s)"),
      el("button", { class: "btn btn-ghost", onClick: () => { showList = !showList; paint(); } }, "Alternar lista")
    )
  );
}

function renderMusic() {
  let i = 0; let reveal = false;
  const box = el("div", { class: "question-box" });
  const meta = el("div", { class: "notice" });
  function paint() {
    const m = MUSIC_SUGGESTIONS[i];
    box.innerHTML = "";
    box.append(
      el("div", { class: "q-label" }, `Música ${i + 1} de ${MUSIC_SUGGESTIONS.length}`),
      el("div", { class: "q-text" }, "🎵 Adivinha a música"),
      el("p", { class: "muted", style: "margin-top:10px" }, "Reproduz um excerto curto no portátil/TV. Pontos: 5 título + 5 artista.")
    );
    if (m.src) box.append(el("audio", { controls: "", src: m.src, style: "margin-top:12px; width:min(100%,520px);" }));
    else box.append(el("p", { class: "small muted", style: "margin-top:10px" }, "Sem ficheiro local ligado. Usa uma fonte disponível ou adiciona o áudio em assets/audio/music/."));
    meta.textContent = reveal ? `Resposta: ${m.title} — ${m.artist}` : "Resposta escondida.";
  }
  paint();
  return el("div", { class: "game-shell" }, box, meta,
    navControls(() => { i = (i - 1 + MUSIC_SUGGESTIONS.length) % MUSIC_SUGGESTIONS.length; reveal = false; paint(); },
               () => { i = (i + 1) % MUSIC_SUGGESTIONS.length; reveal = false; paint(); },
               el("button", { class: "btn btn-primary", onClick: () => { reveal = !reveal; paint(); } }, "Revelar/ocultar")));
}

function renderTrueFalse() {
  let i = 0; let reveal = false;
  const box = el("div", { class: "question-box" });
  const answer = el("div", { class: "notice" });
  function paint() {
    const q = TRUE_FALSE_QUESTIONS[i];
    box.innerHTML = "";
    box.append(el("div", { class: "q-label" }, `Afirmação ${i + 1} de ${TRUE_FALSE_QUESTIONS.length}`), el("div", { class: "q-text" }, q.statement));
    answer.textContent = reveal ? `Resposta: ${q.answer ? "Verdadeiro" : "Falso"}` : "Mostra a afirmação. Todos respondem ao mesmo tempo.";
  }
  paint();
  return el("div", { class: "game-shell" }, box, answer,
    navControls(() => { i = (i - 1 + TRUE_FALSE_QUESTIONS.length) % TRUE_FALSE_QUESTIONS.length; reveal = false; paint(); },
               () => { i = (i + 1) % TRUE_FALSE_QUESTIONS.length; reveal = false; paint(); },
               el("button", { class: "btn btn-primary", onClick: () => { reveal = !reveal; paint(); } }, "Revelar/ocultar")));
}

function renderCreativity() {
  let i = 0;
  const box = el("div", { class: "question-box" });
  function paint() {
    box.innerHTML = "";
    box.append(
      el("div", { class: "q-label" }, `Desafio ${i + 1} de ${CREATIVITY_PROMPTS.length}`),
      el("div", { class: "q-text" }, CREATIVITY_PROMPTS[i]),
      el("p", { class: "muted", style: "margin-top:10px" }, "1–2 min para preparar. Votação: 10 pts (melhor), 5 pts (2.º). Sem votar em si próprio.")
    );
  }
  paint();
  return el("div", { class: "game-shell" }, box,
    el("div", { class: "notice" }, "Sugestão: usa o cronómetro do telemóvel/portátil ou adiciona um timer aqui numa próxima iteração."),
    navControls(() => { i = (i - 1 + CREATIVITY_PROMPTS.length) % CREATIVITY_PROMPTS.length; paint(); },
               () => { i = (i + 1) % CREATIVITY_PROMPTS.length; paint(); }));
}

function renderObservation() {
  let i = 0; let reveal = false;
  const box = el("div", { class: "question-box" });
  const meta = el("div", { class: "notice" });
  function paint() {
    const c = OBSERVATION_CHALLENGES[i];
    box.innerHTML = "";
    box.append(el("div", { class: "q-label" }, `Desafio ${i + 1} de ${OBSERVATION_CHALLENGES.length}`), el("div", { class: "q-text" }, c.prompt));
    if (c.image) box.append(el("img", { src: c.image, alt: "Desafio de observação", style: "margin-top:12px; max-height:50vh; border-radius:10px;" }));
    else box.append(el("p", { class: "muted", style: "margin-top:10px" }, "Sem imagem ligada. Adiciona imagens em assets/images/observation/ e referencia em js/data/observation.js."));
    meta.textContent = reveal ? `Resposta: ${c.answer}` : "Resposta escondida.";
  }
  paint();
  return el("div", { class: "game-shell" }, box, meta,
    navControls(() => { i = (i - 1 + OBSERVATION_CHALLENGES.length) % OBSERVATION_CHALLENGES.length; reveal = false; paint(); },
               () => { i = (i + 1) % OBSERVATION_CHALLENGES.length; reveal = false; paint(); },
               el("button", { class: "btn btn-primary", onClick: () => { reveal = !reveal; paint(); } }, "Revelar/ocultar")));
}

function renderFinal() {
  let i = 0; let reveal = false; let showTie = false;
  const box = el("div", { class: "question-box" });
  const meta = el("div", { class: "notice" });
  function paint() {
    const q = showTie ? FINAL_TIEBREAKER : FINAL_QUESTIONS[i];
    box.innerHTML = "";
    box.append(
      el("div", { class: "q-label" }, showTie ? "Desempate" : `Final ${i + 1} de ${FINAL_QUESTIONS.length}`),
      el("div", { class: "q-text" }, q.q),
      el("p", { class: "muted", style: "margin-top:10px" }, showTie ? "Quem responder corretamente primeiro vence." : "Aposta 0/5/10/15/20 antes de responder. Acertou ganha, errou perde.")
    );
    meta.textContent = reveal ? `Resposta: ${q.a}` : "Resposta escondida.";
  }
  paint();
  return el("div", { class: "game-shell" }, box, meta,
    el("div", { class: "controls-row" },
      el("button", { class: "btn", onClick: () => { if (!showTie) i = (i - 1 + FINAL_QUESTIONS.length) % FINAL_QUESTIONS.length; reveal = false; paint(); } }, "Anterior"),
      el("button", { class: "btn btn-secondary", onClick: () => { if (!showTie) i = (i + 1) % FINAL_QUESTIONS.length; reveal = false; paint(); } }, "Seguinte"),
      el("button", { class: "btn btn-primary", onClick: () => { reveal = !reveal; paint(); } }, "Revelar/ocultar"),
      el("button", { class: "btn", onClick: () => { showTie = !showTie; reveal = false; paint(); } }, showTie ? "Voltar à final" : "Pergunta de desempate")
    )
  );
}
