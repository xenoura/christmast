import { QUIZ_QUESTIONS } from "./quiz.js";
import { TRUE_FALSE_QUESTIONS } from "./true-false.js";
import { MOVIE_EMOJI_QUESTIONS } from "./movies.js";
import { MEMORY_ITEMS } from "./memory.js";
import { MUSIC_SUGGESTIONS } from "./music.js";
import { CREATIVITY_PROMPTS } from "./creativity.js";
import { OBSERVATION_CHALLENGES } from "./observation.js";
import { FINAL_QUESTIONS, FINAL_TIEBREAKER } from "./final.js";

// Texto para apresentar no TV e no telemóvel, por jogo e pergunta.
export function questionText(gameId, index, revealed = false) {
  switch (gameId) {
    case "quiz": {
      const q = QUIZ_QUESTIONS[index];
      if (!q) return null;
      return {
        label: `Pergunta ${index + 1} de ${QUIZ_QUESTIONS.length}`,
        text: q.q,
        options: q.options.map((o, i) => `${String.fromCharCode(65 + i)}) ${o}`),
        answer: revealed ? `Resposta: ${String.fromCharCode(65 + q.answer)}) ${q.options[q.answer]}` : null,
        kind: "choice",
        choices: ["A", "B", "C"],
      };
    }
    case "truefalse": {
      const q = TRUE_FALSE_QUESTIONS[index];
      if (!q) return null;
      return {
        label: `Afirmação ${index + 1} de ${TRUE_FALSE_QUESTIONS.length}`,
        text: q.statement,
        options: ["Verdadeiro", "Falso"],
        answer: revealed ? `Resposta: ${q.answer ? "Verdadeiro" : "Falso"}` : null,
        kind: "boolean",
      };
    }
    case "movies": {
      const q = MOVIE_EMOJI_QUESTIONS[index];
      if (!q) return null;
      return {
        label: `Filme ${index + 1} de ${MOVIE_EMOJI_QUESTIONS.length}`,
        text: q.emojis,
        big: true,
        answer: revealed ? `Resposta: ${q.answer}` : null,
        kind: "text",
        placeholder: "Nome do filme",
      };
    }
    case "memory":
      return {
        label: "Desafio de memória (30s)",
        text: "Memoriza os 15 elementos e escreve os que te lembrares.",
        list: MEMORY_ITEMS, // o ecrã da TV mostra a lista; o telemóvel não a recebe (ver phone.js)
        answer: revealed ? `Lista completa: ${MEMORY_ITEMS.join(", ")}` : null,
        kind: "text",
        placeholder: "Escreve os elementos separados por vírgulas",
      };
    case "music": {
      const m = MUSIC_SUGGESTIONS[index];
      if (!m) return null;
      return {
        label: `Música ${index + 1} de ${MUSIC_SUGGESTIONS.length}`,
        text: "🎵 Reproduz o excerto e adivinha título e artista.",
        options: m.src ? [m.title, m.artist] : [],
        answer: revealed ? `Resposta: ${m.title} — ${m.artist}` : null,
        kind: "title-artist",
      };
    }
    case "creativity": {
      const p = CREATIVITY_PROMPTS[index];
      if (!p) return null;
      return {
        label: `Desenho ${index + 1} de ${CREATIVITY_PROMPTS.length} • 30 s`,
        text: `Desenha: ${p}`,
        answer: null,
        kind: "drawing",
      };
    }
    case "observation": {
      const c = OBSERVATION_CHALLENGES[index];
      if (!c) return null;
      return {
        label: `Observação ${index + 1} de ${OBSERVATION_CHALLENGES.length}`,
        text: c.prompt,
        image: c.image || null,
        answer: revealed ? `Resposta: ${c.answer}` : null,
        kind: "text",
        placeholder: "A tua resposta",
      };
    }
    case "final": {
      const q = index >= FINAL_QUESTIONS.length ? FINAL_TIEBREAKER : FINAL_QUESTIONS[index];
      return {
        label: index >= FINAL_QUESTIONS.length ? "Desempate" : `Final ${index + 1} de ${FINAL_QUESTIONS.length}`,
        text: q.q,
        answer: revealed ? `Resposta: ${q.a}` : null,
        kind: "final",
        placeholder: "A tua resposta",
      };
    }
    default:
      return null;
  }
}
