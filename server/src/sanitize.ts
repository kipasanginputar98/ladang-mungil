// Membersihkan nama pemain, nama room, dan chat.

import { censor, CHAT } from '../../src/systems/ChatFilter';

const CONTROL_RE = new RegExp('[\\u0000-\\u001f\\u007f-\\u009f\\u200b-\\u200f\\u2028-\\u202e\\u2066-\\u2069\\ufeff]', 'g');

function clean(raw: unknown, max: number): string {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFKC')
    .replace(CONTROL_RE, '') // karakter kontrol & pengatur arah teks
    .replace(/[<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

export function sanitizeName(raw: unknown): string {
  const s = censor(clean(raw, 16)).replace(/[^\p{L}\p{N} _.\-]/gu, '').replace(/\s+/g, ' ').trim();
  return s.length >= 2 ? s : `Petani-${Math.floor(1000 + Math.random() * 9000)}`;
}

export function sanitizeRoomName(raw: unknown): string {
  const s = censor(clean(raw, 24)).replace(/[^\p{L}\p{N} _.\-!']/gu, '').replace(/\s+/g, ' ').trim();
  return s.length >= 2 ? s : 'Lembah Mungil';
}

export function sanitizeChat(raw: unknown): string {
  return censor(clean(raw, CHAT.maxLen));
}

export function sanitizePlayerId(raw: unknown): string | null {
  return typeof raw === 'string' && /^[a-zA-Z0-9-]{8,40}$/.test(raw) ? raw : null;
}

export function sanitizeCode(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const c = raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
  return c.length >= 4 && c.length <= 8 ? c : null;
}
