// Konteks global game: state aktif + sistem yang dipakai bersama oleh semua scene.
import { InputSystem } from '../systems/InputSystem';
import { AudioSystem } from '../systems/AudioSystem';
import { TimeSystem } from '../systems/TimeSystem';
import { newGameState, type GameState } from './state';

export type ModalName = 'dialog' | 'shop' | 'bag' | 'pause' | 'sleep' | null;

export const ctx = {
  state: newGameState() as GameState,
  slot: 0,
  input: new InputSystem(),
  audio: new AudioSystem(),
  time: new TimeSystem(),
  modal: null as ModalName,
  /** true saat transisi tidur (layar gelap). */
  busy: false,
};
