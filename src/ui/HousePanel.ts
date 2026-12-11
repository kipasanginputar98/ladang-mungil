// Panel rumah: tampilan ruangan (furnitur + akuarium) dan menu tidur, dapur, peti, akuarium, dekorasi, upgrade.
// Pemilik bisa mengubah; tamu (kunjungan) hanya melihat. Online: semua perubahan lewat server ('house').
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { FISH_BY_ID, FURN_BY_ID, HOUSE, ITEMS, RECIPES } from '../data';
import type { Placed } from '../core/state';
import { itemIcon } from '../art/generate';
import {
  aquaCap,
  aquaPut,
  aquaTake,
  chestCap,
  chestPut,
  chestTake,
  has,
  house,
  nextChestUpgrade,
  nextTier,
  pickFurniture,
  placeFurniture,
  tierOf,
  upgradeChest,
  upgradeHouse,
} from '../systems/HouseSystem';
import { canCook, cook, needText } from '../systems/CookingSystem';
import { countItem } from '../systems/InventorySystem';
import { CRAFT, MACHINE_BY_ID } from '../data';
import { absMinute, buildMachine, collectMachine, craft, haveAll, machineReady, machines, needText as craftNeed, startMachine } from '../systems/CraftSystem';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { panel, text } from './widgets';

type Page = 'main' | 'kitchen' | 'chest' | 'aqua' | 'deco' | 'upgrade' | 'machines' | 'machine' | 'craft';

export interface VisitData {
  name: string;
  tier: number;
  room: Placed[];
  aquarium: string[];
}

const costText = (price: number, cost: Record<string, number> = {}) =>
  [...(price > 0 ? [`${price}G`] : []), ...Object.entries(cost).map(([id, n]) => `${n} ${ITEMS[id]?.name.replace('Bijih ', '') ?? id}`)].join(', ');

export class HousePanel implements Modal {
  private container: Phaser.GameObjects.Container;
  private roomLayer: Phaser.GameObjects.Container;
  private blocker: Phaser.GameObjects.Rectangle;
  private menu: ListMenu;
  private title: Phaser.GameObjects.Text;
  private hint: Phaser.GameObjects.Text;
  private page: Page = 'main';
  private pageNo = 0;
  private menuRows = 6;
  private machineK = 0;
  /** mode taruh furnitur: indeks tas yang dipilih */
  private placing: number | null = null;
  private cursor = { x: 0, y: 0 };
  private room = { x: 0, y: 0, cs: 8, w: 6, h: 4 };
  private busy = false;
  private fishImgs: Phaser.GameObjects.Image[] = [];

  constructor(
    private scene: Phaser.Scene,
    private A: Area,
    private onClose: () => void,
    private visit: VisitData | null = null,
  ) {
    const { s } = A;
    const w = Math.min(A.w, 230 * s);
    const h = Math.min(A.h, 190 * s);
    const x = A.x + (A.w - w) / 2;
    const y = A.y + (A.h - h) / 2;
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.45).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.container.add(panel(scene, x, y, w, h, s));
    this.title = text(scene, x + 6 * s, y + 6 * s, '', s, { color: '#f7c948' });
    this.container.add(this.title);
    // dua kolom kalau layar lebar, selain itu ruangan di atas dan menu di bawah
    const wide = w > h * 1.25;
    const roomW = wide ? w * 0.52 - 9 * s : w - 12 * s;
    const roomH = wide ? h - 40 * s : h * 0.38;
    const rx = x + 6 * s;
    const ry = y + 18 * s;
    this.room = { x: rx, y: ry, cs: 8, w: roomW, h: roomH };
    this.roomLayer = scene.add.container(0, 0).setDepth(100);
    const zone = scene.add.zone(rx, ry, roomW, roomH).setOrigin(0).setDepth(102).setInteractive();
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => this.tapRoom(p.x, p.y));
    this.container.add(zone);
    const mx = wide ? x + w * 0.52 : x + 6 * s;
    const my = wide ? ry : ry + roomH + 4 * s;
    const mw = wide ? w * 0.48 - 6 * s : w - 12 * s;
    this.hint = text(scene, x + 6 * s, y + h - 9 * s, '', s, { size: 0.65, color: '#bfb3d6', wrap: w - 12 * s }).setOrigin(0, 0.5);
    this.container.add(this.hint);
    // baris menu yang muat di atas teks petunjuk (baris 13s + jarak s)
    this.menuRows = Math.floor((y + h - 11 * s - my) / (14 * s));
    this.menu = new ListMenu(scene, mx, my, mw, [], s, () => this.back());
    this.menu.container.setDepth(101);
    this.rebuild();
  }

  private back(): void {
    if (this.placing !== null) {
      this.placing = null;
      return this.rebuild();
    }
    if (this.page === 'main' || this.visit) return this.onClose();
    this.page = this.page === 'machine' ? 'machines' : 'main';
    this.pageNo = 0;
    this.menu.index = 0;
    this.rebuild();
  }

  private go(p: Page): void {
    this.page = p;
    this.pageNo = 0;
    this.menu.index = 0;
    ctx.audio.play('click');
    this.rebuild();
  }

  /** Jalankan perubahan: offline langsung, online lewat server. */
  private async op(payload: Record<string, unknown>, local: () => string | null, ok?: string): Promise<void> {
    if (this.busy) return;
    let err: string | null;
    if (ctx.net) {
      this.busy = true;
      const r = await ctx.net.request('house', payload);
      this.busy = false;
      err = (r.err as string | null) ?? null;
    } else err = local();
    if (err) {
      ctx.audio.play('error');
      bus.emit(EV.TOAST, err);
    } else {
      ctx.audio.play('coin');
      if (ok) bus.emit(EV.TOAST, ok);
      bus.emit(EV.INVENTORY_CHANGED);
      bus.emit(EV.STATE_CHANGED);
      bus.emit(EV.NET_HOUSES);
    }
    this.rebuild();
  }

  // ---------- ruangan ----------
  private drawRoom(): void {
    const sc = this.scene;
    const s = this.A.s;
    const tier = this.visit ? this.visit.tier : tierOf(ctx.state).tier;
    const [cw, ch] = HOUSE.tiers[tier].room;
    const wallH = 2;
    const cs = Math.floor(Math.min(this.room.w / cw, this.room.h / (ch + wallH)));
    const ox = this.room.x + Math.floor((this.room.w - cs * cw) / 2);
    const oy = this.room.y + Math.floor((this.room.h - cs * (ch + wallH)) / 2) + cs * wallH;
    this.room.cs = cs;
    this.roomLayer.removeAll(true);
    this.fishImgs = [];
    const g = sc.add.graphics();
    // dinding & lantai
    g.fillStyle([0x8a6a40, 0xc8a878, 0xa8a8b4, 0xe8dcc8][tier], 1).fillRect(ox, oy - cs * wallH, cs * cw, cs * wallH);
    g.fillStyle(0x000000, 0.15).fillRect(ox, oy - 2 * s, cs * cw, 2 * s);
    for (let yy = 0; yy < ch; yy++)
      for (let xx = 0; xx < cw; xx++) g.fillStyle((xx + yy) % 2 ? 0xb08050 : 0xa07040, 1).fillRect(ox + xx * cs, oy + yy * cs, cs, cs);
    // akuarium di dinding
    const aqua = this.visit ? this.visit.aquarium : (house(ctx.state).aquarium ?? []);
    const aquaSlots = HOUSE.tiers[tier].aquarium;
    if (aquaSlots > 0) {
      const aw = Math.min(cs * cw - 4 * s, cs * 4);
      const ax = ox + (cs * cw - aw) / 2;
      const ay = oy - cs * wallH + 2 * s;
      g.fillStyle(0x5a3a22, 1).fillRect(ax - s, ay - s, aw + 2 * s, cs * wallH - 2 * s);
      g.fillStyle(0x4f8fd6, 1).fillRect(ax, ay, aw, cs * wallH - 4 * s);
      this.roomLayer.add(g);
      aqua.forEach((id, i) => {
        if (!FISH_BY_ID[id]) return;
        const img = sc.add.image(ax + 6 * s + ((i * 37) % Math.max(1, aw - 12 * s)), ay + 4 * s + ((i * 13) % Math.max(1, cs * wallH - 12 * s)), 'atlas', `icon_fish_${id}`).setScale((cs / 16) * 0.55);
        this.fishImgs.push(img);
        this.roomLayer.add(img);
      });
    } else this.roomLayer.add(g);
    const list = this.visit ? this.visit.room : house(ctx.state).room;
    const sorted = list.map((p, i) => ({ p, i })).sort((a, b) => (FURN_BY_ID[b.p.id]?.floor ? 1 : 0) - (FURN_BY_ID[a.p.id]?.floor ? 1 : 0) || a.p.y - b.p.y);
    for (const { p } of sorted) {
      if (!FURN_BY_ID[p.id]) continue;
      const img = sc.add.image(ox + p.x * cs, oy + (p.y + 1) * cs, 'atlas', `furn_${p.id}`).setOrigin(0, 1).setScale(cs / 16);
      this.roomLayer.add(img);
    }
    if (this.placing !== null) {
      const sl = ctx.state.inventory[this.placing];
      const f = sl ? FURN_BY_ID[sl.id.slice(5)] : null;
      if (f) {
        const cg = sc.add.graphics();
        cg.lineStyle(Math.max(1, s), 0xffe14a, 1).strokeRect(ox + this.cursor.x * cs, oy + this.cursor.y * cs, f.w * cs, cs);
        const ghost = sc.add.image(ox + this.cursor.x * cs, oy + (this.cursor.y + 1) * cs, 'atlas', `furn_${f.id}`).setOrigin(0, 1).setScale(cs / 16).setAlpha(0.6);
        this.roomLayer.add([ghost, cg]);
      }
    }
    (this.room as { ox?: number; oy?: number }).ox = ox;
    (this.room as { ox?: number; oy?: number }).oy = oy;
  }

  private cellAt(px: number, py: number): { x: number; y: number } | null {
    const r = this.room as { ox?: number; oy?: number; cs: number };
    const x = Math.floor((px - (r.ox ?? 0)) / r.cs);
    const y = Math.floor((py - (r.oy ?? 0)) / r.cs);
    const [cw, ch] = tierOf(ctx.state).room;
    if (x < 0 || y < 0 || x >= cw || y >= ch) return null;
    return { x, y };
  }

  private tapRoom(px: number, py: number): void {
    if (this.visit) return;
    const c = this.cellAt(px, py);
    if (!c) return;
    if (this.placing !== null) {
      this.cursor = c;
      this.placeHere();
      return;
    }
    if (this.page === 'deco') {
      const h = house(ctx.state);
      const idx = h.room.findIndex((p) => p.y === c.y && c.x >= p.x && c.x < p.x + (FURN_BY_ID[p.id]?.w ?? 1));
      if (idx >= 0) void this.op({ op: 'pick', where: 'room', idx }, () => pickFurniture(ctx.state, 'room', idx), `${FURN_BY_ID[h.room[idx].id].name} kembali ke tas. Pilih lagi untuk memindahkan.`);
    }
  }

  private placeHere(): void {
    const inv = this.placing!;
    const { x, y } = this.cursor;
    const sl = ctx.state.inventory[inv];
    const name = sl ? ITEMS[sl.id]?.name : '';
    void this.op({ op: 'place', where: 'room', inv, x, y }, () => placeFurniture(ctx.state, 'room', inv, x, y), `${name} ditaruh.`).then(() => {
      if (!ctx.state.inventory[inv]?.id.startsWith('furn_')) this.placing = null;
      this.rebuild();
    });
  }

  // ---------- menu ----------
  private rebuild(): void {
    const st = ctx.state;
    const t = this.visit ? HOUSE.tiers[this.visit.tier] : tierOf(st);
    this.title.setText(this.visit ? `${t.name} milik ${this.visit.name}` : `${t.name} (rumahmu)`);
    this.drawRoom();
    let items: ListItem[] = [];
    let hint = '';
    if (this.visit) {
      items = [{ label: 'Keluar', onSelect: () => this.onClose() }];
      hint = 'Kamu sedang berkunjung (hanya melihat).';
    } else if (this.placing !== null) {
      const sl = st.inventory[this.placing];
      items = [
        { label: `Taruh ${sl ? ITEMS[sl.id].name : ''} di sini`, onSelect: () => this.placeHere() },
        { label: 'Batal', onSelect: () => this.back() },
      ];
      hint = 'Ketuk lantai, atau pakai panah lalu Spasi.';
    } else if (this.page === 'main') {
      const h = house(st);
      items.push({ label: 'Tidur', onSelect: () => { this.onClose(); bus.emit(EV.OPEN_SLEEP); } });
      items.push({ label: 'Dapur (masak)', enabled: has(st, 'dapur'), right: has(st, 'dapur') ? '' : 'Rumah Kayu', onSelect: () => this.go('kitchen') });
      items.push({ label: 'Peti penyimpanan', enabled: chestCap(st) > 0, right: chestCap(st) > 0 ? `${h.chest.filter(Boolean).length}/${chestCap(st)}` : 'Rumah Kayu', onSelect: () => this.go('chest') });
      items.push({ label: 'Akuarium', enabled: aquaCap(st) > 0, right: aquaCap(st) > 0 ? `${h.aquarium.length}/${aquaCap(st)}` : 'Rumah Batu', onSelect: () => this.go('aqua') });
      items.push({ label: 'Mesin pengolah', right: `${machines(st).filter((m) => machineReady(st, m)).length || ''}`, onSelect: () => this.go('machines') });
      items.push({ label: 'Meja kerja', onSelect: () => this.go('craft') });
      items.push({ label: 'Dekorasi', onSelect: () => this.go('deco') });
      items.push({ label: nextTier(st) ? `Upgrade ke ${nextTier(st)!.name}` : 'Rumah sudah paling besar', enabled: !!nextTier(st), onSelect: () => this.go('upgrade') });
      if (ctx.net) {
        items.push({
          label: `Izinkan kunjungan: ${h.visit ? 'Ya' : 'Tidak'}`,
          onSelect: () => void this.op({ op: 'visit', on: !h.visit }, () => null, h.visit ? 'Rumahmu tertutup untuk tamu.' : 'Pemain lain sekarang bisa melihat rumahmu.'),
        });
      }
      hint = `Energi maksimal ${st.maxEnergy}. Furnitur halaman: pilih perabot di tas lalu tekan aksi di halaman rumah.`;
    } else if (this.page === 'kitchen') {
      items = RECIPES.cooking.map((r) => ({
        label: r.name,
        right: `+${r.energy}`,
        icon: `icon_food_${r.id}`,
        enabled: canCook(st, r),
        onSelect: () => void this.op({ op: 'cook', id: r.id }, () => cook(st, r.id), `${r.name} jadi! Pilih di tas lalu tekan aksi untuk makan.`),
      }));
      hint = this.recipeHint();
    } else if (this.page === 'chest') {
      const h = house(st);
      h.chest.forEach((sl, j) => {
        if (sl) items.push({ label: `Ambil ${ITEMS[sl.id]?.name} x${sl.qty}`, icon: itemIcon(sl.id), onSelect: () => void this.op({ op: 'take', j }, () => chestTake(st, j)) });
      });
      st.inventory.forEach((sl, i) => {
        if (sl && ITEMS[sl.id]?.kind !== 'tool') items.push({ label: `Simpan ${ITEMS[sl.id]?.name} x${sl.qty}`, icon: itemIcon(sl.id), onSelect: () => void this.op({ op: 'put', i }, () => chestPut(st, i)) });
      });
      const up = nextChestUpgrade(st);
      if (up) items.push({ label: `Perbesar peti +${up.slots}`, right: costText(up.price, up.cost), onSelect: () => void this.op({ op: 'chestUp' }, () => upgradeChest(st), 'Peti diperbesar.') });
      hint = `Peti ${h.chest.filter(Boolean).length}/${chestCap(st)} slot.`;
    } else if (this.page === 'machines') {
      const now = absMinute(st);
      machines(st).forEach((m, k) => {
        const def = MACHINE_BY_ID[m.id];
        if (!def) return;
        if (!m.out) items.push({ label: `${def.name}: kosong`, right: 'isi', onSelect: () => { this.machineK = k; this.go('machine'); } });
        else if (machineReady(st, m)) items.push({ label: `${def.name}: ${ITEMS[m.out]?.name} siap`, icon: itemIcon(m.out), right: 'ambil', onSelect: () => void this.op({ op: 'mtake', k }, () => collectMachine(st, k), `+1 ${ITEMS[m.out!]?.name}`) });
        else {
          const left = m.readyAt - now;
          items.push({ label: `${def.name}: ${ITEMS[m.out]?.name}`, icon: itemIcon(m.out), right: left >= 60 ? `${Math.ceil(left / 60)} jam` : `${left} mnt`, enabled: false, onSelect: () => {} });
        }
      });
      for (const def of CRAFT.machines) {
        const n = machines(st).filter((m) => m.id === def.id).length;
        if (n >= CRAFT.maxPerMachine) continue;
        items.push({ label: `Bangun ${def.name}`, right: costText(0, def.cost), enabled: haveAll(st, def.cost), onSelect: () => void this.op({ op: 'build', id: def.id }, () => buildMachine(st, def.id), `${def.name} siap dipakai.`) });
      }
      hint = 'Mesin bekerja sesuai jam game, juga saat kamu tidur. Barang olahan dijual lebih mahal dari bahannya.';
    } else if (this.page === 'machine') {
      const k = this.machineK;
      const m = machines(st)[k];
      const def = m ? MACHINE_BY_ID[m.id] : undefined;
      def?.recipes.forEach((r, ri) =>
        items.push({
          label: ITEMS[r.out]?.name ?? r.out,
          icon: itemIcon(r.out),
          right: `${Math.round(r.minutes / 60)} jam`,
          enabled: haveAll(st, r.in),
          onSelect: () => void this.op({ op: 'mstart', k, r: ri }, () => startMachine(st, k, ri), `${def.name} mulai membuat ${ITEMS[r.out]?.name}.`).then(() => this.go('machines')),
        }),
      );
      hint = def ? def.recipes.map((r) => `${ITEMS[r.out]?.name}: ${craftNeed(r.in)}`).join('; ') : '';
    } else if (this.page === 'craft') {
      for (const r of CRAFT.workbench)
        items.push({ label: r.name, icon: itemIcon(r.out), enabled: haveAll(st, r.need), right: haveAll(st, r.need) ? 'buat' : '', onSelect: () => void this.op({ op: 'craft', id: r.id }, () => craft(st, r.id), `${r.name} jadi!`) });
      hint = CRAFT.workbench.map((r) => `${r.name}: ${craftNeed(r.need)}`).join('; ');
    } else if (this.page === 'aqua') {
      const h = house(st);
      h.aquarium.forEach((id, k) => items.push({ label: `Ambil ${FISH_BY_ID[id]?.name}`, icon: `icon_fish_${id}`, onSelect: () => void this.op({ op: 'aquaTake', k }, () => aquaTake(st, k)) }));
      st.inventory.forEach((sl, i) => {
        if (sl?.id.startsWith('fish_')) items.push({ label: `Masukkan ${ITEMS[sl.id]?.name}`, icon: itemIcon(sl.id), onSelect: () => void this.op({ op: 'aquaPut', i }, () => aquaPut(st, i)) });
      });
      hint = `Akuarium ${h.aquarium.length}/${aquaCap(st)} ikan.`;
    } else if (this.page === 'deco') {
      st.inventory.forEach((sl, i) => {
        if (!sl?.id.startsWith('furn_')) return;
        const f = FURN_BY_ID[sl.id.slice(5)];
        if (!f || f.place === 'out') return;
        items.push({
          label: `Taruh ${f.name} x${sl.qty}`,
          icon: itemIcon(sl.id),
          onSelect: () => {
            this.placing = i;
            this.cursor = { x: 0, y: 0 };
            this.rebuild();
          },
        });
      });
      if (!items.length) items.push({ label: 'Belum ada perabot dalam ruangan di tas. Beli di kios tab Perabot.', enabled: false, onSelect: () => {} });
      hint = 'Ketuk perabot di ruangan untuk mengambilnya (lalu taruh lagi untuk memindah).';
    } else if (this.page === 'upgrade') {
      const nx = nextTier(st);
      if (nx) {
        const cost = nx.cost ?? {};
        items.push({ label: `${nx.name}: ${nx.price}G`, right: st.gold >= (nx.price ?? 0) ? 'ok' : `punya ${st.gold}G`, enabled: false, onSelect: () => {} });
        for (const [id, n] of Object.entries(cost)) items.push({ label: ITEMS[id]?.name ?? id, right: `${countItem(st, id)}/${n}`, icon: itemIcon(id), enabled: false, onSelect: () => {} });
        items.push({ label: 'Bangun sekarang', onSelect: () => void this.op({ op: 'upgrade' }, () => upgradeHouse(st), `Selamat! Rumahmu sekarang ${nx.name}.`).then(() => this.go('main')) });
        hint = `Membuka: ${nx.unlocks.join(', ') || 'ruangan lebih luas'}; energi maksimal +${nx.energy - tierOf(st).energy}, peti ${nx.chest}.`;
      }
    }
    if (this.page !== 'main' && !this.visit && this.placing === null) items.push({ label: '‹ Kembali', onSelect: () => this.back() });
    const fit = Math.max(3, this.menuRows);
    const per = items.length <= fit ? fit : fit - 1;
    const pages = Math.max(1, Math.ceil(items.length / per));
    this.pageNo = Math.min(this.pageNo, pages - 1);
    let shown = items.slice(this.pageNo * per, this.pageNo * per + per);
    if (pages > 1)
      shown = shown.concat({
        label: `Halaman ${this.pageNo + 1}/${pages} ›`,
        onSelect: () => {
          this.pageNo = (this.pageNo + 1) % pages;
          this.menu.index = 0;
          this.rebuild();
        },
      });
    this.menu.setItems(shown);
    this.hint.setText(hint);
  }

  /** Disimpan saat panel dibuka ulang karena ukuran layar berubah. */
  snapshot(): unknown {
    return { page: this.page, pageNo: this.pageNo, placing: this.placing, cursor: { ...this.cursor }, index: this.menu.index, machineK: this.machineK };
  }

  restore(v: unknown): void {
    const o = v as { page: Page; pageNo: number; placing: number | null; cursor: { x: number; y: number }; index: number; machineK: number };
    this.machineK = o.machineK ?? 0;
    this.page = o.page;
    this.pageNo = o.pageNo;
    this.placing = o.placing;
    this.cursor = o.cursor;
    this.menu.index = o.index;
    this.rebuild();
  }

  update(): void {
    const t = this.scene.time.now;
    this.fishImgs.forEach((img, i) => (img.x += Math.sin(t / 600 + i) * 0.15 * this.A.s));
    if (this.placing !== null) {
      const [cw, ch] = tierOf(ctx.state).room;
      const inp = ctx.input;
      let moved = false;
      if (inp.consume('left')) (this.cursor.x = Math.max(0, this.cursor.x - 1)), (moved = true);
      if (inp.consume('right')) (this.cursor.x = Math.min(cw - 1, this.cursor.x + 1)), (moved = true);
      if (inp.consume('up')) (this.cursor.y = Math.max(0, this.cursor.y - 1)), (moved = true);
      if (inp.consume('down')) (this.cursor.y = Math.min(ch - 1, this.cursor.y + 1)), (moved = true);
      if (moved) this.drawRoom();
      if (inp.consume('action')) this.placeHere();
      if (inp.consume('menu')) this.back();
      return;
    }
    this.menu.update();
    if (this.page === 'kitchen') this.hint.setText(this.recipeHint());
  }

  /** Bahan untuk resep yang sedang dipilih saja, supaya teks tidak menumpuk di HP. */
  private recipeHint(): string {
    const label = this.menu?.items[this.menu.index]?.label;
    const r = RECIPES.cooking.find((x) => x.name === label);
    return r ? `Bahan ${r.name}: ${needText(r)}. Energi +${r.energy}.` : '';
  }

  destroy(): void {
    this.menu.destroy();
    this.roomLayer.destroy(true);
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
