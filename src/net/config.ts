// Pengaturan mode online: alamat server, identitas pemain, dan room terakhir.

/** Server online resmi (Railway). Bisa ditimpa dengan VITE_SERVER_URL atau ?server=. */
const DEFAULT_SERVER = 'https://ladang-mungil-production.up.railway.app';

/**
 * Alamat server Colyseus. Urutan: ?server=... di URL, lalu VITE_SERVER_URL saat build,
 * lalu localhost kalau game dijalankan lokal, lalu DEFAULT_SERVER.
 */
export function serverUrl(): string {
  const q = new URLSearchParams(location.search).get('server');
  if (q) return q.replace(/\/+$/, '');
  const env = (import.meta.env.VITE_SERVER_URL as string | undefined) ?? '';
  if (env) return env.replace(/\/+$/, '');
  if (location.hostname === 'localhost' || location.hostname === '127.0.0.1' || /^192\.168\./.test(location.hostname))
    return `${location.protocol}//${location.hostname}:2567`;
  return DEFAULT_SERVER;
}

function store(): Storage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/;
const LEGACY_RE = /^[a-zA-Z0-9-]{8,40}$/;

function newCode(): string {
  const b = new Uint8Array(16);
  crypto.getRandomValues(b);
  const c = Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
  return `${c.slice(0, 4)}-${c.slice(4, 8)}-${c.slice(8, 12)}-${c.slice(12)}`;
}

/**
 * Token pemain yang tetap di perangkat ini, supaya server mengenali pemain yang kembali.
 * Token ini sekaligus kode pemulihan (format XXXX-XXXX-XXXX-XXXX). Token lama (uuid) tetap dipakai.
 */
export function playerId(): string {
  const st = store();
  let id = st?.getItem('lm-player-id') ?? '';
  if (!LEGACY_RE.test(id)) {
    id = newCode();
    st?.setItem('lm-player-id', id);
  }
  return id;
}

/** Kode pemulihan = token pemain. Simpan baik-baik untuk dipakai di perangkat/browser lain. */
export const recoveryCode = playerId;

/** Rapikan kode yang diketik pemain; null kalau formatnya salah. */
export function normalizeRecovery(raw: string): string | null {
  const t = raw.trim();
  const up = t.toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (up.length === 16 && /^[A-Z2-9]+$/.test(up)) {
    const c = `${up.slice(0, 4)}-${up.slice(4, 8)}-${up.slice(8, 12)}-${up.slice(12)}`;
    if (CODE_RE.test(c)) return c;
  }
  // token lama berbentuk uuid
  if (/^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$/.test(t)) return t.toLowerCase();
  return null;
}

/** Pakai kode pemulihan: perangkat ini menjadi pemain yang sama di semua room. */
export function restoreAccount(code: string): void {
  store()?.setItem('lm-player-id', code);
}

export function playerName(): string {
  return store()?.getItem('lm-player-name') ?? '';
}

export function setPlayerName(n: string): void {
  store()?.setItem('lm-player-name', n.slice(0, 16));
}

/** Room terakhir di tab ini (sessionStorage), untuk tombol "Sambung lagi" setelah reload. */
export interface LastRoom {
  code: string;
  password: string;
  name: string;
}

export function lastRoom(): LastRoom | null {
  try {
    const raw = sessionStorage.getItem('lm-last-room');
    return raw ? (JSON.parse(raw) as LastRoom) : null;
  } catch {
    return null;
  }
}

export function setLastRoom(r: LastRoom | null): void {
  try {
    if (r) sessionStorage.setItem('lm-last-room', JSON.stringify(r));
    else sessionStorage.removeItem('lm-last-room');
  } catch {
    /* abaikan */
  }
}
