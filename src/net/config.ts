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

/** Id acak yang tetap di perangkat ini, supaya server mengenali pemain yang kembali. */
export function playerId(): string {
  const st = store();
  let id = st?.getItem('lm-player-id') ?? '';
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(id)) {
    id = crypto.randomUUID ? crypto.randomUUID() : `p-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`;
    st?.setItem('lm-player-id', id);
  }
  return id;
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
