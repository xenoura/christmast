import { ensurePlayerScoreShape, totalScore } from "../state.js";

export function getPlayerTotal(player) {
  return totalScore(player);
}

export function setGameScore(stateDraft, playerId, gameId, points) {
  const p = stateDraft.players.find((x) => x.id === playerId);
  if (!p) return;
  ensurePlayerScoreShape(p);
  p.scores[gameId] = Math.max(0, Number(points) || 0);
}

export function addGameScore(stateDraft, playerId, gameId, delta) {
  const p = stateDraft.players.find((x) => x.id === playerId);
  if (!p) return;
  ensurePlayerScoreShape(p);
  const prev = Number(p.scores[gameId] || 0);
  p.scores[gameId] = prev + (Number(delta) || 0);
}

export function rankedPlayers(players) {
  return [...players].sort((a, b) => getPlayerTotal(b) - getPlayerTotal(a));
}
