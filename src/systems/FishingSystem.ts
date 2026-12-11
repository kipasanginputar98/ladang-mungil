// Memancing. Fungsi murni: dipakai client (offline) dan server (online, authoritative).
// Alur: cast (server memilih ikan + waktu gigit) -> hook (cek waktu reaksi) -> reel (cek durasi minigame).
import { FISH, FISH_BY_ID, FISHING, ITEMS, MAP, SEASONS, type BaitDef, type BobberDef, type FishDef, type RodDef, type ZoneId } from '../data';
import { hasBuff } from './CraftSystem';
import { newFishing, type FishingState, type GameState } from '../core/state';
import { addItem, canFit, countItem, selectedSlot } from './InventorySystem';
import { timeSlot, weatherOf } from './WeatherSystem';
import { gainXp, perk, track } from './ProgressSystem';
import { PROGRESS } from '../data';

export type Rand = () => number;

export interface FishSession {
  /** id ikan, atau 'junk_<id>' untuk sampah. */
  catch: string;
  zone: ZoneId;
  tx: number;
  ty: number;
  castAt: number;
  biteAt: number;
  hookAt?: number;
}

export interface FishInfo {
  diff: number;
  move: FishDef['move'];
  rarity: string;
  bar: number;
}

export function fishing(s: GameState): FishingState {
  if (!s.fishing) s.fishing = newFishing();
  return s.fishing;
}

export function rodOf(s: GameState): RodDef {
  const lv = Math.max(1, Math.min(FISHING.rods.length, s.fishing?.rod ?? 1));
  return FISHING.rods[lv - 1];
}

export function baitDef(id: string | null | undefined): BaitDef | null {
  return FISHING.baits.find((b) => b.id === id) ?? null;
}
export function bobberDef(id: string | null | undefined): BobberDef | null {
  return FISHING.bobbers.find((b) => b.id === id) ?? null;
}

/** Zona air di petak ini (null = bukan air). */
export function zoneAt(tx: number, ty: number): ZoneId | null {
  const ch = MAP.ground[ty]?.[tx];
  if (ch !== '~' && ch !== 'W') return null;
  for (const z of MAP.objects.water) for (const r of z.rects) if (tx >= r.x && ty >= r.y && tx < r.x + r.w && ty < r.y + r.h) return z.id;
  return null;
}

export const ZONE_NAME: Record<ZoneId, string> = { danau: 'Danau', sungai: 'Sungai', laut: 'Laut', lautdalam: 'Laut dalam' };

/** Ikan yang bisa muncul di zona ini sekarang (musim, cuaca, jam). */
export function available(s: GameState, zone: ZoneId): FishDef[] {
  const season = SEASONS[s.season].id;
  const weather = weatherOf(s);
  const slot = timeSlot(s.minute);
  return FISH.filter(
    (f) =>
      f.habitat.includes(zone) &&
      (!f.seasons || f.seasons.includes(season)) &&
      (!f.weather || f.weather.includes(weather)) &&
      (!f.time || f.time.includes(slot)),
  );
}

/** Bobot tiap ikan (dipengaruhi kelangkaan, joran, dan umpan). */
export function weights(s: GameState, zone: ZoneId, bait: BaitDef | null): { f: FishDef; w: number }[] {
  const rod = rodOf(s);
  const baitRare = bait && (!bait.zones || bait.zones.includes(zone)) ? bait.rare : 1;
  return available(s, zone).map((f) => {
    let w = FISHING.rarityWeight[f.rarity];
    if (f.rarity !== 'umum') w *= rod.rare * baitRare * (hasBuff(s, 'hoki') ? 1.5 : 1);
    if (f.rarity === 'legenda' && bait?.legend) w *= bait.legend;
    return { f, w };
  });
}

/** Ukuran bilah tangkap minigame (0-1). */
export function barSize(s: GameState): number {
  return Math.min(0.7, rodOf(s).bar + (bobberDef(s.fishing?.bobber)?.bar ?? 0) + (perk(s, 'memancing', 5) ? 0.03 : 0));
}

/** Kesulitan efektif (pelampung berat menenangkan ikan). */
export function effDiff(s: GameState, f: FishDef): number {
  return Math.max(1, f.diff - (bobberDef(s.fishing?.bobber)?.calm ?? 0));
}

/** Durasi tercepat yang mungkin untuk menang minigame (bilah selalu di ikan). */
export function minReelMs(): number {
  const g = FISHING.minigame;
  return ((1 - g.start) / g.fill) * 1000;
}

type CastResult = { ok: false; msg: string } | { ok: true; session: FishSession; wait: number; zone: ZoneId };

/**
 * Lempar kail ke petak (tx,ty). `feet` = petak tempat pemain berdiri, `boat` = sedang naik perahu.
 * Energi dan umpan dipakai di sini. Ikan & waktu gigit dipilih sekarang (rahasia server saat online).
 */
export function castLine(s: GameState, tx: number, ty: number, feet: { x: number; y: number }, now: number, rand: Rand, boat = false): CastResult {
  if (selectedSlot(s)?.id !== 'rod') return { ok: false, msg: 'Pilih joran dulu.' };
  const zone = zoneAt(tx, ty);
  if (!zone) return { ok: false, msg: 'Lempar kail ke air.' };
  if (Math.abs(feet.x - tx) > 1 || Math.abs(feet.y - ty) > 1) return { ok: false, msg: 'Terlalu jauh dari air.' };
  if (zone === 'lautdalam' && !boat) return { ok: false, msg: 'Laut dalam hanya bisa dipancing dari perahu.' };
  const rod = rodOf(s);
  if (s.energy < rod.energy) return { ok: false, msg: 'Terlalu lelah... pulang dan tidur dulu.' };
  const st = fishing(s);
  let bait = baitDef(st.bait);
  if (bait && countItem(s, `bait_${bait.id}`) <= 0) {
    st.bait = null;
    bait = null;
  }
  s.energy -= rod.energy;
  if (bait) {
    const id = `bait_${bait.id}`;
    const i = s.inventory.findIndex((x) => x?.id === id);
    const sl = s.inventory[i]!;
    sl.qty -= 1;
    if (sl.qty <= 0) s.inventory[i] = null;
  }
  const list = weights(s, zone, bait);
  let pick = '';
  if (list.length === 0 || rand() < FISHING.junkChance) {
    pick = `junk_${FISHING.junk[Math.floor(rand() * FISHING.junk.length)].id}`;
  } else {
    const total = list.reduce((a, b) => a + b.w, 0);
    let r = rand() * total;
    pick = list[list.length - 1].f.id;
    for (const it of list) {
      r -= it.w;
      if (r <= 0) {
        pick = it.f.id;
        break;
      }
    }
  }
  const [a, b] = FISHING.biteMs;
  const wait = Math.round((a + rand() * (b - a)) * (bait?.wait ?? 1));
  return { ok: true, zone, wait, session: { catch: pick, zone, tx, ty, castAt: now, biteAt: now + wait } };
}

/** Tekan saat ikan menggigit. null = berhasil (info minigame), string = gagal. */
export function hookFish(s: GameState, sess: FishSession, now: number): { ok: true; info: FishInfo } | { ok: false; msg: string } {
  if (sess.hookAt) return { ok: false, msg: 'Sudah tersangkut.' };
  if (now < sess.biteAt - FISHING.latencyMs) return { ok: false, msg: 'Terlalu cepat! Ikannya kabur.' };
  if (now > sess.biteAt + FISHING.hookWindowMs + FISHING.latencyMs) return { ok: false, msg: 'Terlambat... ikannya lepas.' };
  sess.hookAt = now;
  const f = FISH_BY_ID[sess.catch];
  const info: FishInfo = f
    ? { diff: effDiff(s, f), move: f.move, rarity: f.rarity, bar: barSize(s) }
    : { diff: 1, move: 'tenang', rarity: 'umum', bar: barSize(s) };
  return { ok: true, info };
}

export interface ReelResult {
  ok: boolean;
  msg: string;
  item?: string;
  size?: number;
  record?: boolean;
  first?: boolean;
  treasure?: { item?: string; qty?: number; gold?: number };
}

/**
 * Selesai minigame. `won` dari client, tapi server memeriksa waktunya: harus sudah tersangkut,
 * dan durasi minigame tidak boleh lebih cepat dari yang mungkin secara fisik.
 */
export function reelFish(s: GameState, sess: FishSession, won: boolean, now: number, rand: Rand): ReelResult {
  if (!sess.hookAt) return { ok: false, msg: 'Ikannya belum menggigit.' };
  const dur = now - sess.hookAt;
  if (dur > FISHING.maxReelMs) return { ok: false, msg: 'Ikannya lepas.' };
  if (!won) return { ok: false, msg: 'Ikannya lepas...' };
  const isJunk = sess.catch.startsWith('junk_');
  // sampah tidak perlu minigame panjang
  if (!isJunk && dur < minReelMs() * 0.85 - 150) return { ok: false, msg: 'Ikannya lepas...' };
  const item = isJunk ? sess.catch : `fish_${sess.catch}`;
  if (!canFit(s, item, 1)) return { ok: false, msg: 'Tas penuh! Ikannya dilepas lagi.' };
  addItem(s, item, 1);
  const res: ReelResult = { ok: true, item, msg: '' };
  const f = FISH_BY_ID[sess.catch];
  if (f) {
    gainXp(s, 'memancing', PROGRESS.xp.fish + (f.rarity === 'umum' ? 0 : PROGRESS.xp.fishRare));
    track(s, 'fish', 1);
  }
  if (f) {
    const lvBonus = (rodOf(s).level - 1) * 0.04;
    const t = Math.min(1, Math.pow(rand(), 1.6) + lvBonus * rand());
    const size = Math.round((f.size[0] + (f.size[1] - f.size[0]) * t) * 10) / 10;
    const book = fishing(s).book;
    const entry = book[f.id] ?? { n: 0, max: 0 };
    res.first = entry.n === 0;
    res.record = !res.first && size > entry.max;
    entry.n += 1;
    entry.max = Math.max(entry.max, size);
    book[f.id] = entry;
    res.size = size;
    res.msg = `${f.name} ${size} cm!${res.first ? ' (baru di buku ikan)' : res.record ? ' Rekor baru!' : ''}`;
    const bob = bobberDef(s.fishing?.bobber);
    if (bob?.treasure && rand() < bob.treasure) {
      const r = rand();
      if (r < 0.4) {
        const gold = 50 + Math.floor(rand() * 150);
        s.gold += gold;
        res.treasure = { gold };
      } else {
        const ore = r < 0.75 ? 'ore_copper' : r < 0.93 ? 'ore_iron' : 'ore_gold';
        if (canFit(s, ore, 2)) {
          addItem(s, ore, 2);
          res.treasure = { item: ore, qty: 2 };
        }
      }
    }
  } else res.msg = `Dapat ${ITEMS[item]?.name ?? 'sampah'}...`;
  return res;
}

/** Pasang umpan / pelampung yang sedang dipilih ke joran. */
export function equipTackle(s: GameState): { ok: boolean; msg: string } {
  const sl = selectedSlot(s);
  const def = sl ? ITEMS[sl.id] : null;
  const st = fishing(s);
  if (def?.kind === 'bait') {
    st.bait = sl!.id.slice(5);
    return { ok: true, msg: `${def.name} dipasang di joran (${countItem(s, sl!.id)} tersisa).` };
  }
  if (def?.kind === 'bobber') {
    const b = bobberDef(sl!.id.slice(7))!;
    if (st.rod < b.rod) return { ok: false, msg: `${b.name} butuh joran level ${b.rod}.` };
    const old = st.bobber;
    st.bobber = b.id;
    s.inventory[s.selected] = old ? { id: `bobber_${old}`, qty: 1 } : null;
    return { ok: true, msg: `${b.name} dipasang.${old ? ` ${bobberDef(old)?.name} kembali ke tas.` : ''}` };
  }
  return { ok: false, msg: '' };
}

/** Upgrade joran berikutnya, atau null kalau sudah maksimal. */
export function nextRod(s: GameState): RodDef | null {
  return FISHING.rods[rodOf(s).level] ?? null;
}

export function upgradeRod(s: GameState): string | null {
  const next = nextRod(s);
  if (!next) return 'Joran sudah level tertinggi.';
  const price = next.price ?? 0;
  const ore = next.ore ? `ore_${next.ore}` : null;
  const need = next.qty ?? 0;
  if (s.gold < price) return 'Uang tidak cukup.';
  if (ore && countItem(s, ore) < need) return `Butuh ${need} ${ITEMS[ore].name}.`;
  s.gold -= price;
  if (ore) {
    let left = need;
    for (let i = 0; i < s.inventory.length && left > 0; i++) {
      const sl = s.inventory[i];
      if (!sl || sl.id !== ore) continue;
      const take = Math.min(left, sl.qty);
      sl.qty -= take;
      left -= take;
      if (sl.qty <= 0) s.inventory[i] = null;
    }
  }
  fishing(s).rod = next.level;
  return null;
}
