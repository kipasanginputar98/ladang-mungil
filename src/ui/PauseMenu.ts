// Menu jeda: lanjut, simpan, suara, keluar. Online: kode pemulihan + menu pemilik room.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { bus, EV } from '../core/events';
import { saveGame } from '../systems/SaveSystem';
import { FISH } from '../data';
import { recoveryCode } from '../net/config';
import { domForm, domList } from './DomForm';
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

type Page = { kind: 'main' } | { kind: 'manage'; players: RoomPlayer[] } | { kind: 'player'; p: RoomPlayer; players: RoomPlayer[]; confirm?: string };

export class PauseMenu implements Modal {
  private container: Phaser.GameObjects.Container;
  private menu!: ListMenu;
  private blocker: Phaser.GameObjects.Rectangle;
  private page: Page = { kind: 'main' };
  private busy = false;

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
    const items = this.items();
    const title = this.page.kind === 'main' ? 'Jeda' : this.page.kind === 'manage' ? 'Kelola room' : this.page.p.name;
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
    if (this.page.kind === 'player') this.page = { kind: 'manage', players: this.page.players };
    else this.page = { kind: 'main' };
    this.render();
  }

  private items(): ListItem[] {
    if (this.page.kind === 'manage') return this.manageItems(this.page.players);
    if (this.page.kind === 'player') return this.playerItems(this.page);
    const net = ctx.net;
    const items: ListItem[] = [{ label: 'Lanjut main', onSelect: () => this.onClose() }];
    const book = ctx.state.fishing?.book ?? {};
    items.push({ label: 'Buku ikan', right: `${FISH.filter((f) => book[f.id]?.n).length}/${FISH.length}`, onSelect: () => bus.emit(EV.OPEN_FISHBOOK) });
    if (net) {
      items.push({ label: `Room: ${net.code}`, right: net.isPrivate ? 'privat' : 'publik', onSelect: () => bus.emit(EV.TOAST, `Bagikan kode ${net.code} ke teman supaya bisa bergabung.`) });
      items.push({ label: 'Catatan kejadian', onSelect: () => void this.showLog() });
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
    await domList('Catatan kejadian', head ? [{ text: head, sub: '' }, ...rows] : rows);
  }

  private async showRecovery(): Promise<void> {
    await domForm(
      'Kode pemulihan',
      [{ key: 'code', label: 'Catat kode ini. Di HP/browser lain buka menu utama > Kode pemulihan akun, lalu tempel kode ini.', value: recoveryCode(), maxLength: 40 }],
      'Tutup',
    );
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
