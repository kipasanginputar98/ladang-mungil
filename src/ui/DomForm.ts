// Form HTML kecil di atas canvas untuk input teks (nama, kode room, password, chat).
// Canvas tidak punya kolom teks yang nyaman di HP, jadi dipakai elemen <input> asli
// supaya keyboard HP muncul dengan benar.
import { ctx } from '../core/ctx';

export interface Field {
  key: string;
  label: string;
  type?: 'text' | 'password' | 'number' | 'select';
  /** Untuk type 'select': pilihan [nilai, teks]. */
  options?: [string, string][];
  value?: string;
  placeholder?: string;
  maxLength?: number;
  min?: number;
  max?: number;
  upper?: boolean;
}

const CSS = `
.lm-ov{position:fixed;inset:0;z-index:50;display:flex;align-items:center;justify-content:center;background:rgba(10,8,20,.55);font:bold 15px/1.3 monospace;color:#f2e6c9}
.lm-box{background:#2a1f3d;border:3px solid #f2e6c9;box-shadow:0 0 0 3px #120c1a;padding:14px;width:min(320px,calc(100vw - 32px));box-sizing:border-box}
.lm-box h3{margin:0 0 10px;color:#f7c948;font-size:16px}
.lm-box label{display:block;margin:8px 0 3px;font-size:13px;color:#cfe8c0}
.lm-box select{width:100%;box-sizing:border-box;font:bold 16px monospace;padding:7px;background:#120c1a;color:#fff;border:2px solid #6b5a8a;border-radius:0}
.lm-log{max-height:min(60vh,420px);overflow:auto;font-size:13px;line-height:1.35}
.lm-log div{padding:4px 0;border-bottom:1px solid #4a3d66}
.lm-log .me{color:#ffd28a}
.lm-log small{color:#9f93b8;font-size:11px}
.lm-box input{width:100%;box-sizing:border-box;font:bold 16px monospace;padding:7px;background:#120c1a;color:#fff;border:2px solid #6b5a8a;outline:none;border-radius:0}
.lm-box input:focus{border-color:#f7c948}
.lm-err{color:#ff8a7a;font-size:13px;min-height:1em;margin-top:8px}
.lm-row{display:flex;gap:8px;margin-top:12px}
.lm-row button{flex:1;font:bold 15px monospace;padding:9px;background:#4f8fd6;color:#fff;border:2px solid #120c1a;box-shadow:inset 0 -3px 0 rgba(0,0,0,.25);cursor:pointer}
.lm-row button.alt{background:#5a4a7a}
.lm-chat{position:fixed;left:8px;right:8px;bottom:8px;z-index:50;display:flex;flex-direction:column;gap:6px;font:bold 16px monospace;padding:6px;padding-bottom:calc(6px + env(safe-area-inset-bottom));background:#2a1f3dee;border:2px solid #f2e6c9;max-width:560px;margin:0 auto}
.lm-chat .ln{display:flex;gap:6px}
.lm-chat input{flex:1;font:bold 16px monospace;padding:8px;background:#120c1aee;color:#fff;border:2px solid #f7c948;outline:none;border-radius:0;min-width:0}
.lm-chat select{font:bold 14px monospace;padding:6px;background:#120c1a;color:#fff;border:2px solid #6b5a8a;border-radius:0;max-width:38%}
.lm-chat button{font:bold 15px monospace;padding:8px 12px;background:#4f8fd6;color:#fff;border:2px solid #120c1a;cursor:pointer}
.lm-chat button.alt{background:#5a4a7a;flex:1}
.lm-chat .emo{display:grid;grid-template-columns:repeat(8,1fr);gap:4px}
.lm-chat .emo button{padding:0;min-height:44px;font-size:24px;background:#3d2f57;line-height:44px}
`;

function ensureCss(): void {
  if (document.getElementById('lm-css')) return;
  const st = document.createElement('style');
  st.id = 'lm-css';
  st.textContent = CSS;
  document.head.appendChild(st);
}

/** Cegah tombol keyboard bocor ke kontrol game selama mengetik. */
function isolate(el: HTMLElement): void {
  const stop = (e: Event) => e.stopPropagation();
  el.addEventListener('keydown', stop);
  el.addEventListener('keyup', stop);
  el.addEventListener('wheel', stop);
  ctx.input.releaseAll();
}

let open: HTMLElement | null = null;
export const domFormOpen = () => !!open;

/**
 * Tampilkan form. `validate` boleh mengembalikan pesan error (form tetap terbuka) atau Promise
 * (misalnya saat menghubungi server). Hasil null = dibatalkan.
 */
export function domForm(
  title: string,
  fields: Field[],
  submitLabel: string,
  validate?: (v: Record<string, string>) => string | null | Promise<string | null>,
): Promise<Record<string, string> | null> {
  ensureCss();
  open?.remove();
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'lm-ov';
    const box = document.createElement('form');
    box.className = 'lm-box';
    box.noValidate = true;
    const h = document.createElement('h3');
    h.textContent = title;
    box.appendChild(h);
    const inputs: Record<string, HTMLInputElement | HTMLSelectElement> = {};
    for (const f of fields) {
      const lab = document.createElement('label');
      lab.textContent = f.label;
      if (f.type === 'select') {
        const sel = document.createElement('select');
        for (const [v, t] of f.options ?? []) {
          const o = document.createElement('option');
          o.value = v;
          o.textContent = t;
          sel.appendChild(o);
        }
        sel.value = f.value ?? f.options?.[0]?.[0] ?? '';
        lab.appendChild(sel);
        box.appendChild(lab);
        inputs[f.key] = sel;
        continue;
      }
      const inp = document.createElement('input');
      inp.type = f.type ?? 'text';
      inp.value = f.value ?? '';
      inp.placeholder = f.placeholder ?? '';
      inp.autocomplete = 'off';
      inp.spellcheck = false;
      if (f.maxLength) inp.maxLength = f.maxLength;
      if (f.min !== undefined) inp.min = String(f.min);
      if (f.max !== undefined) inp.max = String(f.max);
      if (f.type === 'number') inp.inputMode = 'numeric';
      if (f.upper) {
        inp.autocapitalize = 'characters';
        inp.addEventListener('input', () => (inp.value = inp.value.toUpperCase()));
      }
      lab.appendChild(inp);
      box.appendChild(lab);
      inputs[f.key] = inp;
    }
    const err = document.createElement('div');
    err.className = 'lm-err';
    box.appendChild(err);
    const row = document.createElement('div');
    row.className = 'lm-row';
    const cancel = document.createElement('button');
    cancel.type = 'button';
    cancel.className = 'alt';
    cancel.textContent = 'Batal';
    const ok = document.createElement('button');
    ok.type = 'submit';
    ok.textContent = submitLabel;
    row.append(cancel, ok);
    box.appendChild(row);
    ov.appendChild(box);

    const done = (v: Record<string, string> | null) => {
      ov.remove();
      if (open === ov) open = null;
      resolve(v);
    };
    cancel.onclick = () => done(null);
    ov.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done(null);
    });
    box.onsubmit = async (e) => {
      e.preventDefault();
      const v: Record<string, string> = {};
      for (const k in inputs) v[k] = inputs[k].value.trim();
      if (validate) {
        ok.disabled = true;
        err.textContent = 'Menghubungkan...';
        const msg = await validate(v);
        ok.disabled = false;
        err.textContent = msg ?? '';
        if (msg) return;
      }
      done(v);
    };
    isolate(ov);
    document.body.appendChild(ov);
    open = ov;
    setTimeout(() => inputs[fields[0]?.key]?.focus(), 30);
  });
}

/** Kolom chat di bawah layar. Enter = kirim, Esc / kosong = tutup. */
export interface ChatTarget {
  pid: string;
  name: string;
}

export interface ChatOpts {
  targets: ChatTarget[];
  /** Penerima bisikan yang dipilih di awal (null = semua). */
  to?: string | null;
  emotes: { id: string; emoji: string; label: string }[];
  onSend: (text: string, to: string | null) => void;
  onEmote: (id: string) => void;
  onHistory: () => void;
  onClose: () => void;
  /** HP: jangan langsung munculkan keyboard (mungkin cuma mau emote). */
  autofocus: boolean;
}

/** Bilah chat: emote cepat (tombol besar), pilih penerima (semua / bisik), riwayat. */
export function chatInput(o: ChatOpts): void {
  ensureCss();
  if (open) return;
  const wrap = document.createElement('form');
  wrap.className = 'lm-chat';
  const emo = document.createElement('div');
  emo.className = 'emo';
  for (const e of o.emotes) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = e.emoji;
    b.title = e.label;
    b.setAttribute('aria-label', e.label);
    b.onclick = () => {
      o.onEmote(e.id);
      close();
    };
    emo.appendChild(b);
  }
  const ln = document.createElement('div');
  ln.className = 'ln';
  const sel = document.createElement('select');
  sel.setAttribute('aria-label', 'Kirim ke');
  const all = document.createElement('option');
  all.value = '';
  all.textContent = 'Semua';
  sel.appendChild(all);
  for (const t of o.targets) {
    const op = document.createElement('option');
    op.value = t.pid;
    op.textContent = `Bisik: ${t.name}`;
    sel.appendChild(op);
  }
  sel.value = o.to && o.targets.some((t) => t.pid === o.to) ? o.to : '';
  const inp = document.createElement('input');
  inp.maxLength = 120;
  inp.placeholder = 'Tulis pesan...';
  inp.autocomplete = 'off';
  inp.enterKeyHint = 'send';
  const btn = document.createElement('button');
  btn.type = 'submit';
  btn.textContent = 'Kirim';
  ln.append(sel, inp, btn);
  const ln2 = document.createElement('div');
  ln2.className = 'ln';
  const hist = document.createElement('button');
  hist.type = 'button';
  hist.className = 'alt';
  hist.textContent = 'Riwayat';
  const cls = document.createElement('button');
  cls.type = 'button';
  cls.className = 'alt';
  cls.textContent = 'Tutup';
  ln2.append(hist, cls);
  wrap.append(emo, ln, ln2);
  const close = () => {
    wrap.remove();
    if (open === wrap) open = null;
    o.onClose();
  };
  hist.onclick = () => {
    close();
    o.onHistory();
  };
  cls.onclick = close;
  wrap.onsubmit = (e) => {
    e.preventDefault();
    const t = inp.value.trim();
    if (t) o.onSend(t, sel.value || null);
    close();
  };
  wrap.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') close();
  });
  inp.addEventListener('blur', () => setTimeout(() => open === wrap && !wrap.contains(document.activeElement) && close(), 150));
  isolate(wrap);
  document.body.appendChild(wrap);
  open = wrap;
  if (o.autofocus) inp.focus();
}

/** Daftar teks hanya-baca (catatan kejadian). */
export function domList(title: string, rows: { text: string; sub?: string; mine?: boolean }[], empty = 'Belum ada kejadian.', scrollEnd = false): Promise<void> {
  ensureCss();
  open?.remove();
  return new Promise((resolve) => {
    const ov = document.createElement('div');
    ov.className = 'lm-ov';
    const box = document.createElement('div');
    box.className = 'lm-box';
    const h = document.createElement('h3');
    h.textContent = title;
    const list = document.createElement('div');
    list.className = 'lm-log';
    if (!rows.length) list.textContent = empty;
    for (const r of rows) {
      const d = document.createElement('div');
      if (r.mine) d.className = 'me';
      d.textContent = r.text;
      if (r.sub) {
        const sm = document.createElement('small');
        sm.textContent = ` ${r.sub}`;
        d.appendChild(sm);
      }
      list.appendChild(d);
    }
    const row = document.createElement('div');
    row.className = 'lm-row';
    const ok = document.createElement('button');
    ok.type = 'button';
    ok.textContent = 'Tutup';
    row.appendChild(ok);
    box.append(h, list, row);
    ov.appendChild(box);
    const done = () => {
      ov.remove();
      if (open === ov) open = null;
      resolve();
    };
    ok.onclick = done;
    ov.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') done();
    });
    isolate(ov);
    document.body.appendChild(ov);
    open = ov;
    if (scrollEnd) list.scrollTop = list.scrollHeight;
    setTimeout(() => ok.focus(), 30);
  });
}
