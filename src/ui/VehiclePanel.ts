// Panel kendaraan: naik/turun, ganti warna, isi bak gerobak.
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { ITEMS, VEHICLES, VEHICLE_BY_ID } from '../data';
import { itemIcon } from '../art/generate';
import { cartCap, cartPut, cartTake, paint, riding, vehicles } from '../systems/VehicleSystem';
import type { ListItem } from './ListMenu';
import { MenuPanel } from './MenuPanel';

type Page = { k: 'main' } | { k: 'paint'; id: string } | { k: 'cart' };

export class VehiclePanel extends MenuPanel {
  private page: Page = { k: 'main' };

  constructor(...a: ConstructorParameters<typeof MenuPanel>) {
    super(...a);
    this.rebuild();
  }

  snapshot(): unknown {
    return this.page;
  }

  restore(v: unknown): void {
    this.page = v as Page;
    this.rebuild(true);
  }

  protected titleText(): string {
    return this.page.k === 'paint' ? `Cat ${VEHICLE_BY_ID[this.page.id].name}` : this.page.k === 'cart' ? 'Bak gerobak' : 'Kendaraan';
  }

  protected infoText(): string {
    const st = ctx.state;
    if (this.page.k === 'paint') return `Ganti warna ${VEHICLES.paintPrice}G. Uangmu ${st.gold}G.`;
    if (this.page.k === 'cart') return `${vehicles(st).cart.filter(Boolean).length}/${cartCap(st)} slot terisi.`;
    const r = riding(st);
    return r ? `Sedang naik ${r.name}. Tekan V / TURUN untuk turun.` : 'Tekan V atau tombol NAIK untuk naik. Perahu dinaiki dari dermaga.';
  }

  protected back(): void {
    if (this.page.k === 'main') return this.onClose();
    this.page = { k: 'main' };
    this.rebuild(true);
  }

  private go(p: Page): void {
    this.page = p;
    ctx.audio.play('click');
    this.rebuild(true);
  }

  protected items(): ListItem[] {
    const st = ctx.state;
    const vs = vehicles(st);
    const back: ListItem = { label: '‹ Kembali', onSelect: () => this.back() };
    if (this.page.k === 'paint') {
      const id = this.page.id;
      return [
        ...VEHICLES.colors.map((c, i) => ({
          label: c.name,
          right: vs.owned[id]?.color === i ? 'dipakai' : `${VEHICLES.paintPrice}G`,
          enabled: vs.owned[id]?.color !== i,
          onSelect: () => void this.op('veh', { op: 'paint', id, color: i }, () => paint(st, id, i), `${VEHICLE_BY_ID[id].name} sekarang ${c.name.toLowerCase()}.`),
        })),
        back,
      ];
    }
    if (this.page.k === 'cart') {
      const items: ListItem[] = [];
      vs.cart.forEach((sl, j) => {
        if (sl) items.push({ label: `Ambil ${ITEMS[sl.id]?.name} x${sl.qty}`, icon: itemIcon(sl.id), onSelect: () => void this.op('veh', { op: 'cartTake', j }, () => cartTake(st, j)) });
      });
      st.inventory.forEach((sl, i) => {
        if (sl && ITEMS[sl.id]?.kind !== 'tool') items.push({ label: `Taruh ${ITEMS[sl.id]?.name} x${sl.qty}`, icon: itemIcon(sl.id), onSelect: () => void this.op('veh', { op: 'cartPut', i }, () => cartPut(st, i)) });
      });
      return [...items, back];
    }
    const r = riding(st);
    const items: ListItem[] = [];
    for (const v of VEHICLES.vehicles) {
      if (!vs.owned[v.id]) continue;
      const on = r?.id === v.id;
      items.push({
        label: on ? `Turun dari ${v.name}` : `Naik ${v.name}`,
        icon: `icon_veh_${v.id}`,
        right: `x${v.speed}`,
        enabled: !r || on,
        onSelect: () => {
          this.onClose();
          bus.emit(EV.RIDE, on ? null : v.id);
        },
      });
      items.push({ label: `Cat ${v.name}`, right: VEHICLES.colors[vs.owned[v.id].color]?.name, onSelect: () => this.go({ k: 'paint', id: v.id }) });
    }
    if (vs.owned.gerobak) items.push({ label: 'Bak gerobak', enabled: r?.id === 'gerobak', right: r?.id === 'gerobak' ? `${vs.cart.filter(Boolean).length}/${cartCap(st)}` : 'naik dulu', onSelect: () => this.go({ k: 'cart' }) });
    if (!items.length) items.push({ label: 'Belum punya kendaraan (beli di kios, tab Alat)', enabled: false, onSelect: () => {} });
    items.push({ label: 'Tutup', onSelect: () => this.onClose() });
    return items;
  }
}
