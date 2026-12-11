// Beternak: beli hewan, isi palung, elus, ambil produk, proses malam. Murni logika di atas GameState.
import { ANIMAL_BY_ID, FEED, HAPPY, ITEMS, PEN_LEVELS } from '../data';
import type { AnimalState, GameState } from '../core/state';
import { addItem, canFit, countItem, removeAt } from './InventorySystem';
import { bus, EV } from '../core/events';
import { gainXp, perk, track } from './ProgressSystem';
import { PROGRESS } from '../data';

export function penCapacity(s: GameState): number {
  return PEN_LEVELS[Math.min(s.pen.level, PEN_LEVELS.length - 1)].capacity;
}

export function nextPenUpgrade(s: GameState): { capacity: number; price: number } | null {
  return PEN_LEVELS[s.pen.level + 1] ?? null;
}

export function upgradePen(s: GameState): string | null {
  const next = nextPenUpgrade(s);
  if (!next) return 'Kandang sudah level maksimal.';
  if (s.gold < next.price) return 'Uang tidak cukup.';
  s.gold -= next.price;
  s.pen.level += 1;
  bus.emit(EV.STATE_CHANGED);
  return null;
}

let uidCounter = 0;
function newUid(): string {
  uidCounter = (uidCounter + 1) % 1e6;
  return `${Date.now().toString(36)}${uidCounter.toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`;
}

export function buyAnimal(s: GameState, kind: string): string | null {
  const def = ANIMAL_BY_ID[kind];
  if (!def) return 'Hewan tidak dikenal.';
  if (s.animals.length >= penCapacity(s)) return 'Kandang penuh. Upgrade kandang dulu.';
  if (s.gold < def.price) return 'Uang tidak cukup.';
  s.gold -= def.price;
  const n = s.animals.filter((a) => a.kind === kind).length + 1;
  s.animals.push({
    uid: newUid(),
    kind,
    name: `${def.name} ${n}`,
    happiness: HAPPY.start,
    fedToday: false,
    pettedToday: false,
    daysSinceProduce: 0,
    product: null,
  });
  bus.emit(EV.STATE_CHANGED);
  bus.emit(EV.ANIMALS_CHANGED);
  return null;
}

/** Isi palung dengan pakan dari tas, sampai cukup untuk semua hewan. */
export function fillTrough(s: GameState): { added: number; msg: string } {
  const need = Math.max(s.animals.length, 1) - s.pen.feed;
  if (s.animals.length === 0) return { added: 0, msg: 'Belum ada hewan. Beli di kios (tab Ternak).' };
  if (need <= 0) return { added: 0, msg: `Palung sudah cukup untuk besok (${s.pen.feed} porsi).` };
  let have = countItem(s, FEED.id);
  if (have <= 0) return { added: 0, msg: 'Tidak punya pakan. Beli di kios (tab Ternak).' };
  let added = 0;
  for (let i = 0; i < s.inventory.length && added < need && have > 0; i++) {
    const slot = s.inventory[i];
    if (slot?.id !== FEED.id) continue;
    const take = Math.min(slot.qty, need - added);
    removeAt(s, i, take);
    added += take;
    have -= take;
  }
  s.pen.feed += added;
  const short = s.animals.length - s.pen.feed;
  return {
    added,
    msg: short > 0 ? `+${added} pakan. Masih kurang ${short} porsi.` : `+${added} pakan. Semua hewan kebagian makan.`,
  };
}

export function hearts(a: AnimalState): string {
  const n = Math.round((a.happiness / HAPPY.max) * 5);
  return '♥'.repeat(n) + '♡'.repeat(5 - n);
}

export type AnimalInteract =
  | { type: 'collect'; item: string; qty: number; msg: string }
  | { type: 'pet'; msg: string }
  | { type: 'info'; msg: string }
  | { type: 'fail'; msg: string };

/** Aksi pada hewan: ambil produk kalau ada, kalau tidak elus. */
export function interactAnimal(s: GameState, uid: string): AnimalInteract {
  const a = s.animals.find((x) => x.uid === uid);
  if (!a) return { type: 'fail', msg: '' };
  if (a.product) {
    if (!canFit(s, a.product.id, a.product.qty)) return { type: 'fail', msg: 'Tas penuh!' };
    const p = a.product;
    addItem(s, p.id, p.qty);
    a.product = null;
    gainXp(s, 'beternak', PROGRESS.xp.product * p.qty);
    track(s, 'product', p.qty);
    return { type: 'collect', item: p.id, qty: p.qty, msg: `+${p.qty} ${ITEMS[p.id].name}` };
  }
  if (!a.pettedToday) {
    a.pettedToday = true;
    a.happiness = Math.min(HAPPY.max, a.happiness + HAPPY.petted + (perk(s, 'beternak', 5) ? 5 : 0));
    gainXp(s, 'beternak', PROGRESS.xp.pet);
    return { type: 'pet', msg: `${a.name} senang! ${hearts(a)}` };
  }
  return { type: 'info', msg: `${a.name} ${hearts(a)}${s.pen.feed > 0 ? '' : ' · palung kosong'}` };
}

/** Proses malam: hewan makan dari palung, happiness berubah, produk muncul. */
export function animalsOvernight(s: GameState): { produced: number; hungry: number } {
  let produced = 0;
  let hungry = 0;
  for (const a of s.animals) {
    const def = ANIMAL_BY_ID[a.kind];
    if (!def) continue;
    if (s.pen.feed > 0) {
      s.pen.feed -= 1;
      a.fedToday = true;
      a.happiness = Math.min(HAPPY.max, a.happiness + HAPPY.fed);
    } else {
      a.fedToday = false;
      hungry++;
      a.happiness = Math.max(0, a.happiness + HAPPY.unfed);
    }
    if (!a.pettedToday) a.happiness = Math.max(0, a.happiness - 5);
    a.pettedToday = false;
    if (a.fedToday) {
      a.daysSinceProduce += 1;
      if (a.daysSinceProduce >= def.produceDays && !a.product) {
        a.daysSinceProduce = 0;
        if (a.happiness >= HAPPY.noProduceBelow) {
          a.product = { id: def.product.id, qty: a.happiness >= HAPPY.doubleAbove ? 2 : 1 };
          produced++;
        }
      }
    }
  }
  return { produced, hungry };
}
