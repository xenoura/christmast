// Gestor de desafios em Excel.
//   node scripts/desafios.mjs exportar   → cria desafios/desafios.xlsx a partir dos dados atuais
//   node scripts/desafios.mjs construir  → lê desafios/desafios.xlsx, valida e reescreve js/data/*.js
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import XLSX from "xlsx";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const XLSX_PATH = path.join(ROOT, "desafios", "desafios.xlsx");
const DATA = (f) => path.join(ROOT, "js", "data", f);
const LETTERS = ["A", "B", "C", "D"];
const MUSIC_DIR = path.join(ROOT, "assets", "audio", "music");
const OBS_DIR = path.join(ROOT, "assets", "images", "observation");

const LEIAME = [
  ["Gestor de desafios — Natal Game Night"],
  [""],
  ["Edita as folhas e depois corre:  npm run desafios:construir"],
  ["O comando valida os dados e reescreve js/data/. Se houver erros, nada é alterado."],
  [""],
  ["Quiz: uma pergunta por linha. Usa de 2 a 4 opções. 'resposta' é a letra certa (A, B, C ou D)."],
  ["Filmes: emojis e o nome do filme."],
  ["VerdadeiroFalso: resposta V ou F."],
  ["Musica: 'ficheiro' é o nome do .mp3 em assets/audio/music/ (ex.: 08-nova.mp3). Ordem = ordem das linhas."],
  ["Observacao: 'imagem' é o nome do ficheiro em assets/images/observation/ (ex.: 06.png)."],
  ["Memoria: exatamente 15 itens. Se os mudares, gera de novo assets/images/ui/memory-list.png."],
  ["Final: 'desempate' = sim só numa linha (a pergunta de desempate). As restantes ficam vazias."],
  ["Desenhos: um tema por linha. Cada tema é uma ronda."],
];

const SHEETS = {
  Quiz: ["pergunta", "opcao_a", "opcao_b", "opcao_c", "opcao_d", "resposta"],
  Filmes: ["emojis", "resposta"],
  VerdadeiroFalso: ["afirmacao", "resposta"],
  Musica: ["titulo", "artista", "ficheiro"],
  Observacao: ["imagem", "pergunta", "resposta"],
  Memoria: ["item"],
  Final: ["pergunta", "resposta", "desempate"],
  Desenhos: ["tema"],
};

const load = async (f) => import(pathToFileURL(DATA(f)).href + `?t=${Date.now()}`);

async function exportar() {
  const quiz = (await load("quiz.js")).QUIZ_QUESTIONS;
  const movies = (await load("movies.js")).MOVIE_EMOJI_QUESTIONS;
  const tf = (await load("true-false.js")).TRUE_FALSE_QUESTIONS;
  const music = (await load("music.js")).MUSIC_SUGGESTIONS;
  const obs = (await load("observation.js")).OBSERVATION_CHALLENGES;
  const memory = (await load("memory.js")).MEMORY_ITEMS;
  const fin = await load("final.js");
  const creat = (await load("creativity.js")).CREATIVITY_PROMPTS;

  const rows = {
    Quiz: quiz.map((x) => ({ pergunta: x.q, opcao_a: x.options[0] ?? "", opcao_b: x.options[1] ?? "", opcao_c: x.options[2] ?? "", opcao_d: x.options[3] ?? "", resposta: LETTERS[x.answer] })),
    Filmes: movies.map((x) => ({ emojis: x.emojis, resposta: x.answer })),
    VerdadeiroFalso: tf.map((x) => ({ afirmacao: x.statement, resposta: x.answer ? "V" : "F" })),
    Musica: music.map((x) => ({ titulo: x.title, artista: x.artist, ficheiro: x.src ? path.basename(x.src) : "" })),
    Observacao: obs.map((x) => ({ imagem: x.image ? path.basename(x.image) : "", pergunta: x.prompt, resposta: x.answer })),
    Memoria: memory.map((item) => ({ item })),
    Final: [...fin.FINAL_QUESTIONS.map((x) => ({ pergunta: x.q, resposta: x.a, desempate: "" })), { pergunta: fin.FINAL_TIEBREAKER.q, resposta: fin.FINAL_TIEBREAKER.a, desempate: "sim" }],
    Desenhos: creat.map((tema) => ({ tema })),
  };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(LEIAME), "LEIAME");
  for (const [name, headers] of Object.entries(SHEETS)) {
    const ws = XLSX.utils.json_to_sheet(rows[name], { header: headers });
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  fs.mkdirSync(path.dirname(XLSX_PATH), { recursive: true });
  XLSX.writeFile(wb, XLSX_PATH);
  console.log(`Folha criada: desafios/desafios.xlsx (${Object.keys(SHEETS).length} separadores)`);
}

function lerLinhas(wb, name) {
  const ws = wb.Sheets[name];
  if (!ws) throw new Error(`Falta o separador "${name}"`);
  return XLSX.utils.sheet_to_json(ws, { defval: "" }).map((r) => Object.fromEntries(Object.entries(r).map(([k, v]) => [k.trim(), typeof v === "string" ? v.trim() : v])));
}

const str = (s) => JSON.stringify(s);

function construir() {
  if (!fs.existsSync(XLSX_PATH)) throw new Error("Não existe desafios/desafios.xlsx. Corre antes: npm run desafios:exportar");
  const wb = XLSX.readFile(XLSX_PATH);
  const erros = [];
  const avisos = [];

  const quiz = lerLinhas(wb, "Quiz").filter((r) => r.pergunta).map((r, i) => {
    const options = ["opcao_a", "opcao_b", "opcao_c", "opcao_d"].map((k) => r[k]).filter(Boolean);
    const idx = LETTERS.indexOf(String(r.resposta).toUpperCase());
    if (options.length < 2) erros.push(`Quiz linha ${i + 2}: precisa de pelo menos 2 opções`);
    if (idx < 0 || idx >= options.length) erros.push(`Quiz linha ${i + 2}: 'resposta' tem de ser uma letra das opções preenchidas`);
    return { q: r.pergunta, options, answer: Math.max(idx, 0) };
  });

  const movies = lerLinhas(wb, "Filmes").filter((r) => r.emojis || r.resposta).map((r, i) => {
    if (!r.emojis || !r.resposta) erros.push(`Filmes linha ${i + 2}: falta emojis ou resposta`);
    return { emojis: r.emojis, answer: r.resposta };
  });

  const tf = lerLinhas(wb, "VerdadeiroFalso").filter((r) => r.afirmacao).map((r, i) => {
    const v = String(r.resposta).toUpperCase();
    if (v !== "V" && v !== "F") erros.push(`VerdadeiroFalso linha ${i + 2}: 'resposta' tem de ser V ou F`);
    return { statement: r.afirmacao, answer: v === "V" };
  });

  const music = lerLinhas(wb, "Musica").filter((r) => r.titulo).map((r, i) => {
    if (!r.artista) erros.push(`Musica linha ${i + 2}: falta o artista`);
    if (r.ficheiro && !fs.existsSync(path.join(MUSIC_DIR, r.ficheiro))) avisos.push(`Musica "${r.titulo}": falta o ficheiro assets/audio/music/${r.ficheiro}`);
    return { title: r.titulo, artist: r.artista, src: r.ficheiro ? `/assets/audio/music/${r.ficheiro}` : "" };
  });

  const obsRows = lerLinhas(wb, "Observacao").filter((r) => r.pergunta);
  const obs = obsRows.map((r, i) => {
    if (r.imagem && !fs.existsSync(path.join(OBS_DIR, r.imagem))) avisos.push(`Observação "${r.pergunta}": falta a imagem assets/images/observation/${r.imagem}`);
    return { prompt: r.pergunta, answer: r.resposta, image: r.imagem ? `/assets/images/observation/${r.imagem}` : "" };
  });

  const memory = lerLinhas(wb, "Memoria").map((r) => r.item).filter(Boolean);
  if (memory.length !== 15) erros.push(`Memória: são precisos exatamente 15 itens (tens ${memory.length})`);

  const finRows = lerLinhas(wb, "Final").filter((r) => r.pergunta);
  const tiebreak = finRows.filter((r) => String(r.desempate).toLowerCase() === "sim");
  if (tiebreak.length !== 1) erros.push(`Final: tem de haver exatamente uma linha com desempate = sim (tens ${tiebreak.length})`);
  const finalQs = finRows.filter((r) => String(r.desempate).toLowerCase() !== "sim").map((r) => ({ q: r.pergunta, a: r.resposta }));
  const tie = tiebreak[0] ? { q: tiebreak[0].pergunta, a: tiebreak[0].resposta } : null;

  const creat = lerLinhas(wb, "Desenhos").map((r) => r.tema).filter(Boolean);
  if (!creat.length) erros.push("Desenhos: falta pelo menos um tema");

  if (erros.length) {
    console.error("Não alterei nada. Corrige estes erros na folha:\n- " + erros.join("\n- "));
    process.exit(1);
  }

  const write = (file, header, body) => fs.writeFileSync(DATA(file), `${header}\n${body}\n`);
  const arr = (name, items, fmt) => `export const ${name} = [\n${items.map((x) => `  ${fmt(x)},`).join("\n")}\n];`;

  write("quiz.js", "", arr("QUIZ_QUESTIONS", quiz, (x) => `{ q: ${str(x.q)}, options: [${x.options.map(str).join(", ")}], answer: ${x.answer} }`));
  write("movies.js", "", arr("MOVIE_EMOJI_QUESTIONS", movies, (x) => `{ emojis: ${str(x.emojis)}, answer: ${str(x.answer)} }`));
  write("true-false.js", "", arr("TRUE_FALSE_QUESTIONS", tf, (x) => `{ statement: ${str(x.statement)}, answer: ${x.answer} }`));
  write("music.js", "// Ordem fixa: a faixa 1 é tocada primeiro. Gerado a partir de desafios/desafios.xlsx.", arr("MUSIC_SUGGESTIONS", music, (x) => `{ title: ${str(x.title)}, artist: ${str(x.artist)}, src: ${str(x.src)} }`));
  write("observation.js", "// Gerado a partir de desafios/desafios.xlsx.", arr("OBSERVATION_CHALLENGES", obs, (x) => `{ prompt: ${str(x.prompt)}, answer: ${str(x.answer)}, image: ${str(x.image)} }`));
  write("memory.js", "", arr("MEMORY_ITEMS", memory, str));
  write("final.js", "// Gerado a partir de desafios/desafios.xlsx.", `${arr("FINAL_QUESTIONS", finalQs, (x) => `{ q: ${str(x.q)}, a: ${str(x.a)} }`)}\n\nexport const FINAL_TIEBREAKER = {\n  q: ${str(tie.q)},\n  a: ${str(tie.a)},\n};`);
  write("creativity.js", "// Desenhos rápidos. Gerado a partir de desafios/desafios.xlsx.", arr("CREATIVITY_PROMPTS", creat, str));

  console.log(`Dados reescritos: ${quiz.length} quiz, ${movies.length} filmes, ${tf.length} V/F, ${music.length} músicas, ${obs.length} observação, ${memory.length} memória, ${finalQs.length}+1 final, ${creat.length} desenhos.`);
  avisos.forEach((a) => console.log("Aviso: " + a));
}

const cmd = process.argv[2];
if (cmd === "exportar") await exportar();
else if (cmd === "construir") construir();
else { console.log("Uso: node scripts/desafios.mjs exportar | construir"); process.exit(1); }
