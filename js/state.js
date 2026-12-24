import { loadState, saveState, resetState } from "./storage.js";

let state = loadState();
const listeners = new Set();

export function getState() {
  return state;
}

export function setState(patch) {
  state = { ...state, ...patch };
  saveState(state);
  listeners.forEach((fn) => fn(state));
}

export function updateState(mutator) {
  const draft = structuredClone(state);
  mutator(draft);
  state = draft;
  saveState(state);
  listeners.forEach((fn) => fn(state));
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function hardReset() {
  state = resetState();
  listeners.forEach((fn) => fn(state));
}

export function uid() {
  return Math.random().toString(36).slice(2, 10);
}

export function ensurePlayerScoreShape(player) {
  if (!player.scores || typeof player.scores !== "object") player.scores = {};
  return player;
}

export function totalScore(player) {
  const scores = player?.scores || {};
  return Object.values(scores).reduce((sum, n) => sum + (Number(n) || 0), 0);
}
