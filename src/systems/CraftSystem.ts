// Mesin pengolah, meja kerja, efek masakan, dan upgrade alat (logika murni, client & server).
import { BALANCE, CRAFT, ITEMS, MACHINE_BY_ID, type BuffId, type MachineRecipe, type ToolUpgrade } from '../data';
import type { GameState, MachineState } from '../core/state';
import { addItem, canFit, countItem } from './InventorySystem';
import { pay } from './HouseSystem';
import { perk } from './ProgressSystem';

/** Menit absolut sejak awal game (urut walau melewati tengah malam: menit hari bisa > 1440). */
export function absMinute(s: Pick<GameState, "year" | "season" | "day" | "minute">): number {
  const D = BALANCE.daysPerSeason;
  const day = (s.year - 1) * 4 * D + s.season * D + (s.day - 1);
  return day * 1440 + s.minute;
}

// ---------- bahan "apa saja" ----------
const ANY: Record<string, (id: string) => boolean> = {
  wild_any: (id) => id.startsWith('wild_'),
};

export function haveCount(s: GameState, key: string): number {
  const f = ANY[key];
  if (!f) return countItem(s, key);
  return s.inventory.reduce((n, sl) => n + (sl && f(sl.id) ? sl.qty : 0), 0);
}

/** Ambil bahan (kunci bisa "_any"). Panggil hanya setelah haveAll benar. */
function take(s: GameState, need: Record<string, number>): void {
  for (const [key, q] of Object.entries(need)) {
    let left = q;
    const f = ANY[key] ?? ((id: string) => id === key);
    // pakai yang paling murah dulu untuk bahan "apa saja"
    const order = s.inventory.map((sl, i) => ({ sl, i })).filter((x) => x.sl && f(x.sl.id)).sort((a, b) => (ITEMS[a.sl!.id]?.sellPrice ?? 0) - (ITEMS[b.sl!.id]?.sellPrice ?? 0));
    for (const { sl, i } of order) {
      if (left <= 0) break;
      const n = Math.min(left, sl!.qty);
      sl!.qty -= n;
      left -= n;
      if (sl!.qty <= 0) s.inventory[i] = null;
    }
  }
}

export const haveAll = (s: GameState, need: Record<string, number>) => Object.entries(need).every(([k, q]) => haveCount(s, k) >= q);

export function needText(need: Record<string, number>): string {
  return Object.entries(need)
    .map(([k, q]) => `${q} ${k === 'wild_any' ? 'tanaman liar' : (ITEMS[k]?.name ?? k)}`)
    .join(', ');
}

// ---------- mesin ----------
export const machines = (s: GameState): MachineState[] => (s.machines ??= []);

export function buildMachine(s: GameState, id: string): string | null {
  const def = MACHINE_BY_ID[id];
  if (!def) return 'Mesin tidak dikenal.';
  if (machines(s).filter((m) => m.id === id).length >= CRAFT.maxPerMachine) return `Maksimal ${CRAFT.maxPerMachine} ${def.name}.`;
  const err = pay(s, 0, def.cost);
  if (err) return err;
  machines(s).push({ id, out: null, readyAt: 0 });
  return null;
}

export function startMachine(s: GameState, k: number, r: number): string | null {
  const m = machines(s)[k];
  if (!m) return 'Mesin tidak ada.';
  if (m.out) return 'Mesin masih bekerja.';
  const rec: MachineRecipe | undefined = MACHINE_BY_ID[m.id]?.recipes[r];
  if (!rec) return 'Resep tidak dikenal.';
  if (!haveAll(s, rec.in)) return `Butuh ${needText(rec.in)}.`;
  take(s, rec.in);
  m.out = rec.out;
  m.readyAt = absMinute(s) + rec.minutes;
  return null;
}

export const machineReady = (s: GameState, m: MachineState) => !!m.out && absMinute(s) >= m.readyAt;

export function collectMachine(s: GameState, k: number): string | null {
  const m = machines(s)[k];
  if (!m?.out) return 'Mesin kosong.';
  if (!machineReady(s, m)) return 'Belum selesai.';
  if (!canFit(s, m.out, 1)) return 'Tas penuh!';
  addItem(s, m.out, 1);
  m.out = null;
  m.readyAt = 0;
  return null;
}

// ---------- meja kerja ----------
export function craft(s: GameState, id: string): string | null {
  const r = CRAFT.workbench.find((x) => x.id === id);
  if (!r) return 'Resep tidak dikenal.';
  if (!haveAll(s, r.need)) return `Butuh ${needText(r.need)}.`;
  if (!canFit(s, r.out, r.qty)) return 'Tas penuh!';
  take(s, r.need);
  addItem(s, r.out, r.qty);
  return null;
}

// ---------- efek masakan ----------
export function addBuff(s: GameState, id: BuffId, minutes: number): void {
  const now = absMinute(s);
  const b = (s.buffs ??= {});
  b[id] = Math.max(b[id] ?? 0, now) + minutes;
}

export function hasBuff(s: GameState, id: BuffId): boolean {
  return (s.buffs?.[id] ?? 0) > absMinute(s);
}

export function activeBuffs(s: GameState): { id: BuffId; left: number }[] {
  const now = absMinute(s);
  return Object.entries(s.buffs ?? {})
    .filter(([, t]) => t > now)
    .map(([id, t]) => ({ id: id as BuffId, left: t - now }));
}

/** Efek tidak berlaku lagi setelah tidur (hari baru). */
export function clearBuffs(s: GameState): void {
  s.buffs = {};
}

// ---------- upgrade alat ----------
export const toolLv = (s: GameState, tool: string): number => s.toolLv?.[tool] ?? 1;

export function toolDef(s: GameState, tool: string): ToolUpgrade | null {
  const lv = toolLv(s, tool);
  return CRAFT.toolUpgrades[tool]?.find((u) => u.lv === lv) ?? null;
}

export function nextTool(s: GameState, tool: string): ToolUpgrade | null {
  return CRAFT.toolUpgrades[tool]?.find((u) => u.lv === toolLv(s, tool) + 1) ?? null;
}

/** Upgrade berantai: harus urut dari level sebelumnya, bayar uang + batangan. */
export function upgradeTool(s: GameState, tool: string): string | null {
  const nx = nextTool(s, tool);
  if (!nx) return 'Alat ini sudah level tertinggi.';
  const err = pay(s, nx.price, { [nx.bar]: nx.qty });
  if (err) return err;
  s.toolLv = { ...(s.toolLv ?? {}), [tool]: nx.lv };
  return null;
}

/** Energi alat setelah upgrade & efek masakan. */
export function toolEnergy(s: GameState, tool: string, base: number): number {
  const up = toolDef(s, tool);
  let e = up?.energy ?? base;
  if (hasBuff(s, 'hemat')) e -= 1;
  if ((tool === 'hoe' || tool === 'can') && perk(s, 'bertani', 5)) e -= 1;
  if (tool === 'pickaxe' && perk(s, 'menambang', 5)) e -= 1;
  return Math.max(0, e);
}

export function canCapacity(s: GameState, base: number): number {
  return toolDef(s, 'can')?.capacity ?? base;
}

export function axePower(s: GameState): number {
  return toolDef(s, 'axe')?.power ?? 1;
}
