// Hewan peliharaan: beli sekali, elus tiap hari, kadang membawa hadiah di pagi hari.
import { ITEMS, PET_BY_ID, PETS } from '../data';
import type { GameState } from '../core/state';
import { censor } from './ChatFilter';
import { addItem, canFit } from './InventorySystem';

const dayKey = (s: GameState) => `${s.year}-${s.season}-${s.day}`;

/** Nama hewan: dibersihkan (huruf/angka/spasi), disensor, dibatasi panjangnya. */
export function cleanPetName(raw: unknown, fallback: string): string {
  const t = String(raw ?? '')
    .replace(/[^\p{L}\p{N} ]/gu, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, PETS.nameMax);
  return t ? censor(t) : fallback;
}

export function buyPet(s: GameState, kind: string, name: unknown, color = 0): string | null {
  const k = PET_BY_ID[kind];
  if (!k) return 'Hewan tidak dikenal.';
  if (s.pet) return `Kamu sudah punya ${s.pet.name}. Satu pemain satu peliharaan.`;
  if (!Number.isInteger(color) || color < 0 || color >= PETS.colors.length) color = 0;
  if (s.gold < k.price) return 'Uang tidak cukup.';
  s.gold -= k.price;
  s.pet = { kind, name: cleanPetName(name, k.name), color, love: 20 };
  return null;
}

export function petPet(s: GameState): string | null {
  const p = s.pet;
  if (!p) return 'Kamu belum punya peliharaan.';
  if (p.pettedDay === dayKey(s)) return `${p.name} sudah dielus hari ini.`;
  p.pettedDay = dayKey(s);
  p.love = Math.min(PETS.loveMax, p.love + PETS.lovePet);
  return null;
}

export const pettedToday = (s: GameState) => s.pet?.pettedDay === dayKey(s);

export function renamePet(s: GameState, name: unknown): string | null {
  if (!s.pet) return 'Kamu belum punya peliharaan.';
  s.pet.name = cleanPetName(name, s.pet.name);
  return null;
}

export function colorPet(s: GameState, color: number): string | null {
  if (!s.pet) return 'Kamu belum punya peliharaan.';
  if (!Number.isInteger(color) || color < 0 || color >= PETS.colors.length) return 'Warna tidak dikenal.';
  s.pet.color = color;
  return null;
}

/** Proses pagi (dipanggil SEBELUM tanggal maju): kasih sayang & hadiah. */
export function petOvernight(s: GameState, rand: () => number): string | null {
  const p = s.pet;
  if (!p) return null;
  const petted = p.pettedDay === dayKey(s);
  if (!petted) p.love = Math.max(0, p.love - PETS.loveDecay);
  if (!petted || p.love < PETS.giftLove || rand() >= PETS.giftChance) return null;
  const gifts = PET_BY_ID[p.kind]?.gifts.filter((g) => ITEMS[g]) ?? [];
  const g = gifts[Math.floor(rand() * gifts.length)];
  if (!g || !canFit(s, g, 1)) return null;
  addItem(s, g, 1);
  return `${p.name} membawakan ${ITEMS[g].name}!`;
}

export const hearts = (love: number) => '♥'.repeat(Math.round(love / 20)) + '♡'.repeat(5 - Math.round(love / 20));

/** Kode tampilan untuk pemain lain: 'jenis:warna' atau ''. */
export const petCode = (s: { pet?: { kind: string; color: number } }) => (s.pet ? `${s.pet.kind}:${s.pet.color}` : '');
