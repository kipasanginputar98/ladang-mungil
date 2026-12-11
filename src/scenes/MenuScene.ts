// Menu utama: single-player (slot save: lanjut / baru / hapus), server publik, atau server privat.
import Phaser from 'phaser';
import { GAME_TITLE, SAVE_SLOTS, TILE } from '../config';
import { ctx } from '../core/ctx';
import { newGameState } from '../core/state';
import { SEASONS } from '../data';
import { deleteGame, lastSlot, listSlots, loadGame, saveGame } from '../systems/SaveSystem';
import { ListMenu, type ListItem } from '../ui/ListMenu';
import { isTouchDevice, uiScale, worldZoom } from '../ui/layout';
import { panel, text } from '../ui/widgets';
import { domForm, domFormOpen } from '../ui/DomForm';
import { lastRoom, normalizeRecovery, playerName, recoveryCode, restoreAccount, serverUrl, setPlayerName } from '../net/config';
import { createRoom, joinRoom, listRooms, netError, type NetSession, type PublicRoom } from '../net/NetSession';

type Page = 'main' | 'single' | 'public' | 'private';

export class MenuScene extends Phaser.Scene {
  private menu?: ListMenu;
  private confirmDelete = -1;
  private page: Page = 'main';
  private rooms: PublicRoom[] = [];
  private status = '';
  private joining = false;

  constructor() {
    super('Menu');
  }

  create(): void {
    this.page = 'main';
    this.status = '';
    this.joining = false;
    this.build();
    this.scale.on('resize', this.build, this);
    this.events.once('shutdown', () => this.scale.off('resize', this.build, this));
  }

  private build(): void {
    this.children.removeAll(true);
    this.menu = undefined;
    const w = this.scale.width;
    const h = this.scale.height;
    const s = uiScale(w, h, isTouchDevice());
    const z = worldZoom(w, h);

    // latar: rumput + beberapa tanaman
    this.add.tileSprite(0, 0, Math.ceil(w / z), Math.ceil(h / z), 'grass').setOrigin(0).setScale(z);
    const crops = ['crop_lobak_4', 'crop_tomat_4', 'crop_jagung_4', 'crop_tomat_3', 'crop_lobak_2'];
    for (let i = 0; i < 14; i++) {
      const x = ((i * 97) % Math.max(1, Math.floor(w / z / TILE))) * TILE + 8;
      const y = ((i * 53) % Math.max(1, Math.floor(h / z / TILE))) * TILE + 16;
      this.add.image(x * z, y * z, 'atlas', crops[i % crops.length]).setOrigin(0.5, 1).setScale(z).setAlpha(0.7);
    }
    this.add.rectangle(0, 0, w, h, 0x120c1a, 0.45).setOrigin(0);

    const title = text(this, w / 2, h * 0.16, GAME_TITLE, s, { size: 2.4, color: '#f7c948' }).setOrigin(0.5);
    this.tweens.add({ targets: title, y: title.y - s * 2, duration: 1400, yoyo: true, repeat: -1, ease: 'Sine.inOut' });
    text(this, w / 2, h * 0.16 + 20 * s, 'Game bertani kecil', s, { color: '#cfe8c0' }).setOrigin(0.5);

    const items = this.page === 'single' ? this.slotItems() : this.onlineItems();

    const pw = Math.min(w - 16, 170 * s);
    const ph = items.length * 14 * s + 10 * s;
    const px = (w - pw) / 2;
    const py = Math.max(h * 0.3, h / 2 - ph / 2);
    panel(this, px, py, pw, ph, s);
    if (this.status) text(this, w / 2, py - 3 * s, this.status, s, { size: 0.8, color: '#ffd28a', wrap: w - 24, align: 'center' }).setOrigin(0.5, 1);
    this.menu = new ListMenu(this, px + 4 * s, py + 5 * s, pw - 8 * s, items, s, this.page === 'main' ? undefined : () => this.go('main'));
    this.menu.index = this.page === 'single' ? Math.min(lastSlot(), items.length - 1) : 0;
    this.menu.setItems(items);

    const hint = isTouchDevice()
      ? 'Joystick kiri untuk jalan, tombol A untuk aksi'
      : 'WASD/panah: jalan  Spasi/klik: aksi  1-9: item  I: tas  T: chat  Esc: menu';
    text(this, w / 2, h - 10 * s, hint, s, { size: 0.8, color: '#cfe8c0', wrap: w - 20, align: 'center' }).setOrigin(0.5, 1);
  }

  private go(page: Page, status = ''): void {
    this.page = page;
    this.status = status;
    this.confirmDelete = -1;
    this.build();
  }

  // ---------- online ----------
  private onlineItems(): ListItem[] {
    const back: ListItem = { label: '‹ Kembali', onSelect: () => this.go('main') };
    if (this.page === 'main') {
      const items: ListItem[] = [
        { label: 'Single-player', right: 'offline', onSelect: () => this.go('single') },
        { label: 'Server publik', onSelect: () => this.openPublic() },
        { label: 'Server privat', onSelect: () => this.go('private') },
        { label: `Nama: ${playerName() || '(belum diisi)'}`, onSelect: () => void this.askName() },
        { label: 'Kode pemulihan akun', onSelect: () => void this.account() },
      ];
      const last = lastRoom();
      if (last) items.splice(1, 0, { label: `Sambung lagi: ${last.name}`, right: last.code, onSelect: () => void this.join(last.code, last.password) });
      return items;
    }
    if (this.page === 'public') {
      const items: ListItem[] = this.rooms.slice(0, 6).map((r) => ({
        label: r.name,
        right: `${r.clients}/${r.maxClients}`,
        enabled: r.clients < r.maxClients,
        onSelect: () => void this.join(r.roomId, ''),
      }));
      items.push(
        { label: '+ Buat room publik', onSelect: () => void this.createOnline(false) },
        { label: 'Muat ulang daftar', onSelect: () => this.openPublic() },
        back,
      );
      return items;
    }
    return [
      { label: '+ Buat room privat', onSelect: () => void this.createOnline(true) },
      { label: 'Gabung pakai kode', onSelect: () => void this.joinByCode() },
      back,
    ];
  }

  private requireServer(): boolean {
    if (serverUrl()) return true;
    this.go('main', 'Server online belum diatur untuk versi web ini.');
    return false;
  }

  private async askName(): Promise<boolean> {
    const r = await domForm('Nama pemain', [{ key: 'name', label: 'Nama (maks. 16 huruf)', value: playerName(), maxLength: 16 }], 'Simpan', (v) =>
      v.name.length < 2 ? 'Nama minimal 2 huruf.' : null,
    );
    if (r) setPlayerName(r.name);
    this.build();
    return !!r;
  }

  /** Lihat kode pemulihan, atau tempel kode dari perangkat lain untuk memakai akun yang sama. */
  private async account(): Promise<void> {
    const mine = recoveryCode();
    let restored = false;
    const r = await domForm(
      'Kode pemulihan',
      [{ key: 'code', label: 'Catat kode ini. Untuk memulihkan akun di HP/browser lain, ganti dengan kodemu lalu tekan Pakai.', value: mine, maxLength: 40 }],
      'Pakai',
      (v) => {
        const c = normalizeRecovery(v.code);
        if (!c) return 'Format kode salah. Contoh: ABCD-EFGH-JKLM-NPQR';
        if (c !== mine) {
          restoreAccount(c);
          restored = true;
        }
        return null;
      },
    );
    this.go('main', r && restored ? 'Akun dipulihkan. Masuk lagi ke room-mu untuk melanjutkan kebunmu.' : '');
  }

  private async ensureName(): Promise<boolean> {
    return playerName() ? true : this.askName();
  }

  private openPublic(): void {
    if (!this.requireServer()) return;
    this.rooms = [];
    this.go('public', 'Memuat daftar room...');
    listRooms()
      .then((r) => {
        this.rooms = r;
        if (this.page === 'public') this.go('public', r.length ? `${r.length} room terbuka` : 'Belum ada room publik. Buat yang pertama!');
      })
      .catch((e) => this.page === 'public' && this.go('public', netError(e)));
  }

  private async createOnline(isPrivate: boolean): Promise<void> {
    if (!this.requireServer() || !(await this.ensureName())) return;
    const fields = [
      { key: 'roomName', label: 'Nama room', value: `Ladang ${playerName()}`, maxLength: 24 },
      ...(isPrivate ? [{ key: 'password', label: 'Password (boleh kosong)', type: 'password' as const, maxLength: 32 }] : []),
      { key: 'maxPlayers', label: 'Maks. pemain (2-8)', type: 'number' as const, value: '4', min: 2, max: 8 },
      {
        key: 'allowSteal',
        label: 'Boleh ambil hasil kebun orang lain?',
        type: 'select' as const,
        value: isPrivate ? 'no' : 'yes',
        options: [['yes', 'Ya, izinkan pencurian'], ['no', 'Tidak']] as [string, string][],
      },
      { key: 'exclusiveMin', label: 'Masa panen pemilik (menit, 0-60)', type: 'number' as const, value: '10', min: 0, max: 60 },
    ];
    await domForm(isPrivate ? 'Buat room privat' : 'Buat room publik', fields, 'Buat', async (v) => {
      const max = Number(v.maxPlayers);
      if (!Number.isInteger(max) || max < 2 || max > 8) return 'Maks. pemain harus 2 sampai 8.';
      const ex = Number(v.exclusiveMin);
      if (!Number.isInteger(ex) || ex < 0 || ex > 60) return 'Masa panen pemilik harus 0 sampai 60 menit.';
      return this.connect(() =>
        createRoom({ roomName: v.roomName, isPrivate, password: v.password ?? '', maxPlayers: max, allowSteal: v.allowSteal === 'yes', exclusiveMin: ex }),
      );
    });
  }

  private async joinByCode(): Promise<void> {
    if (!this.requireServer() || !(await this.ensureName())) return;
    await domForm(
      'Gabung room',
      [
        { key: 'code', label: 'Kode room (6 huruf)', maxLength: 6, upper: true, placeholder: 'ABC123' },
        { key: 'password', label: 'Password (kalau ada)', type: 'password', maxLength: 32 },
      ],
      'Gabung',
      async (v) => {
        const code = v.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
        if (code.length !== 6) return 'Kode room harus 6 huruf/angka.';
        return this.connect(() => joinRoom(code, v.password));
      },
    );
  }

  private async join(code: string, password: string): Promise<void> {
    if (!this.requireServer() || !(await this.ensureName()) || this.joining) return;
    this.status = 'Menghubungkan...';
    this.build();
    const err = await this.connect(() => joinRoom(code, password));
    if (!err) return;
    if (/password/i.test(err)) {
      // room ber-password: minta password lalu coba lagi
      await domForm('Room ini memakai password', [{ key: 'password', label: 'Password', type: 'password', maxLength: 32 }], 'Gabung', (v) =>
        this.connect(() => joinRoom(code, v.password)),
      );
      return;
    }
    this.status = err;
    if (this.scene.isActive()) this.build();
  }

  /** Sambungkan; null = berhasil (scene pindah ke Farm), string = pesan error. */
  private async connect(fn: () => Promise<NetSession>): Promise<string | null> {
    if (this.joining) return 'Sedang menghubungkan...';
    this.joining = true;
    // state baru: diisi data dunia dari server saat 'welcome'
    ctx.state = newGameState();
    try {
      const n = await fn();
      ctx.net = n;
      ctx.slot = -1;
      ctx.modal = null;
      ctx.time.reset();
      this.cameras.main.fadeOut(250, 0, 0, 0);
      this.cameras.main.once('camerafadeoutcomplete', () => this.scene.start('Farm'));
      return null;
    } catch (e) {
      return netError(e);
    } finally {
      this.joining = false;
    }
  }

  // ---------- single-player ----------
  private slotItems(): ListItem[] {
    const slots = listSlots();
    const items: ListItem[] = [];
    for (let i = 0; i < SAVE_SLOTS; i++) {
      const env = slots[i];
      if (env) {
        const m = env.meta;
        items.push({
          label: `Slot ${i + 1}: ${SEASONS[m.season].name} H${m.day}`,
          right: `${m.gold}G`,
          onSelect: () => this.startGame(i, false),
        });
      } else {
        items.push({ label: `Slot ${i + 1}: Mulai baru`, onSelect: () => this.startGame(i, true) });
      }
    }
    const used = slots.map((e, i) => (e ? i : -1)).filter((i) => i >= 0);
    for (const i of used) {
      const confirming = this.confirmDelete === i;
      items.push({
        label: confirming ? `Yakin hapus slot ${i + 1}?` : `Hapus slot ${i + 1}`,
        right: confirming ? 'YA' : '',
        onSelect: () => {
          if (this.confirmDelete === i) {
            deleteGame(i);
            this.confirmDelete = -1;
          } else this.confirmDelete = i;
          this.build();
        },
      });
    }
    items.push({ label: '‹ Kembali', onSelect: () => this.go('main') });
    return items;
  }

  private startGame(slot: number, fresh: boolean): void {
    ctx.net?.leave();
    ctx.net = null;
    ctx.slot = slot;
    if (fresh) {
      ctx.state = newGameState();
      saveGame(slot, ctx.state);
    } else {
      const env = loadGame(slot);
      ctx.state = env ? env.state : newGameState();
    }
    ctx.modal = null;
    ctx.time.reset();
    this.cameras.main.fadeOut(250, 0, 0, 0);
    this.cameras.main.once('camerafadeoutcomplete', () => {
      this.scene.start('Farm');
    });
  }

  update(): void {
    if (domFormOpen()) return;
    this.menu?.update();
  }
}
