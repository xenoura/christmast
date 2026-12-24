const KEY = "natal-game-night-2026-v1";

const defaultState = () => ({
  players: [], // { id, name, scores: { [gameId]: number } }
  currentScreen: "home",
  activeGameId: null,
  catchBest: 0,
});

export function loadState() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return defaultState();
    const parsed = JSON.parse(raw);
    return { ...defaultState(), ...parsed };
  } catch {
    return defaultState();
  }
}

export function saveState(state) {
  localStorage.setItem(KEY, JSON.stringify(state));
}

export function resetState() {
  localStorage.removeItem(KEY);
  return defaultState();
}
