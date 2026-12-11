// Satu titik untuk "tekan aksi di petak (tx,ty)": dipakai mode offline (lokal) dan server online.
// Hanya mengubah GameState dan mengembalikan hasil; efek visual/suara diurus FarmScene.
import { ITEMS, MAP, REGIONS } from '../data';
import { isBoard } from './ProgressSystem';
import { canCapacity, toolEnergy } from './CraftSystem';
import type { GameState } from '../core/state';
import { getPlot, harvest, isField, isRipe, plant, till, water } from './FarmSystem';
import { removeAt, selectedSlot } from './InventorySystem';
import { ship, SHIPPABLE } from './EconomySystem';
import { fillTrough, interactAnimal, type AnimalInteract } from './AnimalSystem';
import { fieldDenied, myRegion, ownerName, regionAtBin, regionAtField, regionAtHouse, regionAtPen } from './RegionSystem';
import { mineHit, spotAt, type Rand } from './MiningSystem';
import { eatSelected, forageAt, pickForage } from './ForageSystem';
import { chop, stumpAt } from './WoodSystem';

type Rect = { x: number; y: number; w: number; h: number };
export const inRect = (r: Rect, x: number, y: number) => x >= r.x && y >= r.y && x < r.x + r.w && y < r.y + r.h;

export type Outcome =
  | { t: 'npc' }
  | { t: 'sleep' }
  | { t: 'shop' }
  | { t: 'ship'; ok: boolean; msg: string }
  | { t: 'trough'; ok: boolean; msg: string }
  | { t: 'animal'; uid: string; r: AnimalInteract }
  | { t: 'refill' }
  | { t: 'harvest'; tiles: { x: number; y: number; item: string; msg: string }[] }
  | { t: 'till'; x: number; y: number; msg?: string }
  | { t: 'water'; x: number; y: number }
  | { t: 'plant'; x: number; y: number }
  | { t: 'steal-try'; x: number; y: number }
  | { t: 'try' }
  | { t: 'mine'; x: number; y: number; hp: number; broke: boolean; ore: string; drop?: { item: string; qty: number }; msg: string }
  | { t: 'forage'; x: number; y: number; item: string; msg: string }
  | { t: 'eat'; item: string; msg: string }
  | { t: 'steal'; x: number; y: number; item: string; msg: string }
  | { t: 'chop'; x: number; y: number; hp: number; broke: boolean; drop?: number; msg: string }
  | { t: 'fish'; ev: 'cast' | 'catch' | 'lost'; item?: string }
  | { t: 'fail'; msg: string }
  | { t: 'toast'; msg: string }
  | { t: 'none' };

export interface ActionHints {
  /** NPC berada di depan pemain (hanya client yang tahu posisi NPC). */
  npcNear?: boolean;
  /** Hewan yang dipilih client (posisi hewan hanya visual di client). */
  animalUid?: string | null;
  playerTile: { x: number; y: number };
  /** Server tidak membuka UI: rumah/kios/NPC diabaikan. */
  serverSide?: boolean;
  /** Client mode online: aksi dengan hasil acak/bersama (tambang, tanaman liar) menunggu server. */
  online?: boolean;
  /** Sumber angka acak (server). Default Math.random. */
  rand?: Rand;
}

/** Palung kandang kavling mana pun (untuk tabrakan). */
export function isTrough(tx: number, ty: number): boolean {
  return REGIONS.some((r) => {
    const t = r.pen.trough;
    return ty === t.y && tx >= t.x && tx < t.x + t.w;
  });
}

/** Petak di dunia yang tidak bisa diinjak (pohon, air, pagar, bangunan). */
export function isBlocked(tx: number, ty: number): boolean {
  const ch = MAP.ground[ty]?.[tx];
  if (!ch || ch === 'T' || ch === '~' || ch === 'W' || ch === '-' || ch === '|' || ch === 'R') return true;
  if (inRect(MAP.objects.shop, tx, ty)) return true;
  if (isBoard(tx, ty)) return true;
  if (regionAtHouse(tx, ty) || regionAtBin(tx, ty)) return true;
  if (REGIONS.some((r) => r.pen.barn && inRect(r.pen.barn, tx, ty))) return true;
  return isTrough(tx, ty);
}

/** Interaksi dengan rumah: rumah sendiri = tidur, rumah orang = info. */
export function houseOutcome(s: GameState, regionId: string): Outcome {
  if (regionId === myRegion(s).id) return { t: 'sleep' };
  const who = ownerName(s, regionId);
  return { t: 'fail', msg: who ? `Ini rumah ${who}.` : 'Rumah ini belum ada pemiliknya.' };
}

function spend(s: GameState, cost: number): boolean {
  if (cost <= 0) return true;
  if (s.energy < cost) return false;
  s.energy -= cost;
  return true;
}
const TIRED: Outcome = { t: 'fail', msg: 'Terlalu lelah... pulang dan tidur dulu.' };

export function resolveAction(s: GameState, tx: number, ty: number, h: ActionHints): Outcome {
  const { shop } = MAP.objects;
  const pen = myRegion(s).pen;
  if (!h.serverSide) {
    if (h.npcNear) return { t: 'npc' };
    const home = regionAtHouse(tx, ty);
    if (home) return houseOutcome(s, home.id);
    if (inRect(shop, tx, ty)) return { t: 'shop' };
  }
  if (regionAtBin(tx, ty)) {
    const sel = selectedSlot(s);
    const kind = sel ? ITEMS[sel.id]?.kind : null;
    const msg = ship(s, s.selected);
    return { t: 'ship', ok: !!kind && SHIPPABLE.includes(kind) && !msg.startsWith('Batas'), msg };
  }
  if (isTrough(tx, ty)) {
    const owner = regionAtPen(tx, ty);
    if (owner && owner.id !== myRegion(s).id) {
      const who = ownerName(s, owner.id);
      return { t: 'fail', msg: who ? `Ini kandang ${who}.` : 'Kandang ini belum ada pemiliknya.' };
    }
    const r = fillTrough(s);
    return { t: 'trough', ok: r.added > 0, msg: r.msg };
  }
  const inPen = inRect(pen, tx, ty) || inRect(pen, h.playerTile.x, h.playerTile.y);
  if (inPen && h.animalUid && s.animals.some((a) => a.uid === h.animalUid)) {
    return { t: 'animal', uid: h.animalUid, r: interactAnimal(s, h.animalUid) };
  }

  const slot = selectedSlot(s);
  const def = slot ? ITEMS[slot.id] : null;

  const waitServer = h.online && !h.serverSide;
  // tanaman liar: tangan kosong atau alat apa pun
  if (forageAt(s, tx, ty)) {
    if (waitServer) return { t: 'try' };
    const r = pickForage(s, tx, ty);
    return r.ok ? { t: 'forage', x: tx, y: ty, item: r.item, msg: r.msg } : { t: 'fail', msg: r.msg };
  }
  // batu urat di gua
  if (def?.id === 'pickaxe') {
    const i = spotAt(tx, ty);
    if (i < 0) return { t: 'none' };
    const node = s.mine?.nodes[i];
    if (!node) return { t: 'fail', msg: 'Batunya sudah pecah. Muncul lagi besok pagi.' };
    if (waitServer) return { t: 'try' };
    const ore = node.ore;
    const r = mineHit(s, tx, ty, h.rand ?? Math.random);
    if (!r.ok) return r.msg ? { t: 'fail', msg: r.msg } : { t: 'none' };
    return { t: 'mine', x: tx, y: ty, hp: r.hp, broke: r.broke, ore, drop: r.drop, msg: r.msg };
  }

  // tunggul pohon (kayu)
  if (def?.id === 'axe') {
    const i = stumpAt(tx, ty);
    if (i < 0) return { t: 'none' };
    if (s.woods?.nodes[i] === undefined) return { t: 'fail', msg: 'Tunggul ini sudah habis. Tumbuh lagi besok.' };
    if (waitServer) return { t: 'try' };
    const r = chop(s, tx, ty, h.rand ?? Math.random);
    if (!r.ok) return r.msg ? { t: 'fail', msg: r.msg } : { t: 'none' };
    return { t: 'chop', x: tx, y: ty, hp: r.hp, broke: r.broke, drop: r.drop, msg: r.msg };
  }

  if (MAP.ground[ty]?.[tx] === '~') {
    if (def?.id !== 'can') return { t: 'none' };
    s.water = canCapacity(s, def.capacity ?? 20);
    return { t: 'refill' };
  }

  if (def?.id === 'basket' || isRipe(s, tx, ty)) {
    const area = def?.id === 'basket' ? 1 : 0;
    const tiles: { x: number; y: number; item: string; msg: string }[] = [];
    for (let dy = -area; dy <= area; dy++)
      for (let dx = -area; dx <= area; dx++) {
        const x = tx + dx;
        const y = ty + dy;
        if (!isRipe(s, x, y) || fieldDenied(s, x, y)) continue;
        const r = harvest(s, x, y);
        if (!r.ok) return tiles.length ? { t: 'harvest', tiles } : { t: 'fail', msg: r.msg };
        tiles.push({ x, y, item: r.item ?? '', msg: r.msg ?? '' });
      }
    if (!tiles.length) {
      // mode online: tanaman matang di kebun orang lain = percobaan mengambil (server yang memutuskan)
      if (s.owners && isRipe(s, tx, ty) && fieldDenied(s, tx, ty) && regionAtField(tx, ty) && s.owners[regionAtField(tx, ty)!.id])
        return { t: 'steal-try', x: tx, y: ty };
      return { t: 'fail', msg: fieldDenied(s, tx, ty) ?? 'Belum ada yang siap panen di sini.' };
    }
    return { t: 'harvest', tiles };
  }

  if (def?.kind === 'forage' || def?.kind === 'food') {
    const r = eatSelected(s);
    if (r) return r.ok ? { t: 'eat', item: r.item, msg: r.msg } : { t: 'fail', msg: r.msg };
  }
  if (!def) return { t: 'none' };
  // ladang kavling orang lain: tidak boleh dicangkul / disiram / ditanami
  if ((def.id === 'hoe' || def.id === 'can' || def.kind === 'seed') && isField(tx, ty)) {
    const denied = fieldDenied(s, tx, ty);
    if (denied) return { t: 'fail', msg: denied };
  }
  if (def.id === 'hoe') {
    const p = getPlot(s, tx, ty);
    if (p && !p.crop?.withered) return p.crop ? { t: 'fail', msg: 'Ada tanaman di sini.' } : { t: 'none' };
    if (!isField(tx, ty)) return { t: 'fail', msg: 'Hanya tanah ladang yang bisa dicangkul.' };
    if (!spend(s, toolEnergy(s, 'hoe', def.energy))) return TIRED;
    const r = till(s, tx, ty);
    if (!r.ok) return r.msg ? { t: 'fail', msg: r.msg } : { t: 'none' };
    return { t: 'till', x: tx, y: ty, msg: r.msg };
  }
  if (def.id === 'can') {
    if (s.water <= 0) return { t: 'fail', msg: 'Penyiram kosong. Isi di kolam.' };
    const p = getPlot(s, tx, ty);
    if (!p) return isField(tx, ty) ? { t: 'fail', msg: 'Cangkul dulu tanahnya.' } : { t: 'none' };
    if (p.watered) return { t: 'none' };
    if (!spend(s, toolEnergy(s, 'can', def.energy))) return TIRED;
    const r = water(s, tx, ty);
    if (!r.ok) return { t: 'fail', msg: r.msg };
    return { t: 'water', x: tx, y: ty };
  }
  if (def.kind === 'seed' && def.cropId) {
    const r = plant(s, tx, ty, def.cropId);
    if (!r.ok) return { t: 'fail', msg: r.msg || (getPlot(s, tx, ty) ? '' : 'Cangkul dulu tanahnya.') };
    removeAt(s, s.selected, 1);
    return { t: 'plant', x: tx, y: ty };
  }
  if (def.kind === 'crop' || def.kind === 'product' || def.kind === 'artisan') return { t: 'toast', msg: 'Jual di kotak kayu atau kios.' };
  if (def.kind === 'feed') return { t: 'toast', msg: 'Isi pakan ke palung di kandang.' };
  return { t: 'none' };
}
