import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const TOKEN_FILE = path.join(__dirname, "logs", "spotify.json");
const SCOPES = [
  "streaming",
  "user-read-playback-state",
  "user-modify-playback-state",
  "user-read-currently-playing",
].join(" ");

export const SPOTIFY_CONFIGURED = Boolean(process.env.SPOTIFY_CLIENT_ID && process.env.SPOTIFY_CLIENT_SECRET);
export const redirectUri = () =>
  process.env.SPOTIFY_REDIRECT_URI ||
  `http://${process.env.NGN_IP || "localhost"}:${process.env.PORT || 3000}/api/spotify/callback`;

let stateNonce = crypto.randomBytes(8).toString("hex");

function loadTokens() {
  try { return JSON.parse(fs.readFileSync(TOKEN_FILE, "utf8")); } catch { return null; }
}
function saveTokens(data) {
  fs.mkdirSync(path.dirname(TOKEN_FILE), { recursive: true });
  fs.writeFileSync(TOKEN_FILE, JSON.stringify({ ...data, savedAt: Date.now() }));
}

export function authUrl() {
  if (!SPOTIFY_CONFIGURED) return null;
  const p = new URLSearchParams({
    client_id: process.env.SPOTIFY_CLIENT_ID,
    response_type: "code",
    redirect_uri: redirectUri(),
    scope: SCOPES,
    state: stateNonce,
    show_dialog: "false",
  });
  return `https://accounts.spotify.com/authorize?${p}`;
}

export function verifyState(value) {
  return value === stateNonce;
}

async function postToken(body) {
  const basic = Buffer.from(`${process.env.SPOTIFY_CLIENT_ID}:${process.env.SPOTIFY_CLIENT_SECRET}`).toString("base64");
  const res = await fetch("https://accounts.spotify.com/api/token", {
    method: "POST",
    headers: {
      Authorization: `Basic ${basic}`,
      "Content-Type": "application/x-www-form-urlencoded",
    },
    body: new URLSearchParams(body),
  });
  if (!res.ok) throw new Error(`Spotify token HTTP ${res.status}: ${await res.text()}`);
  return res.json();
}

export async function exchangeCode(code) {
  const data = await postToken({
    grant_type: "authorization_code",
    code,
    redirect_uri: redirectUri(),
  });
  saveTokens(data);
  return data;
}

export async function getValidToken() {
  let t = loadTokens();
  if (!t?.access_token) return null;
  if (Date.now() < (t.savedAt || 0) + ((t.expires_in || 3600) - 120) * 1000) return t.access_token;
  if (!t.refresh_token) return null;
  try {
    const data = await postToken({ grant_type: "refresh_token", refresh_token: t.refresh_token });
    saveTokens({ ...t, ...data, refresh_token: data.refresh_token || t.refresh_token });
    return data.access_token;
  } catch {
    return null;
  }
}

export async function searchTracks(q) {
  const token = await getValidToken();
  if (!token) throw new Error("Spotify não autenticado");
  const url = `https://api.spotify.com/v1/search?${new URLSearchParams({ q, type: "track", limit: "12", market: "PT" })}`;
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Spotify search HTTP ${res.status}`);
  const data = await res.json();
  return (data.tracks?.items || []).filter(Boolean).map((t) => ({
    id: t.id,
    uri: t.uri,
    title: t.name,
    artist: t.artists?.map((a) => a.name).join(", ") || "",
    durationMs: t.duration_ms,
    albumImage: t.album?.images?.[2]?.url || t.album?.images?.[0]?.url || null,
  }));
}

export function spotifyStatus() {
  return { configured: SPOTIFY_CONFIGURED, authenticated: Boolean(loadTokens()?.access_token), redirectUri: redirectUri() };
}
