// Papan peringkat room (online). Data dari server: hanya nama & angka publik.
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import type { ListItem } from './ListMenu';
import { MenuPanel } from './MenuPanel';
import type { Area } from './Modal';

type Row = { pid: string; name: string; online: boolean; earned: number; skill: number; ach: number; fish: number };
const CATS: { key: keyof Row; name: string; unit: string }[] = [
  { key: 'earned', name: 'Total penjualan', unit: 'G' },
  { key: 'skill', name: 'Total level skill', unit: '' },
  { key: 'ach', name: 'Pencapaian', unit: '' },
  { key: 'fish', name: 'Ikan tertangkap', unit: '' },
];

export class LeaderboardPanel extends MenuPanel {
  private data: Row[] | null = null;
  private me = '';
  private cat = 0;
  private err = '';

  constructor(scene: Phaser.Scene, A: Area, onClose: () => void) {
    super(scene, A, onClose);
    this.rebuild();
    void this.load();
  }

  snapshot() {
    return { cat: this.cat };
  }
  restore(d: { cat?: number }) {
    this.cat = d?.cat ?? 0;
    this.rebuild();
  }

  private async load() {
    if (!ctx.net) return;
    const r = await ctx.net.request('lb', {});
    if (r.err) {
      this.err = String(r.err);
      bus.emit(EV.TOAST, this.err);
    } else {
      this.data = (r.rows as Row[]) ?? [];
      this.me = String(r.me ?? '');
    }
    this.rebuild();
  }

  protected titleText(): string {
    return `Peringkat: ${CATS[this.cat].name}`;
  }

  protected infoText(): string {
    if (this.err) return this.err;
    if (!this.data) return 'Memuat...';
    const c = CATS[this.cat];
    const sorted = this.sorted();
    const i = sorted.findIndex((r) => r.pid === this.me);
    return i >= 0 ? `Kamu peringkat ${i + 1} dari ${sorted.length} (${sorted[i][c.key]}${c.unit}).` : `${sorted.length} pemain di room ini.`;
  }

  private sorted(): Row[] {
    const k = CATS[this.cat].key;
    return [...(this.data ?? [])].sort((a, b) => (b[k] as number) - (a[k] as number) || a.name.localeCompare(b.name));
  }

  protected items(): ListItem[] {
    const c = CATS[this.cat];
    const items: ListItem[] = [
      {
        label: `Kategori: ${c.name} ›`,
        onSelect: () => {
          this.cat = (this.cat + 1) % CATS.length;
          this.rebuild(true);
        },
      },
    ];
    this.sorted()
      .slice(0, 10)
      .forEach((r, i) =>
        items.push({
          label: `${i + 1}. ${r.name}${r.pid === this.me ? ' (kamu)' : ''}${r.online ? ' •' : ''}`,
          right: `${r[c.key]}${c.unit}`,
          enabled: false,
          onSelect: () => {},
        }),
      );
    items.push({ label: 'Tutup', onSelect: () => this.onClose() });
    return items;
  }
}
