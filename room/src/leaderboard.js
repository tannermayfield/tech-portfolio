// The hoop's leaderboards: the most baskets in Timed and Moving, the fastest Around the world. Shared by every
// visitor through two database functions (session-tv/supabase/migrations/*_hoop_leaderboard.sql); if those can't be
// reached (offline, or the migration not applied yet) the board falls back to the scores kept on this device.
// Names are three arcade initials.
import {SUPABASE} from './config.js';

export const BOARD_SIZE = 10;
const KEY = 'room-hoop-scores-v1';
// a few three-letter words nobody should see on a board (the database turns the same ones away)
const BLOCKED = new Set(['ASS', 'FUK', 'FUC', 'FCK', 'FKU', 'SHT', 'CUM', 'DIK', 'DIC', 'COK', 'KKK', 'NIG', 'NGR', 'FAG', 'TIT', 'SEX',
  'XXX', 'JIZ', 'VAG', 'HOE', 'NAZ', 'SUK', 'PUS', 'PIS', 'KYS', 'RAP', 'WTF', 'SUX', 'POO', 'PEE', 'ANL', 'CNT', 'KUM']);

// what a typed name becomes: letters only, upper case, at most three
export const cleanInitials = text => String(text ?? '').toUpperCase().replace(/[^A-Z]/g, '').slice(0, 3);
export const validInitials = text => /^[A-Z]{3}$/.test(text) && !BLOCKED.has(text);

export const fastest = mode => mode === 'world';
// does a beat b? more baskets, or less time; a tie goes to whoever got there first
export const beats = (mode, a, b) => (fastest(mode) ? a < b : a > b);

export function formatScore(mode, value) {
  if (!fastest(mode)) return `${value} ${value === 1 ? 'basket' : 'baskets'}`;
  const s = value / 1000, m = Math.floor(s / 60);
  return m ? `${m}:${(s - m * 60).toFixed(1).padStart(4, '0')}` : `${s.toFixed(1)} s`;
}

// would this score make the board as it stands?
export function qualifies(mode, value, entries, size = BOARD_SIZE) {
  if (!(value > 0)) return false;
  return entries.length < size || beats(mode, value, entries[size - 1].value);
}

function readLocal(storage) {
  try { return JSON.parse(storage?.getItem(KEY) ?? '{}') ?? {}; } catch { return {}; }
}
function rankLocal(mode, list) {
  return [...list].sort((a, b) => (a.value === b.value ? a.at - b.at : beats(mode, a.value, b.value) ? -1 : 1))
    .slice(0, BOARD_SIZE).map((e, i) => ({rank: i + 1, initials: e.initials, value: e.value}));
}

export function createLeaderboard({fetch: fetch_ = globalThis.fetch?.bind(globalThis), storage = globalThis.localStorage, config = SUPABASE, now = () => Date.now()} = {}) {
  const rpc = async (name, body) => {
    const response = await fetch_(`${config.url}/rest/v1/rpc/${name}`, {
      method: 'POST', headers: {apikey: config.key, 'Content-Type': 'application/json'}, body: JSON.stringify(body),
    });
    if (!response.ok) throw Object.assign(new Error(`leaderboard ${name}: ${response.status}`), {status: response.status, body: await response.text().catch(() => '')});
    return response.json();
  };
  const local = mode => rankLocal(mode, readLocal(storage)[mode] ?? []);
  const keepLocal = (mode, initials, value) => {
    const all = readLocal(storage);
    all[mode] = rankLocal(mode, [...(all[mode] ?? []).map(e => ({...e, at: e.at ?? 0})), {initials, value, at: now()}]).map(e => ({...e, at: e.at ?? now()}));
    try { storage?.setItem(KEY, JSON.stringify(all)); } catch { /* private browsing: the score just isn't kept */ }
  };

  return {
    // {entries: [{rank, initials, value}], shared}: the shared board, or this device's if it can't be reached
    async top(mode) {
      try {
        const rows = await rpc('hoop_leaderboard', {p_mode: mode, p_limit: BOARD_SIZE});
        return {entries: rows.map(r => ({rank: Number(r.rank), initials: r.initials, value: Number(r.value)})), shared: true};
      } catch {
        return {entries: local(mode), shared: false};
      }
    },
    // put a score on the board: {rank, shared}, or {error} if the database turned it away (a bad name, too many tries)
    async submit(mode, initials, value) {
      if (!validInitials(initials)) return {error: 'Pick three other letters.'};
      keepLocal(mode, initials, value);
      try {
        const rank = await rpc('submit_hoop_score', {p_mode: mode, p_initials: initials, p_value: Math.round(value)});
        return {rank: Number(rank), shared: true};
      } catch (error) {
        if (error.status === 400 || error.status === 429) return {error: /many/i.test(error.body) ? 'Too many scores just now; try again in a minute.' : 'That score could not be saved.'};
        const mine = local(mode).find(e => e.initials === initials && e.value === value);
        return {rank: mine?.rank ?? null, shared: false};
      }
    },
  };
}
