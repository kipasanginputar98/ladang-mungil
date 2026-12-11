// Skill & perk, quest harian, papan permintaan warga (logika murni, client & server).
import { eventSellMult, eventXpMult } from './EventSystem';
import { CROP_BY_ID, EVENTS, ITEMS, PROGRESS, SEASONS, type AchievementDef, type QuestType, type SkillId } from '../data';
import type { GameState, QuestState } from '../core/state';
import { countItem } from './InventorySystem';

// ---------- skill ----------
export function xpOf(s: GameState, k: SkillId): number {
  return s.xp?.[k] ?? 0;
}

export function levelOf(xp: number): number {
  let lv = 1;
  PROGRESS.levels.forEach((need, i) => {
    if (xp >= need) lv = i + 1;
  });
  return lv;
}

export const skillLv = (s: GameState, k: SkillId) => levelOf(xpOf(s, k));
export const perk = (s: GameState, k: SkillId, lv: 5 | 10) => skillLv(s, k) >= lv;

/** Tambah XP; kembalikan level baru kalau naik level (untuk pemberitahuan). */
export function gainXp(s: GameState, k: SkillId, n: number): number | null {
  const before = skillLv(s, k);
  s.xp = { ...(s.xp ?? {}), [k]: xpOf(s, k) + Math.round(n * eventXpMult(s, k)) };
  const after = skillLv(s, k);
  if (after > before) checkAch(s);
  return after > before ? after : null;
}

/** XP untuk naik ke level berikutnya (null kalau maksimal). */
export function nextLevelXp(s: GameState, k: SkillId): number | null {
  const lv = skillLv(s, k);
  return PROGRESS.levels[lv] ?? null;
}

/** Pengali harga jual dari perk level 10. */
export function sellMult(s: GameState, id: string): number {
  const def = ITEMS[id];
  if (!def) return 1;
  let m = eventSellMult(s, def.kind);
  if (def.kind === 'crop' && perk(s, 'bertani', 10)) m *= 1.1;
  if (def.kind === 'fish' && perk(s, 'memancing', 10)) m *= 1.1;
  if (def.kind === 'ore' && perk(s, 'menambang', 10)) m *= 1.1;
  if (def.kind === 'product' && perk(s, 'beternak', 10)) m *= 1.1;
  return m;
}

/** Harga jual satuan setelah perk (dibulatkan). */
export const unitPrice = (s: GameState, id: string) => Math.round((ITEMS[id]?.sellPrice ?? 0) * sellMult(s, id));

// ---------- quest harian ----------
/** Angka acak deterministik dari benih dunia + hari (semua perangkat/ server dapat hasil sama). */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const dayKeyOf = (s: GameState) => `${s.year}-${s.season}-${s.day}`;

/** Quest & permintaan hari ini (dibuat ulang otomatis kalau hari berganti). */
export function quests(s: GameState): QuestState {
  const key = dayKeyOf(s);
  if (s.quests?.day === key) return s.quests;
  const r = rng((s.seed ?? 1) * 31 + s.year * 997 + s.season * 101 + s.day * 13 + [...(s.region ?? 'main')].reduce((a, ch) => a * 7 + ch.charCodeAt(0), 0));
  const pool = [...PROGRESS.quests.pool];
  const list = [];
  for (let i = 0; i < PROGRESS.quests.perDay && pool.length; i++) {
    const q = pool.splice(Math.floor(r() * pool.length), 1)[0];
    const n = Math.round(q.n[0] + r() * (q.n[1] - q.n[0]));
    const reward = Math.max(10, Math.round((n * q.reward) / 10) * 10);
    list.push({ type: q.type, n, progress: 0, reward, claimed: false });
  }
  const season = SEASONS[s.season]?.id;
  const reqPool = PROGRESS.quests.requests.filter((x) => !x.item.startsWith('crop_') || (CROP_BY_ID[x.item.slice(5)]?.seasons as string[] | undefined)?.includes(season));
  const requests = [];
  for (let i = 0; i < PROGRESS.quests.requestsPerDay && reqPool.length; i++) {
    const q = reqPool.splice(Math.floor(r() * reqPool.length), 1)[0];
    const n = Math.round(q.n[0] + r() * (q.n[1] - q.n[0]));
    requests.push({ item: q.item, n, reward: Math.round((reqValue(q.item) * n * PROGRESS.quests.requestBonus) / 10) * 10, done: false });
  }
  s.quests = { day: key, list, requests };
  return s.quests;
}

function reqValue(item: string): number {
  if (item === 'fish_any') return 60;
  if (item === 'wild_any') return 25;
  return ITEMS[item]?.sellPrice ?? 0;
}

export function questLabel(type: string, n: number): string {
  const q = PROGRESS.quests.pool.find((x) => x.type === type);
  return (q?.label ?? type).replace('{n}', String(n));
}

export function requestLabel(item: string): string {
  if (item === 'fish_any') return 'ikan apa saja';
  if (item === 'wild_any') return 'tanaman liar apa saja';
  return ITEMS[item]?.name ?? item;
}

/** Catat kemajuan quest (dipanggil dari panen, ikan, tambang, ternak, jual, tebang). */
export function track(s: GameState, type: QuestType, n = 1): void {
  const qs = quests(s);
  for (const q of qs.list) if (q.type === type && !q.claimed) q.progress = Math.min(q.n, q.progress + n);
  if (type !== 'earn' && type !== 'chop') bump(s, type, n);
  checkAch(s);
}

// ---------- pencapaian ----------
function bump(s: GameState, stat: string, n: number): void {
  s.ach ??= { done: [], c: {} };
  s.ach.c[stat] = (s.ach.c[stat] ?? 0) + n;
}

export function achValue(s: GameState, a: AchievementDef): number {
  switch (a.stat) {
    case 'earned':
      return s.stats.earned;
    case 'species':
      return Object.values(s.fishing?.book ?? {}).filter((e) => e.n > 0).length;
    case 'skill':
      return Math.max(...PROGRESS.skills.map((k) => skillLv(s, k.id)));
    default:
      return s.ach?.c[a.stat] ?? 0;
  }
}

/** Buka pencapaian yang syaratnya terpenuhi (hadiah langsung masuk). Kembalikan yang baru. */
export function checkAch(s: GameState): AchievementDef[] {
  const done = new Set(s.ach?.done ?? []);
  const fresh = EVENTS.achievements.filter((a) => !done.has(a.id) && achValue(s, a) >= a.n);
  if (!fresh.length) return fresh;
  s.ach ??= { done: [], c: {} };
  for (const a of fresh) {
    s.ach.done.push(a.id);
    s.gold += a.reward;
  }
  return fresh;
}

export const achCount = (s: GameState) => s.ach?.done.length ?? 0;

export function claimQuest(s: GameState, i: number): string | null {
  const q = quests(s).list[i];
  if (!q) return 'Quest tidak ada.';
  if (q.claimed) return 'Hadiahnya sudah diambil.';
  if (q.progress < q.n) return 'Belum selesai.';
  q.claimed = true;
  s.gold += q.reward;
  bump(s, 'quests', 1);
  checkAch(s);
  return null;
}

const matches = (key: string, id: string) => (key === 'fish_any' ? id.startsWith('fish_') : key === 'wild_any' ? id.startsWith('wild_') : id === key);

export function haveForRequest(s: GameState, key: string): number {
  if (key !== 'fish_any' && key !== 'wild_any') return countItem(s, key);
  return s.inventory.reduce((n, sl) => n + (sl && matches(key, sl.id) ? sl.qty : 0), 0);
}

/** Serahkan barang untuk permintaan warga (langsung dibayar). */
export function deliver(s: GameState, i: number): string | null {
  const rq = quests(s).requests[i];
  if (!rq) return 'Permintaan tidak ada.';
  if (rq.done) return 'Permintaan ini sudah dipenuhi.';
  if (haveForRequest(s, rq.item) < rq.n) return `Butuh ${rq.n} ${requestLabel(rq.item)}.`;
  let left = rq.n;
  // ikan/tanaman liar: serahkan yang termurah dulu
  const order = s.inventory.map((sl, k) => ({ sl, k })).filter((x) => x.sl && matches(rq.item, x.sl.id)).sort((a, b) => (ITEMS[a.sl!.id]?.sellPrice ?? 0) - (ITEMS[b.sl!.id]?.sellPrice ?? 0));
  for (const { sl, k } of order) {
    if (left <= 0) break;
    const take = Math.min(left, sl!.qty);
    sl!.qty -= take;
    left -= take;
    if (sl!.qty <= 0) s.inventory[k] = null;
  }
  rq.done = true;
  s.gold += rq.reward;
  bump(s, 'requests', 1);
  checkAch(s);
  return null;
}

export const nearBoard = (tx: number, ty: number) => {
  const b = PROGRESS.quests.board;
  return Math.abs(tx - b.x) <= 2 && Math.abs(ty - b.y) <= 2;
};
export const isBoard = (tx: number, ty: number) => tx === PROGRESS.quests.board.x && ty === PROGRESS.quests.board.y;
