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
