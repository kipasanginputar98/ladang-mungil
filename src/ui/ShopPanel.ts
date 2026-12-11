// Kios: tab Beli (benih sesuai musim) dan Jual (hasil panen).
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { ITEMS } from '../data';
import { itemIcon } from '../art/generate';
import { buy, capLeft, sellAt, shopStock } from '../systems/EconomySystem';
import { nextRod, rodOf, upgradeRod } from '../systems/FishingSystem';
import { buyAnimal, nextPenUpgrade, penCapacity, upgradePen } from '../systems/AnimalSystem';
import { ANIMALS, FEED, FISHING, FURNITURE, ONLINE } from '../data';
import { seasonName } from '../systems/TimeSystem';
import { nextPickaxe, pickaxeDef, upgradePickaxe } from '../systems/MiningSystem';
import { countItem } from '../systems/InventorySystem';
import { buyVehicle } from '../systems/VehicleSystem';
import { nextTool, toolDef, upgradeTool } from '../systems/CraftSystem';
import { PETS, VEHICLES } from '../data';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { button, panel, text, type Button } from './widgets';
import { unitPrice } from '../systems/ProgressSystem';
import { buyPet } from '../systems/PetSystem';
import { domForm } from './DomForm';

type Tab = 'buy' | 'animal' | 'fish' | 'furn' | 'tools' | 'sell';
/** Tab 'Alat': upgrade beliung (+ pertahanan kebun di mode online). */
const tabsNow = (): Tab[] => ['buy', 'animal', 'fish', 'furn', 'tools', 'sell'];

export class ShopPanel implements Modal {
  private container: Phaser.GameObjects.Container;
  private menu: ListMenu;
  private tab: Tab = 'buy';
  private page = 0;
  private goldText: Phaser.GameObjects.Text;
  private tabs: Button[] = [];
  private blocker: Phaser.GameObjects.Rectangle;

  constructor(
    scene: Phaser.Scene,
    A: Area,
    private onClose: () => void,
  ) {
    const { s } = A;
    const w = Math.min(A.w, 200 * s);
    const h = Math.min(A.h, 160 * s);
    const x = A.x + (A.w - w) / 2;
    const y = A.y + (A.h - h) / 2;
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.4).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.container.add(panel(scene, x, y, w, h, s));
    this.container.add(text(scene, x + 6 * s, y + 6 * s, `Kios Benih (${seasonName(ctx.state)})`, s, { color: '#f7c948' }));
    this.goldText = text(scene, x + w - 6 * s, y + 6 * s, '', s, { color: '#f7c948' }).setOrigin(1, 0);
    this.container.add(this.goldText);
    const gap = 3 * s;
    const TABS = tabsNow();
    const tw = (w - 12 * s - gap * (TABS.length - 1)) / TABS.length;
    const ty = y + 18 * s;
    const labels: Record<Tab, string> = { buy: 'Benih', animal: 'Ternak', fish: 'Ikan', furn: 'Perabot', tools: 'Alat', sell: 'Jual' };
    this.tabs = TABS.map((t, i) => button(scene, x + 6 * s + i * (tw + gap), ty, tw, 13 * s, labels[t], s, () => this.setTab(t)));
    this.tabs.forEach((b) => this.container.add(b.container));
    const close = button(scene, x + w - 18 * s, y + h - 18 * s, 13 * s, 13 * s, 'X', s, () => this.onClose(), { color: 0x8c3430 });
    this.container.add(close.container);
    this.container.add(text(scene, x + 6 * s, y + h - 12 * s, 'Kiri/kanan: ganti tab', s, { size: 0.7, color: '#bfb3d6' }).setOrigin(0, 0.5));
    this.menu = new ListMenu(scene, x + 6 * s, ty + 17 * s, w - 12 * s, [], s, () => this.onClose());
    this.menu.container.setDepth(101);
    this.rebuild();
  }

  private setTab(t: Tab): void {
    this.tab = t;
    this.page = 0;
    this.menu.index = 0;
    ctx.audio.play('click');
    this.rebuild();
  }

  private rebuild(): void {
    const st = ctx.state;
    this.goldText.setText(`${st.gold}G`);
    tabsNow().forEach((t, i) => this.tabs[i].setColor(this.tab === t ? 0x4f8fd6 : 0x3a2e52));
    let items: ListItem[];
    // online: perubahan lokal hanya prediksi; server memeriksa lalu mengirim uang/tas yang sah
    const net = (err: string | null, msg: Record<string, unknown>) => {
      if (!err) ctx.net?.send('shop', msg);
      return err;
    };
    const fail = (err: string | null) => {
      if (err) {
        ctx.audio.play('error');
        bus.emit(EV.TOAST, err);
      } else ctx.audio.play('coin');
      this.rebuild();
    };
    if (this.tab === 'animal') {
      const cap = penCapacity(st);
      const full = st.animals.length >= cap;
      items = ANIMALS.map((a) => ({
        label: `${a.name} (${st.animals.length}/${cap})`,
        right: `${a.price}G`,
        icon: `animal_${a.id}_0`,
        enabled: !full && st.gold >= a.price,
        onSelect: () => {
          const err = net(buyAnimal(st, a.id), { op: 'buyAnimal', id: a.id });
          fail(err);
          if (!err) bus.emit(EV.TOAST, `${a.name} sudah ada di kandang. Jangan lupa isi palung!`);
        },
      }));
      for (const k of PETS.kinds)
        items.push({
          label: `${k.name} (peliharaan)`,
          right: st.pet ? 'punya 1' : `${k.price}G`,
          icon: `pet_${k.id}_0`,
          enabled: !st.pet && st.gold >= k.price,
          onSelect: async () => {
            const f = await domForm(`Beri nama ${k.name.toLowerCase()}mu`, [
              { key: 'n', label: 'Nama', type: 'text', value: k.name, maxLength: PETS.nameMax },
              { key: 'c', label: 'Warna', type: 'select', options: PETS.colors.map((c, i) => [String(i), c.name] as [string, string]) },
            ], `Beli ${k.price}G`, (v) => (String(v.n).trim() ? null : 'Isi nama.'));
            if (!f) return;
            let err: string | null;
            if (ctx.net) err = ((await ctx.net.request('pet', { op: 'buy', kind: k.id, name: f.n, color: Number(f.c) })).err as string | null) ?? null;
            else err = buyPet(st, k.id, f.n, Number(f.c));
            fail(err);
            if (!err) {
              bus.emit(EV.STATE_CHANGED);
              bus.emit(EV.TOAST, `${st.pet?.name ?? k.name} sekarang ikut denganmu! Elus tiap hari (Menu > Peliharaan).`);
            }
          },
        });
      items.push(
        { label: 'Pakan x1', right: `${FEED.price}G`, icon: 'icon_pakan', enabled: st.gold >= FEED.price, onSelect: () => fail(net(buy(st, FEED.id, 1), { op: 'buy', id: FEED.id, qty: 1 })) },
        { label: 'Pakan x10', right: `${FEED.price * 10}G`, icon: 'icon_pakan', enabled: st.gold >= FEED.price * 10, onSelect: () => fail(net(buy(st, FEED.id, 10), { op: 'buy', id: FEED.id, qty: 10 })) },
      );
      const up = nextPenUpgrade(st);
      items.push(
        up
          ? { label: `Upgrade kandang (${cap}→${up.capacity})`, right: `${up.price}G`, enabled: st.gold >= up.price, onSelect: () => fail(net(upgradePen(st), { op: 'upgrade' })) }
          : { label: 'Kandang sudah maksimal', enabled: false, onSelect: () => {} },
      );
    } else if (this.tab === 'fish') {
      const nr = nextRod(st);
      const rodRow: ListItem = nr
        ? {
            label: `${nr.name} (${ITEMS[`ore_${nr.ore}`].name.replace('Bijih ', '')} ${countItem(st, `ore_${nr.ore}`)}/${nr.qty})`,
            right: `${nr.price}G`,
            icon: 'icon_rod',
            enabled: st.gold >= (nr.price ?? 0) && countItem(st, `ore_${nr.ore}`) >= (nr.qty ?? 0),
            onSelect: () => {
              const err = net(upgradeRod(st), { op: 'upgradeRod' });
              fail(err);
              if (!err) bus.emit(EV.TOAST, `${rodOf(st).name}! Bilah lebih lebar, ikan langka lebih sering.`);
            },
          }
        : { label: `${rodOf(st).name} (level tertinggi)`, icon: 'icon_rod', enabled: false, onSelect: () => {} };
      items = [rodRow];
      for (const b of FISHING.baits) {
        const id = `bait_${b.id}`;
        for (const q of [1, 10])
          items.push({ label: `${b.name} x${q}`, right: `${b.price * q}G`, icon: itemIcon(id), enabled: st.gold >= b.price * q, onSelect: () => fail(net(buy(st, id, q), { op: 'buy', id, qty: q })) });
      }
      for (const b of FISHING.bobbers) {
        const id = `bobber_${b.id}`;
        const own = st.fishing?.bobber === b.id || countItem(st, id) > 0;
        items.push({
          label: own ? `${b.name} ✓` : `${b.name} (joran lv${b.rod})`,
          right: own ? 'punya' : `${b.price}G`,
          icon: itemIcon(id),
          enabled: !own && st.gold >= b.price,
          onSelect: () => {
            const err = net(buy(st, id, 1), { op: 'buy', id, qty: 1 });
            fail(err);
            if (!err) bus.emit(EV.TOAST, `Pilih ${b.name} di tas lalu tekan aksi untuk memasangnya.`);
          },
        });
      }
    } else if (this.tab === 'furn') {
      items = FURNITURE.map((f) => {
        const id = `furn_${f.id}`;
        const where = f.place === 'in' ? 'dalam' : f.place === 'out' ? 'halaman' : 'dalam/halaman';
        return {
          label: `${f.name} (${where})`,
          right: `${f.price}G`,
          icon: itemIcon(id),
          enabled: st.gold >= f.price,
          onSelect: () => {
            const err = net(buy(st, id, 1), { op: 'buy', id, qty: 1 });
            fail(err);
            if (!err) bus.emit(EV.TOAST, f.place === 'out' ? `Pilih ${f.name} di tas lalu tekan aksi di halaman rumahmu.` : `Taruh ${f.name} lewat rumah > Dekorasi.`);
          },
        };
      });
    } else if (this.tab === 'tools') {
      const own = st.defense ?? {};
      const next = nextPickaxe(st);
      const pick: ListItem = next
        ? {
            label: `${next.name} (${next.qty} ${ITEMS[`ore_${next.ore}`].name.replace('Bijih ', '')} ${countItem(st, `ore_${next.ore}`)}/${next.qty})`,
            right: `${next.price}G`,
            icon: 'icon_pickaxe',
            enabled: st.gold >= (next.price ?? 0) && countItem(st, `ore_${next.ore}`) >= (next.qty ?? 0),
            onSelect: () => {
              const err = net(upgradePickaxe(st), { op: 'upgradePick' });
              fail(err);
              if (!err) bus.emit(EV.TOAST, `Beliung naik ke level ${st.pickaxe}. Pukulan lebih kuat!`);
            },
          }
        : { label: `${pickaxeDef(st).name} (level tertinggi)`, icon: 'icon_pickaxe', enabled: false, onSelect: () => {} };
      items = [pick];
      // upgrade alat berantai: tembaga -> besi -> emas, bayar uang + batangan dari tungku lebur
      for (const tool of ['hoe', 'can', 'axe']) {
        const nx = nextTool(st, tool);
        const cur = toolDef(st, tool)?.name ?? ITEMS[tool].name;
        if (!nx) {
          items.push({ label: `${cur} (level tertinggi)`, icon: itemIcon(tool), enabled: false, onSelect: () => {} });
          continue;
        }
        const have = countItem(st, nx.bar);
        items.push({
          label: `${nx.name} (batangan ${have}/${nx.qty})`,
          right: `${nx.price}G`,
          icon: itemIcon(tool),
          enabled: st.gold >= nx.price && have >= nx.qty,
          onSelect: () => {
            const err = net(upgradeTool(st, tool), { op: 'upgradeTool', id: tool });
            fail(err);
            if (!err) bus.emit(EV.TOAST, `${nx.name} siap dipakai!`);
          },
        });
      }
      // kendaraan: dibeli sekali, lalu dinaiki dengan V / tombol NAIK
      for (const vd of VEHICLES.vehicles) {
        const own = !!st.vehicles?.owned[vd.id];
        const mats = Object.entries(vd.cost);
        const matTxt = mats.map(([k, q]) => `${q} ${ITEMS[k]?.name ?? k}`).join(', ');
        items.push({
          label: own ? `${vd.name} ✓` : `${vd.name}${matTxt ? ` (+${matTxt})` : ''}`,
          right: own ? 'punya' : `${vd.price}G`,
          icon: `icon_veh_${vd.id}`,
          enabled: !own && st.gold >= vd.price && mats.every(([k, q]) => countItem(st, k) >= q),
          onSelect: () => {
            const err = net(buyVehicle(st, vd.id), { op: 'buyVehicle', id: vd.id });
            fail(err);
            if (!err) {
              bus.emit(EV.TOAST, `${vd.name} jadi milikmu! ${vd.desc} Tekan V / tombol NAIK.`);
              bus.emit(EV.STATE_CHANGED);
            }
          },
        });
      }
      if (ctx.net) items.push(...ONLINE.defense.map((d) => ({
        label: own[d.id] ? `${d.name} ✓` : d.name,
        right: own[d.id] ? 'terpasang' : `${d.price}G`,
        enabled: !own[d.id] && st.gold >= d.price,
        onSelect: () => {
          // prediksi lokal; server yang memastikan
          st.gold -= d.price;
          st.defense = { ...own, [d.id]: true };
          ctx.net?.send('shop', { op: 'buyDefense', id: d.id });
          ctx.audio.play('coin');
          bus.emit(EV.TOAST, `${d.name} terpasang. ${d.desc}`);
          this.rebuild();
        },
      })));
    } else if (this.tab === 'buy') {
      const stock = shopStock(st);
      items = stock.map((d) => ({
        label: d.name,
        right: `${d.buyPrice}G`,
        icon: itemIcon(d.id),
        enabled: st.gold >= d.buyPrice,
        onSelect: () => {
          const err = net(buy(st, d.id, 1), { op: 'buy', id: d.id, qty: 1 });
          if (err) {
            ctx.audio.play('error');
            bus.emit(EV.TOAST, err);
          } else ctx.audio.play('coin');
          this.rebuild();
        },
      }));
      if (!items.length) items = [{ label: 'Tidak ada benih musim ini.', enabled: false, onSelect: () => {} }];
    } else {
      items = [];
      st.inventory.forEach((slot, i) => {
        if (!slot) return;
        const d = ITEMS[slot.id];
        if (d.sellPrice <= 0) return;
        const left = capLeft(st, slot.id);
        items.push({
          label: left === Infinity ? `${d.name} x${slot.qty}` : `${d.name} x${slot.qty} (sisa jatah ${left})`,
          enabled: left > 0,
          right: `${unitPrice(st, d.id)}G`,
          icon: itemIcon(d.id),
          onSelect: () => {
            const g = sellAt(st, i, 1);
            if (g > 0) ctx.net?.send('shop', { op: 'sell', index: i });
            if (g > 0) ctx.audio.play('coin');
            this.rebuild();
          },
        });
      });
      if (!items.length) items = [{ label: 'Tidak ada yang bisa dijual.', enabled: false, onSelect: () => {} }];
    }
    // maksimal 6 baris per halaman supaya muat di layar HP; sisanya lewat baris "halaman berikut"
    const per = 6;
    const pages = Math.max(1, Math.ceil(items.length / per));
    this.page = Math.min(this.page, pages - 1);
    let shown = items.slice(this.page * per, this.page * per + per);
    if (pages > 1)
      shown = shown.concat({
        label: `Halaman ${this.page + 1}/${pages} ›`,
        onSelect: () => {
          this.page = (this.page + 1) % pages;
          this.menu.index = 0;
          this.rebuild();
        },
      });
    this.menu.setItems(shown);
  }

  /** Disimpan saat panel dibuka ulang karena ukuran layar berubah. */
  snapshot(): unknown {
    return { tab: this.tab, index: this.menu.index };
  }

  restore(v: unknown): void {
    const o = v as { tab: Tab; index: number };
    this.setTab(o.tab);
    this.menu.index = o.index;
    this.rebuild();
  }

  update(): void {
    const TABS = tabsNow();
    const i = TABS.indexOf(this.tab);
    if (ctx.input.consume('left')) this.setTab(TABS[(i + TABS.length - 1) % TABS.length]);
    if (ctx.input.consume('right')) this.setTab(TABS[(i + 1) % TABS.length]);
    this.menu.update();
  }

  destroy(): void {
    this.menu.destroy();
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
