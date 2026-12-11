// Mode online: masa panen (matang -> eksklusif pemilik -> bebas -> kualitas turun -> layu) dan pencurian.
// Murni logika tanpa grafis dan tanpa jaringan, supaya bisa dites dan dipakai server.
import { ONLINE, type DefenseDef } from '../data';
import type { CropState, Plot } from '../core/state';

export type DefenseId = DefenseDef['id'];
export type Defense = Partial<Record<DefenseId, boolean>>;

export interface StealRules {
  allowSteal: boolean;
  exclusiveMin: number;
}

/** Hasil panen dasar satu tanaman di mode online. */
export function baseYield(cropId: string): number {
  return Math.max(1, Math.floor(ONLINE.yields[cropId] ?? 1));
}

/** Tandai tanaman yang baru matang (dipanggil server setelah proses malam). */
export function markRipe(c: CropState, now: number): void {
  if (c.withered || c.stage < 4 || c.ripeAt !== undefined) return;
  c.ripeAt = now;
  c.ripeDays = 0;
  c.left = baseYield(c.id);
}

/**
 * Proses malam untuk tanaman matang yang belum dipanen. Dipanggil SEBELUM tanaman baru ditandai matang.
 * Mengembalikan kunci petak yang berubah (kualitas turun / layu).
 */
export function ageRipe(plots: Record<string, Plot>): string[] {
  const changed: string[] = [];
  const r = ONLINE.ripe;
  for (const [k, p] of Object.entries(plots)) {
    const c = p.crop;
    if (!c || c.withered || c.ripeAt === undefined) continue;
    c.ripeDays = (c.ripeDays ?? 0) + 1;
    if (c.ripeDays >= r.witherDays) {
      c.withered = true;
      c.left = 0;
      changed.push(k);
    } else if (c.ripeDays === r.qualityDropDays) {
      c.left = Math.max(1, Math.floor((c.left ?? baseYield(c.id)) * r.qualityFactor));
      changed.push(k);
    }
  }
  return changed;
}

/** Proses semua tanaman satu malam: yang lama menua, yang baru matang ditandai. */
export function ripenAll(plots: Record<string, Plot>, now: number): string[] {
  const changed = ageRipe(plots);
  for (const p of Object.values(plots)) if (p.crop) markRipe(p.crop, now);
  return changed;
}

/** Sisa menit masa panen eksklusif pemilik (0 = sudah bebas). */
export function exclusiveLeftMs(c: CropState, rules: StealRules, now: number): number {
  if (c.ripeAt === undefined) return 0;
  return Math.max(0, c.ripeAt + rules.exclusiveMin * 60_000 - now);
}

/** Catatan pencurian harian. Disimpan per pemain; `day` = kunci hari game. */
export interface TheftLog {
  day: string;
  /** pencuri: berapa kali sukses mencuri dari tiap pemilik hari ini */
  byOwner: Record<string, number>;
  /** pemilik: berapa unit kebunnya dicuri hari ini */
  lost: number;
  lastStealAt: number;
}

export function freshLog(day: string, log?: TheftLog): TheftLog {
  if (log && log.day === day) return log;
  return { day, byOwner: {}, lost: 0, lastStealAt: log?.lastStealAt ?? 0 };
}

export interface StealCheck {
  now: number;
  rules: StealRules;
  crop: CropState | null | undefined;
  thiefId: string;
  ownerId: string | null;
  ownerJoinedAt: number;
  ownerDefense: Defense;
  thiefLog: TheftLog;
  ownerLog: TheftLog;
}

/** Batas unit yang boleh dicuri dari satu kebun per hari (pagar kuat menurunkannya). */
export function gardenCap(def: Defense): number {
  let cap = ONLINE.steal.perGardenDaily;
  for (const d of ONLINE.defense) if (def[d.id] && d.gardenCap !== undefined) cap = Math.min(cap, d.gardenCap);
  return cap;
}

/** Peluang gagal karena pertahanan kebun (dijumlah, dibatasi maxFailChance). */
export function failChance(def: Defense): number {
  let p = 0;
  for (const d of ONLINE.defense) if (def[d.id] && d.failChance) p += d.failChance;
  return Math.min(ONLINE.steal.maxFailChance, p);
}

/** Cek apakah boleh mencoba mencuri. null = boleh, string = alasan ditolak. */
export function canSteal(c: StealCheck): string | null {
  const st = ONLINE.steal;
  if (!c.ownerId) return 'Kavling ini belum ada pemiliknya.';
  if (c.ownerId === c.thiefId) return null; // kebun sendiri: bukan mencuri
  const crop = c.crop;
  if (!crop || crop.withered || crop.stage < 4) return 'Belum ada yang siap panen di sini.';
  const left = exclusiveLeftMs(crop, c.rules, c.now);
  if (left > 0) return `Masa panen pemilik: ${Math.ceil(left / 60_000)} menit lagi.`;
  if (!c.rules.allowSteal) return 'Pencurian dimatikan di room ini.';
  if (c.now - c.ownerJoinedAt < st.newPlayerImmunityMs) return 'Kebun pemain baru dilindungi selama 1 jam pertama.';
  if ((crop.left ?? 1) <= 1) return 'Sisakan untuk pemiliknya. Tanaman ini tinggal satu.';
  const cd = c.thiefLog.lastStealAt + st.cooldownMs - c.now;
  if (cd > 0) return `Tunggu ${Math.ceil(cd / 1000)} detik lagi.`;
  if ((c.thiefLog.byOwner[c.ownerId] ?? 0) >= st.perThiefPerGardenDaily) return 'Kamu sudah terlalu sering mengambil dari kebun ini hari ini.';
  if (c.ownerLog.lost >= gardenCap(c.ownerDefense)) return 'Kebun ini sudah dijaga ketat hari ini.';
  return null;
}

export type StealRoll = 'caught' | 'blocked' | 'success';

/**
 * Tentukan hasil percobaan mencuri. `ownerNear` = pemilik online dan dekat (tertangkap basah).
 * `rand` di [0,1) dari server.
 */
export function rollSteal(def: Defense, ownerNear: boolean, rand: number): StealRoll {
  if (ownerNear) return 'caught';
  return rand < failChance(def) ? 'blocked' : 'success';
}

/** Terapkan pencurian yang sukses: ambil 1 unit dan catat. */
export function applySteal(crop: CropState, thiefLog: TheftLog, ownerLog: TheftLog, ownerId: string, now: number): void {
  crop.left = Math.max(1, (crop.left ?? 1) - 1);
  thiefLog.byOwner[ownerId] = (thiefLog.byOwner[ownerId] ?? 0) + 1;
  thiefLog.lastStealAt = now;
  ownerLog.lost += 1;
}
