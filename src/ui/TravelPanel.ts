// Panel pos perjalanan cepat: beli pos (sekali per pos) dan pindah antar pos milik sendiri.
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { buyPost, ownedPosts, postNear, postPrice, POSTS, travel } from '../systems/VehicleSystem';
import type { ListItem } from './ListMenu';
import { MenuPanel } from './MenuPanel';

export class TravelPanel extends MenuPanel {
  constructor(
    ...a: [...ConstructorParameters<typeof MenuPanel>, { x: number; y: number }]
  ) {
    super(a[0], a[1], a[2]);
    this.from = a[3];
    this.rebuild();
  }
  private from: { x: number; y: number };

  private get here() {
    return postNear(this.from.x, this.from.y);
  }

  protected titleText(): string {
    return `Pos ${this.here?.name ?? ''}`;
  }

  protected infoText(): string {
    const h = this.here;
    if (!h) return 'Berdiri di dekat tiang pos.';
    if (!ownedPosts(ctx.state).includes(h.id)) return `Beli pos ini (${postPrice(h.id)}G) supaya bisa dipakai. Uangmu ${ctx.state.gold}G.`;
    return 'Pilih tujuan. Pos lain harus dibeli dulu di tiangnya.';
  }

  protected items(): ListItem[] {
    const st = ctx.state;
    const h = this.here;
    const own = ownedPosts(st);
    const items: ListItem[] = [];
    if (h && !own.includes(h.id)) {
      const price = postPrice(h.id);
      items.push({
        label: `Beli pos ${h.name}`,
        right: `${price}G`,
        enabled: st.gold >= price,
        onSelect: () => void this.op('veh', { op: 'buyPost', id: h.id }, () => buyPost(st, h.id), `Pos ${h.name} jadi milikmu.`),
      });
    } else if (h) {
      for (const p of POSTS) {
        if (p.id === h.id) continue;
        const mine = own.includes(p.id);
        items.push({
          label: p.name,
          right: mine ? 'pergi' : 'belum dibeli',
          enabled: mine,
          onSelect: async () => {
            const res = await this.op('veh', { op: 'travel', id: p.id }, () => {
              const r = travel(st, this.from, p.id);
              this.dest = r.to ?? null;
              return r.err;
            });
            if (!res) return;
            const to = (res.to as { x: number; y: number } | undefined) ?? this.dest;
            this.onClose();
            if (to) bus.emit(EV.TRAVEL_TO, to.x, to.y, p.name);
          },
        });
      }
    }
    items.push({ label: 'Tutup', onSelect: () => this.onClose() });
    return items;
  }
  private dest: { x: number; y: number } | null = null;
}
