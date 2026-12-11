// Save/load ke localStorage dengan slot dan versi data (+ migrasi).
import { SAVE_SLOTS, SAVE_VERSION } from '../config';
import { newGameState, type GameState } from '../core/state';
import { MAP } from '../data';

const PREFIX = 'ladang-mungil:v';
const key = (slot: number) => `ladang-mungil:slot:${slot}`;

export interface SaveEnvelope {
  version: number;
  savedAt: number;
  meta: { day: number; season: number; year: number; gold: number };
  state: GameState;
}

/**
 * Migrasi: setiap fungsi mengubah data dari versi N ke N+1.
 * Contoh: kalau nanti SAVE_VERSION = 2, tambahkan `1: (s) => ({ ...s, fieldBaru: 0 })`.
 */
const MIGRATIONS: Record<number, (s: Record<string, unknown>) => Record<string, unknown>> = {
  // v1 -> v2: fitur beternak. Save lama mendapat kandang kosong level 1.
  1: (s) => ({ ...s, animals: [], pen: { level: 0, feed: 0 } }),
  // v2 -> v3: menambang. Save lama mendapat beliung level 1 di slot kosong pertama.
  2: (s) => {
    const inv = ((s.inventory as unknown[]) ?? []).slice();
    if (!inv.some((x) => (x as { id?: string } | null)?.id === 'pickaxe')) {
      const i = inv.findIndex((x) => !x);
      if (i >= 0) inv[i] = { id: 'pickaxe', qty: 1 };
    }
    return { ...s, inventory: inv, pickaxe: 1 };
  },
  // v3 -> v4: memancing + cuaca. Save lama mendapat joran di slot kosong pertama (data pancing diisi default).
  3: (s) => ({ ...s, inventory: giveTool(s.inventory as unknown[], 'rod') }),
  // v4 -> v5: rumah (gubuk) + kapak untuk kayu.
  4: (s) => ({ ...s, inventory: giveTool(s.inventory as unknown[], 'axe') }),
  // v5 -> v6: peta v4 (gua tambang besar, tunggul pindah). Ladang utama tidak bergeser; tambang & tunggul dibuat ulang.
  5: (s) => {
    const { mine: _m, woods: _w, ...rest } = s;
    const pl = (s.player as { x: number; y: number; facing: string } | undefined) ?? null;
    const sp = MAP.objects.playerSpawn;
    return { ...rest, player: pl ? { x: sp.x, y: sp.y, facing: 'down' } : pl, vehicles: s.vehicles ? { ...(s.vehicles as object), riding: null } : s.vehicles };
  },
};

/** Taruh alat di slot kosong pertama kalau belum punya. */
export function giveTool(inventory: unknown[], id: string): unknown[] {
  const inv = (inventory ?? []).slice();
  if (!inv.some((x) => (x as { id?: string } | null)?.id === id)) {
    const i = inv.findIndex((x) => !x);
    if (i >= 0) inv[i] = { id, qty: 1 };
  }
  return inv;
}

function migrate(env: SaveEnvelope): SaveEnvelope {
  let v = env.version ?? 1;
  let st = env.state as unknown as Record<string, unknown>;
  while (v < SAVE_VERSION) {
    const fn = MIGRATIONS[v];
    if (fn) st = fn(st);
    v++;
  }
  // isi field yang hilang dengan nilai default (aman untuk save lama)
  const merged = { ...newGameState(), ...(st as Partial<GameState>) } as GameState;
  return { ...env, version: SAVE_VERSION, state: merged };
}

function storage(): Storage | null {
  try {
    const s = window.localStorage;
    const t = PREFIX + 'test';
    s.setItem(t, '1');
    s.removeItem(t);
    return s;
  } catch {
    return null;
  }
}

export function saveGame(slot: number, state: GameState): boolean {
  const st = storage();
  if (!st) return false;
  const env: SaveEnvelope = {
    version: SAVE_VERSION,
    savedAt: Date.now(),
    meta: { day: state.day, season: state.season, year: state.year, gold: state.gold },
    state,
  };
  try {
    st.setItem(key(slot), JSON.stringify(env));
    st.setItem('ladang-mungil:lastSlot', String(slot));
    return true;
  } catch {
    return false;
  }
}

export function loadGame(slot: number): SaveEnvelope | null {
  const raw = storage()?.getItem(key(slot));
  if (!raw) return null;
  try {
    const env = JSON.parse(raw) as SaveEnvelope;
    if (env.version > SAVE_VERSION) return null; // save dari versi game yang lebih baru
    return migrate(env);
  } catch {
    return null;
  }
}

export function deleteGame(slot: number): void {
  storage()?.removeItem(key(slot));
}

export function listSlots(): (SaveEnvelope | null)[] {
  return Array.from({ length: SAVE_SLOTS }, (_, i) => loadGame(i));
}

export function lastSlot(): number {
  return Number(storage()?.getItem('ladang-mungil:lastSlot') ?? 0) || 0;
}
