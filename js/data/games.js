export const GAMES = [
  { id: "quiz", num: 1, name: "Quiz de conhecimentos gerais", duration: "25 min", type: "Quiz", players: "Todos", points: "10 por resposta certa" },
  { id: "movies", num: 2, name: "Adivinha o filme pelos emojis", duration: "20 min", type: "Adivinhas", players: "Todos", points: "10 por resposta certa" },
  { id: "memory", num: 3, name: "Desafio de memória", duration: "20 min", type: "Memória", players: "Todos", points: "1 por item (máx. 15)" },
  { id: "music", num: 4, name: "Adivinha a música", duration: "25 min", type: "Música", players: "Todos", points: "5 título + 5 artista" },
  { id: "truefalse", num: 5, name: "Verdadeiro ou falso", duration: "20 min", type: "Quiz", players: "Todos", points: "10 por resposta certa" },
  { id: "creativity", num: 6, name: "Desafio de criatividade", duration: "20 min", type: "Criatividade", players: "Todos", points: "10 / 5 / 0" },
  { id: "observation", num: 7, name: "Desafio de observação", duration: "20 min", type: "Observação", players: "Todos", points: "10 por resposta certa" },
  { id: "final", num: 8, name: "Grande final", duration: "25 min", type: "Final", players: "Top 2 (ou todos se 2)", points: "Apostas até 20" },
];

export function getGameById(id) {
  return GAMES.find((g) => g.id === id) || null;
}
