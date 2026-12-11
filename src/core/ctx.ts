// Konteks global game: state aktif + sistem yang dipakai bersama oleh semua scene.
import { InputSystem } from '../systems/InputSystem';
import { AudioSystem } from '../systems/AudioSystem';
import { TimeSystem } from '../systems/TimeSystem';
import { newGameState, type AnimalState, type GameState, type PenState, type Placed } from './state';

/** Antarmuka minimal sesi online (implementasi di net/NetSession.ts). */
export interface NetLike {
  /** predicted = jenis hasil yang sudah ditampilkan client (prediksi), untuk koreksi. */
  sendAction(tx: number, ty: number, animalUid: string | null, predicted: string): void;
  send(type: string, payload?: unknown): void;
  leave(): void;
  readonly sid: string;
  readonly code: string;
  readonly roomName: string;
  readonly isPrivate: boolean;
  readonly maxClients: number;
  readonly skin: number;
  /** Posisi awal / terakhir dari server (pixel dunia). */
  readonly pos: { x: number; y: number; f: string };
  /** Kawanan ternak milik pemain lain, per kavling. */
  readonly herds: Record<string, { animals: AnimalState[]; pen: PenState }>;
  /** true kalau pemain ini pembuat (pemilik) room. */
  readonly isOwner: boolean;
  /** Pengaturan room (pencurian, masa panen eksklusif pemilik kebun). */
  readonly settings: { allowSteal: boolean; exclusiveMin: number };
  /** Item pertahanan tiap kavling. */
  readonly defenses: Record<string, Partial<Record<'scarecrow' | 'fence' | 'dog', boolean>>>;
  readonly houses: Record<string, PublicHouse>;
  /** Kirim perintah dan tunggu jawaban server ({err, ...}). */
  request(type: string, payload?: Record<string, unknown>): Promise<Record<string, unknown>>;
  /** Pemain lain yang sudah ada saat bergabung. */
  readonly others: RemoteInfo[];
  /** Jumlah pemain di room (termasuk diri sendiri). */
  readonly playerCount: number;
  /** true saat koneksi putus dan sedang mencoba menyambung lagi. */
  readonly down: boolean;
}

export interface RemoteInfo {
  sid: string;
  name: string;
  skin: number;
  x: number;
  y: number;
  f: string;
}

export interface PublicHouse {
  tier: number;
  yard: Placed[];
  visit: boolean;
}

export type ModalName = 'dialog' | 'shop' | 'bag' | 'pause' | 'sleep' | 'book' | 'house' | null;

export const ctx = {
  state: newGameState() as GameState,
  slot: 0,
  input: new InputSystem(),
  audio: new AudioSystem(),
  time: new TimeSystem(),
  modal: null as ModalName,
  /** true saat transisi tidur (layar gelap). */
  busy: false,
  /** Sesi online aktif (null = single-player). */
  net: null as NetLike | null,
};
