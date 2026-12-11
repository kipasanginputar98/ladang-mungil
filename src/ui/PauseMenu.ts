// Menu jeda: lanjut, simpan, suara, keluar. Online: kode pemulihan + menu pemilik room.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { saveGame } from '../systems/SaveSystem';
import { FISH } from '../data';
import { recoveryCode } from '../net/config';
import { domForm, domList } from './DomForm';
import { chatOverlay, setChatOverlay } from './chatPrefs';
import type { RemoteInfo } from '../core/ctx';
import { fpsVisible, toggleFps } from './display';
import { ListMenu, type ListItem } from './ListMenu';
import type { Area, Modal } from './Modal';
import { panel, text } from './widgets';

interface RoomPlayer {
  id: string;
  name: string;
  region: string;
  online: boolean;
}

type Page =
  | { kind: 'main' }
  | { kind: 'manage'; players: RoomPlayer[] }
  | { kind: 'player'; p: RoomPlayer; players: RoomPlayer[]; confirm?: string }
  | { kind: 'people' }
  | { kind: 'person'; o: RemoteInfo };

export class PauseMenu implements Modal {
  private container: Phaser.GameObjects.Container;
  private menu!: ListMenu;
  private blocker: Phaser.GameObjects.Rectangle;
  private page: Page = { kind: 'main' };
  private busy = false;
  private pageNo = 0;

  constructor(
    private scene: Phaser.Scene,
    private A: Area,
    private onClose: () => void,
  ) {
    this.blocker = scene.add.rectangle(0, 0, scene.scale.width, scene.scale.height, 0x000000, 0.5).setOrigin(0).setDepth(90).setInteractive();
    this.container = scene.add.container(0, 0).setDepth(100);
    this.render();
  }

  private render(): void {
    const { scene, A } = this;
    const { s } = A;
    let items = this.items();
    // layar pendek (HP mendatar): bagi menu jadi beberapa halaman
    const fit = Math.max(4, Math.floor((A.h - 26 * A.s) / (14 * A.s)));
    if (items.length > fit) {
      const per = fit - 1;
      const pages = Math.ceil(items.length / per);
      this.pageNo %= pages;
      items = items.slice(this.pageNo * per, this.pageNo * per + per).concat({
        label: `Lainnya (${this.pageNo + 1}/${pages}) ›`,
        onSelect: () => {
          this.pageNo++;
          this.menu.index = 0;
          this.render();
        },
      });
    }
    const pg = this.page;
    const title = pg.kind === 'main' ? 'Jeda' : pg.kind === 'manage' ? 'Kelola room' : pg.kind === 'people' ? 'Pemain di room' : pg.kind === 'person' ? pg.o.name : pg.p.name;
    const w = Math.min(A.w, (this.page.kind === 'main' ? 130 : 160) * s);
    const h = items.length * 14 * s + 26 * s;
    const x = A.x + (A.w - w) / 2;
    const y = A.y + Math.max(0, (A.h - h) / 2);
    const idx = this.menu?.index ?? 0;
    this.menu?.destroy();
    this.container.removeAll(true);
    this.container.add(panel(scene, x, y, w, h, s));
    this.container.add(text(scene, x + w / 2, y + 7 * s, title, s, { color: '#f7c948' }).setOrigin(0.5, 0));
    const back = this.page.kind === 'main' ? () => this.onClose() : () => this.back();
    this.menu = new ListMenu(scene, x + 4 * s, y + 20 * s, w - 8 * s, items, s, back);
    this.menu.index = Math.min(idx, items.length - 1);
    this.menu.setItems(items);
    this.menu.container.setDepth(101);
  }

  private back(): void {
    this.pageNo = 0;
    if (this.page.kind === 'player') this.page = { kind: 'manage', players: this.page.players };
    else if (this.page.kind === 'person') this.page = { kind: 'people' };
    else this.page = { kind: 'main' };
    this.render();
  }

  private items(): ListItem[] {
    if (this.page.kind === 'manage') return this.manageItems(this.page.players);
    if (this.page.kind === 'player') return this.playerItems(this.page);
    if (this.page.kind === 'people') return this.peopleItems();
    if (this.page.kind === 'person') return this.personItems(this.page.o);
    const net = ctx.net;
    const items: ListItem[] = [{ label: 'Lanjut main', onSelect: () => this.onClose() }];
    const book = ctx.state.fishing?.book ?? {};
    items.push({ label: 'Skill & quest harian', onSelect: () => bus.emit(EV.OPEN_QUEST, false) });
    if (ctx.state.pet) items.push({ label: 'Peliharaan', right: ctx.state.pet.name, onSelect: () => bus.emit(EV.OPEN_PET) });
    if (Object.keys(ctx.state.vehicles?.owned ?? {}).length) items.push({ label: 'Kendaraan', right: 'V', onSelect: () => bus.emit(EV.OPEN_VEHICLE) });
    items.push({ label: 'Buku ikan', right: `${FISH.filter((f) => book[f.id]?.n).length}/${FISH.length}`, onSelect: () => bus.emit(EV.OPEN_FISHBOOK) });
    if (net) {
      items.push({ label: `Room: ${net.code}`, right: net.isPrivate ? 'privat' : 'publik', onSelect: () => bus.emit(EV.TOAST, `Bagikan kode ${net.code} ke teman supaya bisa bergabung.`) });
      items.push({ label: 'Pemain di room', right: `${net.others.length}`, onSelect: () => this.go({ kind: 'people' }) });
      if (net.trade || net.tradeInvite) items.push({ label: 'Tukar barang', right: net.trade ? 'berjalan' : 'ajakan', onSelect: () => bus.emit(EV.OPEN_TRADE) });
      items.push({ label: 'Notifikasi & kejadian', onSelect: () => void this.showLog() });
      if (net.settings.leaderboard !== false) items.push({ label: 'Papan peringkat', onSelect: () => bus.emit(EV.OPEN_LEADERBOARD) });
      items.push({
        label: 'Chat di layar',
        right: chatOverlay() ? 'Nyala' : 'Mati',
        onSelect: () => {
          setChatOverlay(!chatOverlay());
          this.render();
        },
      });
      items.push({ label: 'Kode pemulihan akun', onSelect: () => void this.showRecovery() });
      if (net.isOwner) items.push({ label: 'Kelola room', right: 'pemilik', onSelect: () => void this.openManage() });
    } else
      items.push({
        label: 'Simpan sekarang',
        onSelect: () => {
          bus.emit(EV.TOAST, saveGame(ctx.slot, ctx.state) ? 'Tersimpan.' : 'Gagal menyimpan.');
        },
      });
    items.push(
      {
        label: `Suara: ${ctx.audio.muted ? 'Mati' : 'Nyala'}`,
        onSelect: () => {
          ctx.audio.setMuted(!ctx.audio.muted);
          this.render();
        },
      },
      {
        label: `Tampilkan FPS: ${fpsVisible() ? 'Ya' : 'Tidak'}`,
        onSelect: () => {
          toggleFps(this.scene.game);
          this.render();
        },
      },
      { label: net ? 'Keluar dari room' : 'Simpan & ke menu', onSelect: () => bus.emit(EV.QUIT_TO_MENU) },
    );
    return items;
  }

  private async showLog(): Promise<void> {
    const r = await this.call('log', {});
    if (!r) return;
    const st = ctx.net?.settings;
    const rows = ((r.log as { at: number; text: string; mine: boolean }[]) ?? []).map((e) => ({
      text: e.text,
      mine: e.mine,
      sub: new Date(e.at).toLocaleString('id-ID', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }),
    }));
    const head = st ? `Pencurian: ${st.allowSteal ? 'diizinkan' : 'dimatikan'} · masa panen pemilik ${st.exclusiveMin} menit` : '';
    const time = (at: number) => new Date(at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
    const notes = [...(ctx.net?.notes ?? [])].reverse().map((n) => ({ text: n.text, sub: time(n.at) }));
    const all = [...(head ? [{ text: head, sub: '' }] : []), ...(notes.length ? [{ text: '— Notifikasi sesi ini —', sub: '' }, ...notes] : []), ...(rows.length ? [{ text: '— Kejadian di kebun —', sub: '' }, ...rows] : [])];
    await domList('Notifikasi & kejadian', all);
  }

  private async showRecovery(): Promise<void> {
    await domForm(
      'Kode pemulihan',
      [{ key: 'code', label: 'Catat kode ini. Di HP/browser lain buka menu utama > Kode pemulihan akun, lalu tempel kode ini.', value: recoveryCode(), maxLength: 40 }],
      'Tutup',
    );
  }

  private go(p: Page): void {
    this.page = p;
    this.pageNo = 0;
    if (this.menu) this.menu.index = 0;
    this.render();
  }

  // ---------- pemain lain: bisik, bisukan, blokir ----------
  private peopleItems(): ListItem[] {
    const net = ctx.net!;
    const items: ListItem[] = net.others.slice(0, 7).map((o) => ({
      label: o.name,
      right: net.blocked.includes(o.pid) ? 'diblokir' : net.muted.has(o.pid) ? 'dibisukan' : '',
      onSelect: () => this.go({ kind: 'person', o }),
    }));
    if (!items.length) items.push({ label: 'Belum ada pemain lain', enabled: false, onSelect: () => {} });
    items.push({ label: '‹ Kembali', onSelect: () => this.back() });
    return items;
  }

  private personItems(o: RemoteInfo): ListItem[] {
    const net = ctx.net!;
    const blocked = net.blocked.includes(o.pid);
    const muted = net.muted.has(o.pid);
    return [
      {
        label: 'Bisik',
        enabled: !blocked,
        onSelect: () => {
          this.onClose();
          bus.emit(EV.OPEN_CHAT, o.pid);
        },
      },
      {
        label: 'Ajak tukar barang',
        enabled: !blocked,
        onSelect: async () => {
          if (await this.call('trade', { op: 'invite', pid: o.pid })) bus.emit(EV.TOAST, `Ajakan dikirim ke ${o.name}. Menunggu jawaban...`);
        },
      },
      {
        label: muted ? 'Batal bisukan' : 'Bisukan (sesi ini)',
        onSelect: () => {
          if (muted) net.muted.delete(o.pid);
          else net.muted.add(o.pid);
          bus.emit(EV.TOAST, muted ? `${o.name} tidak dibisukan lagi.` : `Chat dan emote ${o.name} disembunyikan sampai kamu keluar room.`);
          this.render();
        },
      },
      {
        label: blocked ? 'Buka blokir' : 'Blokir',
        onSelect: async () => {
          if (await this.call('block', { pid: o.pid, on: !blocked }))
            bus.emit(EV.TOAST, blocked ? `${o.name} tidak diblokir lagi.` : `${o.name} diblokir: chat, bisikan, dan emotenya tidak sampai ke kamu.`);
          this.render();
        },
      },
      { label: '‹ Kembali', onSelect: () => this.back() },
    ];
  }

  // ---------- menu pemilik ----------
  private async call(type: string, payload: Record<string, unknown>): Promise<Record<string, unknown> | null> {
    if (!ctx.net || this.busy) return null;
    this.busy = true;
    const r = await ctx.net.request(type, payload);
    this.busy = false;
    if (r.err) {
      ctx.audio.play('error');
      bus.emit(EV.TOAST, String(r.err));
      return null;
    }
    return r;
  }

  private async openManage(): Promise<void> {
    const r = await this.call('mod', { op: 'list' });
    if (!r || ctx.modal !== 'pause') return;
    this.pageNo = 0;
    this.page = { kind: 'manage', players: (r.players as RoomPlayer[]) ?? [] };
    this.menu.index = 0;
    this.render();
  }

  private manageItems(players: RoomPlayer[]): ListItem[] {
    const net = ctx.net!;
    const st = net.settings;
    const items: ListItem[] = [
      {
        label: 'Izinkan pencurian',
        right: st.allowSteal ? 'Ya' : 'Tidak',
        onSelect: async () => {
          if (await this.call('mod', { op: 'settings', allowSteal: !st.allowSteal })) this.render();
        },
      },
      {
        label: 'Masa panen pemilik',
        right: `${st.exclusiveMin} mnt`,
        onSelect: async () => {
          const f = await domForm('Masa panen pemilik', [{ key: 'm', label: 'Menit setelah matang yang hanya boleh dipanen pemilik kebun (0-60)', type: 'number', value: String(st.exclusiveMin), min: 0, max: 60 }], 'Simpan', (v) => {
            const n = Number(v.m);
            return Number.isInteger(n) && n >= 0 && n <= 60 ? null : 'Isi angka 0 sampai 60.';
          });
          if (f && (await this.call('mod', { op: 'settings', exclusiveMin: Number(f.m) }))) this.render();
        },
      },
    ];
    if (net.isPrivate)
      items.push({
        label: 'Papan peringkat',
        right: st.leaderboard !== false ? 'Aktif' : 'Mati',
        onSelect: async () => {
          if (await this.call('mod', { op: 'settings', leaderboard: st.leaderboard === false })) this.render();
        },
      });
    if (net.isPrivate)
      for (const p of players.slice(0, 8))
        items.push({
          label: p.name,
          right: p.online ? 'online' : 'offline',
          onSelect: () => {
            this.page = { kind: 'player', p, players };
            this.render();
          },
        });
    else items.push({ label: 'Kelola pemain: khusus room privat', enabled: false, onSelect: () => {} });
    items.push({ label: '‹ Kembali', onSelect: () => this.back() });
    return items;
  }

  private playerItems(pg: Extract<Page, { kind: 'player' }>): ListItem[] {
    const isMe = ctx.state.region === pg.p.region;
    const confirmItem = (op: string, label: string, ask: string, done: () => void): ListItem => ({
      label: pg.confirm === op ? ask : label,
      right: pg.confirm === op ? 'YA' : '',
      enabled: op === 'reset' || !isMe,
      onSelect: async () => {
        if (pg.confirm !== op) {
          pg.confirm = op;
          return this.render();
        }
        pg.confirm = undefined;
        const r = await this.call('mod', { op, pid: pg.p.id, region: pg.p.region });
        if (r) done();
        this.render();
      },
    });
    return [
      confirmItem('reset', 'Kosongkan ladangnya', 'Yakin kosongkan ladang?', () => bus.emit(EV.TOAST, `Ladang ${pg.p.name} dikosongkan.`)),
      confirmItem('kick', 'Keluarkan (10 menit)', 'Yakin keluarkan?', () => {
        bus.emit(EV.TOAST, `${pg.p.name} dikeluarkan.`);
        this.page = { kind: 'manage', players: pg.players.map((x) => (x.id === pg.p.id ? { ...x, online: false } : x)) };
      }),
      confirmItem('remove', 'Hapus pemain & datanya', 'Yakin hapus? Tidak bisa batal', () => {
        bus.emit(EV.TOAST, `${pg.p.name} dihapus dari room.`);
        this.page = { kind: 'manage', players: pg.players.filter((x) => x.id !== pg.p.id) };
      }),
      { label: '‹ Kembali', onSelect: () => this.back() },
    ];
  }

  update(): void {
    this.menu.update();
  }

  destroy(): void {
    this.menu.destroy();
    this.container.destroy(true);
    this.blocker.destroy();
  }
}
