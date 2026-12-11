// Panel tukar barang dua arah (online). Semua perubahan dikirim ke server; server yang menukar.
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { ITEMS } from '../data';
import { offerText, TRADE, tradeable, type Offer } from '../systems/TradeSystem';
import { domForm } from './DomForm';
import type { ListItem } from './ListMenu';
import { MenuPanel } from './MenuPanel';

export class TradePanel extends MenuPanel {
  private picking = false;

  constructor(...a: ConstructorParameters<typeof MenuPanel>) {
    super(...a);
    this.rebuild();
  }

  /** Dipanggil saat keadaan tukar berubah. */
  refresh(): void {
    this.rebuild();
  }

  protected back(): void {
    if (this.picking) {
      this.picking = false;
      this.rebuild(true);
    } else this.onClose();
  }

  protected titleText(): string {
    const net = ctx.net;
    if (net?.trade) return `Tukar dengan ${net.trade.other.name}`;
    if (net?.tradeInvite) return 'Ajakan tukar barang';
    return 'Tukar barang';
  }

  protected infoText(): string {
    const t = ctx.net?.trade;
    if (this.picking) return 'Pilih barang dari tas untuk ditawarkan.';
    if (t) {
      if (t.ready[0] && t.ready[1]) return 'Keduanya terkunci. Periksa lagi, lalu pilih "Setuju tukar".';
      return 'Atur tawaran, lalu kunci. Kalau tawaran berubah, kunci dilepas lagi.';
    }
    const inv = ctx.net?.tradeInvite;
    if (inv) return `${inv.name} mengajakmu tukar barang.`;
    return 'Tidak ada tukar barang yang berjalan.';
  }

  private async send(op: string, payload: Record<string, unknown> = {}): Promise<boolean> {
    return !!(await this.op('trade', { op, ...payload }, () => 'Hanya untuk mode online.'));
  }

  private setOffer(o: Offer): void {
    void this.send('offer', { offer: o });
  }

  protected items(): ListItem[] {
    const net = ctx.net;
    if (!net) return [{ label: 'Tutup', onSelect: () => this.onClose() }];
    const t = net.trade;
    if (!t) {
      const inv = net.tradeInvite;
      if (!inv) return [{ label: 'Tutup', onSelect: () => this.onClose() }];
      return [
        { label: 'Terima', onSelect: () => void this.send('accept', { pid: inv.pid }) },
        {
          label: 'Tolak',
          onSelect: async () => {
            await this.send('decline', { pid: inv.pid });
            net.tradeInvite = null;
            this.onClose();
          },
        },
      ];
    }
    const mine = t.mine;
    if (this.picking) {
      const items: ListItem[] = [];
      const seen = new Set<string>();
      for (const sl of ctx.state.inventory) {
        if (!sl || seen.has(sl.id) || !tradeable(sl.id)) continue;
        seen.add(sl.id);
        const have = ctx.state.inventory.reduce((n, x) => n + (x?.id === sl.id ? x.qty : 0), 0);
        const used = mine.items.find((x) => x.id === sl.id)?.qty ?? 0;
        items.push({
          label: `${ITEMS[sl.id].name}`,
          right: `${have - used} tersisa`,
          enabled: have - used > 0 && (used > 0 || mine.items.length < TRADE.maxStacks),
          onSelect: async () => {
            let qty = 1;
            if (have - used > 1) {
              const f = await domForm(`Tawarkan ${ITEMS[sl.id].name}`, [{ key: 'q', label: `Jumlah (1-${have - used})`, type: 'number', value: String(have - used), min: 1, max: have - used }], 'Tambah', (v) => {
                const n = Number(v.q);
                return Number.isInteger(n) && n >= 1 && n <= have - used ? null : `Isi 1 sampai ${have - used}.`;
              });
              if (!f) return;
              qty = Number(f.q);
            }
            this.picking = false;
            const list = mine.items.map((x) => ({ ...x }));
            const e = list.find((x) => x.id === sl.id);
            if (e) e.qty += qty;
            else list.push({ id: sl.id, qty });
            this.setOffer({ items: list, gold: mine.gold });
          },
        });
      }
      if (!items.length) items.push({ label: 'Tidak ada barang yang bisa ditukar.', enabled: false, onSelect: () => {} });
      items.push({ label: '‹ Kembali', onSelect: () => this.back() });
      return items;
    }
    const lock = (on: boolean) => (on ? ' [terkunci]' : '');
    return [
      { label: `Kamu: ${offerText(mine)}${lock(t.ready[0])}`, enabled: false, onSelect: () => {} },
      { label: `${t.other.name}: ${offerText(t.theirs)}${lock(t.ready[1])}`, enabled: false, onSelect: () => {} },
      { label: 'Tambah barang', enabled: !t.ready[0], onSelect: () => ((this.picking = true), this.rebuild(true)) },
      {
        label: 'Atur uang',
        right: `${mine.gold}G`,
        enabled: !t.ready[0],
        onSelect: async () => {
          const max = Math.min(TRADE.maxGold, ctx.state.gold);
          const f = await domForm('Uang yang ditawarkan', [{ key: 'g', label: `Jumlah (0-${max})`, type: 'number', value: String(mine.gold), min: 0, max }], 'Simpan', (v) => {
            const n = Number(v.g);
            return Number.isInteger(n) && n >= 0 && n <= max ? null : `Isi 0 sampai ${max}.`;
          });
          if (f) this.setOffer({ items: mine.items, gold: Number(f.g) });
        },
      },
      { label: 'Kosongkan tawaran', enabled: !t.ready[0] && (mine.items.length > 0 || mine.gold > 0), onSelect: () => this.setOffer({ items: [], gold: 0 }) },
      { label: t.ready[0] ? 'Buka kunci' : 'Kunci tawaran', onSelect: () => void this.send('ready', { on: !t.ready[0] }) },
      {
        label: t.confirm[0] ? 'Menunggu persetujuan...' : 'Setuju tukar',
        enabled: t.ready[0] && t.ready[1] && !t.confirm[0],
        onSelect: () => void this.send('confirm'),
      },
      {
        label: 'Batalkan',
        onSelect: async () => {
          await this.send('cancel');
          net.trade = null;
          bus.emit(EV.NET_TRADE);
          this.onClose();
        },
      },
    ];
  }
}
