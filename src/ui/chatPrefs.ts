// Pilihan chat yang disimpan di perangkat: tampilkan chat di layar atau tidak.
const KEY = 'lm-chat-overlay';
export const chatOverlay = (): boolean => localStorage.getItem(KEY) !== '0';
export const setChatOverlay = (on: boolean): void => localStorage.setItem(KEY, on ? '1' : '0');
