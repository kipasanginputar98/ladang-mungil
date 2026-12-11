// Filter chat bersama (server memakai ini; tes di tests/chat.test.ts).
// Kata kasar dikenali walau ditulis dengan angka (4nj1ng), huruf diulang (anjiiing),
// huruf besar, atau diselingi titik/spasi (a.n.j.i.n.g). Yang disensor diganti bintang.
import chat from '../data/chat.json';

export const CHAT = chat;
export const EMOTE_IDS = new Set(chat.emotes.map((e) => e.id));

const LEET: Record<string, string> = { '4': 'a', '@': 'a', '1': 'i', '!': 'i', '3': 'e', '0': 'o', '5': 's', '$': 's', '7': 't', '9': 'g', '6': 'g' };
const SEP = '[^a-z]{0,2}'; // pemisah pendek antarhuruf: titik, spasi, strip
// kata pendek (asu, babi, bego) hanya disensor kalau berdiri sendiri, supaya "pasukan" / "babit" aman
const pattern = (w: string) => w.split('').map((ch) => `${ch}+`).join(SEP);
const SHORT = chat.badWords.filter((w) => w.length <= 4);
const LONG = chat.badWords.filter((w) => w.length > 4);
const LONG_RE = new RegExp(`(${LONG.map(pattern).join('|')})`, 'g');
const SHORT_RE = new RegExp(`(?<![a-z])(${SHORT.map(pattern).join('|')})(?![a-z])`, 'g');

/** Huruf kecil + angka leet jadi huruf, panjang tetap sama (posisi bisa dipetakan ke teks asli). */
function normalize(s: string): string {
  let o = '';
  for (const ch of s) {
    const c = ch.toLowerCase();
    const n = LEET[c] ?? c;
    // karakter di luar BMP dihitung 2 unit; jaga panjang sama dengan teks asli
    o += n.length === ch.length ? n : ch.length === 2 ? '__' : '_';
  }
  return o;
}

export function censor(s: string): string {
  const n = normalize(s);
  if (n.length !== s.length) return s;
  const mask = new Array<boolean>(s.length).fill(false);
  for (const re of [LONG_RE, SHORT_RE]) {
    re.lastIndex = 0;
    let m: RegExpExecArray | null;
    while ((m = re.exec(n))) {
      for (let i = m.index; i < m.index + m[0].length; i++) mask[i] = true;
      if (m[0].length === 0) re.lastIndex++;
    }
  }
  let out = '';
  for (let i = 0; i < s.length; i++) out += mask[i] && /\S/.test(s[i]) ? '*' : s[i];
  return out;
}

/** Pisahkan perintah bisik: "/w Nama pesan" atau "/b Nama pesan". Nama boleh pakai tanda kutip. */
export function parseWhisper(t: string): { to: string; text: string } | null {
  const m = /^\/(?:w|b|bisik)\s+(?:"([^"]+)"|(\S+))\s+([\s\S]+)$/i.exec(t.trim());
  return m ? { to: (m[1] ?? m[2]).trim(), text: m[3].trim() } : null;
}

/** Penjaga spam per pemain: tolak pesan sama berulang dalam jendela waktu. */
export class RepeatGuard {
  private last = '';
  private count = 0;
  private at = 0;
  allow(text: string, now = Date.now()): boolean {
    const k = text.toLowerCase().replace(/\s+/g, ' ');
    if (k === this.last && now - this.at < chat.repeatWindowMs) {
      this.count++;
      this.at = now;
      return this.count < chat.repeatLimit;
    }
    this.last = k;
    this.count = 0;
    this.at = now;
    return true;
  }
}
