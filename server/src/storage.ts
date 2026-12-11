// Menyimpan dunia room ke file JSON (folder DATA_DIR, default ./data).
import { promises as fs } from 'node:fs';
import path from 'node:path';
import type { WorldData } from './world';

const DIR = process.env.DATA_DIR || path.resolve('data');

export async function loadWorld(code: string): Promise<WorldData | null> {
  try {
    const raw = await fs.readFile(path.join(DIR, `${code}.json`), 'utf8');
    return JSON.parse(raw) as WorldData;
  } catch {
    return null;
  }
}

export async function saveWorld(w: WorldData): Promise<void> {
  await fs.mkdir(DIR, { recursive: true });
  const file = path.join(DIR, `${w.code}.json`);
  const tmp = `${file}.tmp`;
  await fs.writeFile(tmp, JSON.stringify(w));
  await fs.rename(tmp, file); // tulis atomik
}

export async function worldExists(code: string): Promise<boolean> {
  try {
    await fs.access(path.join(DIR, `${code}.json`));
    return true;
  } catch {
    return false;
  }
}

export interface SavedSummary {
  code: string;
  name: string;
  isPrivate: boolean;
  hasPassword: boolean;
  maxClients: number;
  players: number;
  savedAt: number;
}

/** Ringkasan semua dunia tersimpan (dipakai untuk daftar room publik yang sedang tidak berjalan). */
export async function listWorlds(): Promise<SavedSummary[]> {
  let files: string[] = [];
  try {
    files = (await fs.readdir(DIR)).filter((f) => f.endsWith('.json'));
  } catch {
    return [];
  }
  const out: SavedSummary[] = [];
  for (const f of files) {
    try {
      const w = JSON.parse(await fs.readFile(path.join(DIR, f), 'utf8')) as WorldData;
      out.push({
        code: w.code,
        name: w.name,
        isPrivate: !!w.isPrivate,
        hasPassword: !!w.passwordHash,
        maxClients: w.maxClients,
        players: Object.keys(w.players ?? {}).length,
        savedAt: w.savedAt ?? w.createdAt ?? 0,
      });
    } catch {
      /* file rusak: lewati */
    }
  }
  return out;
}
