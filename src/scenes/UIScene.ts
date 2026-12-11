// Scene UI di atas dunia: HUD, hotbar, kontrol sentuh, toast, overlay malam, dan jendela modal.
import Phaser from 'phaser';
import { ctx, type ModalName } from '../core/ctx';
import { bus, EV } from '../core/events';
import { EVENTS, NPC, PROGRESS } from '../data';
import { nextFestival, todayEvent } from '../systems/EventSystem';
import { dayKeyOf, questLabel, skillLv } from '../systems/ProgressSystem';
import { DialogRunner } from '../systems/DialogSystem';
import { daylight } from '../systems/TimeSystem';
import { WEATHER_NAME, weatherOf } from '../systems/WeatherSystem';
import type { DaySummary } from '../systems/DaySystem';
import { Hud } from '../ui/Hud';
import { Hotbar } from '../ui/Hotbar';
import { TouchControls } from '../ui/TouchControls';
import { DialogBox, type DialogContent } from '../ui/DialogBox';
import { ShopPanel } from '../ui/ShopPanel';
import { BagPanel } from '../ui/BagPanel';
import { PauseMenu } from '../ui/PauseMenu';
import type { Area, Modal } from '../ui/Modal';
import { isTouchDevice, safeArea, uiScale } from '../ui/layout';
import { button, text } from '../ui/widgets';
import { chatInput, domFormOpen, domList } from '../ui/DomForm';
import { chatOverlay } from '../ui/chatPrefs';
import { CHAT, parseWhisper } from '../systems/ChatFilter';
import type { ChatMsg, NoteMsg } from '../core/ctx';
import { FishingOverlay } from '../ui/FishingOverlay';
import { FishBook } from '../ui/FishBook';
import { HousePanel, type VisitData } from '../ui/HousePanel';
import { VehiclePanel } from '../ui/VehiclePanel';
import { TravelPanel } from '../ui/TravelPanel';
import { QuestPanel } from '../ui/QuestPanel';
import type { Minigame } from '../systems/FishMinigame';
import { LeaderboardPanel } from '../ui/LeaderboardPanel';
import { TradePanel } from '../ui/TradePanel';
import { PetPanel } from '../ui/PetPanel';
import { MapPanel, type MapMarker } from '../ui/MapPanel';

export class UIScene extends Phaser.Scene {
  private s = 2;
  private overlay!: Phaser.GameObjects.Rectangle;
  private hud?: Hud;
  private hotbar?: Hotbar;
  private touch?: TouchControls;
  private modal: Modal | null = null;
  private reopen: (() => void) | null = null;
  private sizeKey = '';
  private toastY = 0;
  private toasts: Phaser.GameObjects.Text[] = [];
  private area!: Area;
  private cleanup: (() => void)[] = [];
  private fixed: Phaser.GameObjects.GameObject[] = [];
  // ---- online ----
  private roomInfo?: Phaser.GameObjects.Text;
  private chatLines: { t: Phaser.GameObjects.Text; until: number }[] = [];
  private chatY = 0;
  private netBanner?: Phaser.GameObjects.Text;
  private sleepBox: DialogBox | null = null;
  private fishUi: FishingOverlay | null = null;

  constructor() {
    super('UI');
  }

  private progState: object | null = null;
  private progCache = '';

  /** Beri tahu saat skill naik level atau quest harian selesai. */
  private watchProgress(): void {
    const st = ctx.state;
    const lv = PROGRESS.skills.map((k) => skillLv(st, k.id));
    const qs = st.quests?.day === dayKeyOf(st) ? st.quests.list.map((q) => (q.progress >= q.n ? 1 : 0)) : [];
    const key = `${dayKeyOf(st)}|${lv.join(',')}|${qs.join('')}|${st.ach?.done.length ?? 0}`;
    if (this.progState !== st || !this.progCache) {
      this.progState = st;
      this.progCache = key;
      return;
    }
    if (key === this.progCache) return;
    const [oldDay, oldLv, oldQ, oldAch] = this.progCache.split('|');
    for (const id of (st.ach?.done ?? []).slice(Number(oldAch) || 0)) {
      const a = EVENTS.achievements.find((x) => x.id === id);
      if (a) {
        ctx.audio.play('coin');
        this.toast(`Pencapaian: ${a.name}! +${a.reward}G`, 2600);
      }
    }
    this.progCache = key;
    const before = oldLv.split(',').map(Number);
    PROGRESS.skills.forEach((k, i) => {
      if (lv[i] > before[i]) {
        ctx.audio.play('coin');
        const perkTxt = lv[i] >= 10 && before[i] < 10 ? ' Perk baru: ' + k.perk10 : lv[i] >= 5 && before[i] < 5 ? ' Perk baru: ' + k.perk5 : '';
        this.toast(`${k.name} naik ke level ${lv[i]}!${perkTxt}`);
      }
    });
    if (oldDay === dayKeyOf(st)) {
      qs.forEach((d, i) => {
        if (d && oldQ[i] !== '1') this.toast(`Quest selesai: ${questLabel(st.quests!.list[i].type, st.quests!.list[i].n)}. Ambil hadiah di papan desa.`);
      });
    }
  }

  create(): void {
    this.input.addPointer(2);
    this.cleanup = [];
    this.overlay = this.add.rectangle(0, 0, 10, 10, 0x000000, 0).setOrigin(0).setDepth(-10);
    this.build();
    this.scale.on('resize', this.onResize, this);
    this.cleanup.push(() => this.scale.off('resize', this.onResize, this));

    const on = (ev: string, fn: (...a: never[]) => void) => {
      bus.on(ev, fn, this);
      this.cleanup.push(() => bus.off(ev, fn, this));
    };
    on(EV.STATE_CHANGED, () => {
      this.hud?.refresh();
      this.touch?.refresh();
      this.watchProgress();
    });
    on(EV.INVENTORY_CHANGED, () => {
      this.hotbar?.refresh();
      this.touch?.refresh();
      this.watchProgress();
    });
    on(EV.TOAST, (msg: string) => this.toast(msg));
    on(EV.OPEN_DIALOG, () => this.openNpcDialog());
    on(EV.OPEN_SHOP, () => { this.open('shop', new ShopPanel(this, this.area, () => this.close())); this.reopen = () => bus.emit(EV.OPEN_SHOP); });
    on(EV.OPEN_BAG, () => { this.open('bag', new BagPanel(this, this.area, () => this.close())); this.reopen = () => bus.emit(EV.OPEN_BAG); });
    on(EV.OPEN_PAUSE, () => this.open('pause', new PauseMenu(this, this.area, () => this.close())));
    on(EV.OPEN_SLEEP, () => this.openSleep());
    on(EV.OPEN_HOUSE, (visit: VisitData | null) => {
      this.closeModalSilently();
      this.open('house', new HousePanel(this, this.area, () => this.close(), visit));
      this.reopen = () => bus.emit(EV.OPEN_HOUSE, visit);
    });
    on(EV.OPEN_VEHICLE, () => {
      this.closeModalSilently();
      this.open('vehicle', new VehiclePanel(this, this.area, () => this.close()));
      this.reopen = () => bus.emit(EV.OPEN_VEHICLE);
    });
    on(EV.OPEN_QUEST, (atBoard: boolean) => {
      this.closeModalSilently();
      this.open('quest', new QuestPanel(this, this.area, () => this.close(), atBoard));
      this.reopen = () => bus.emit(EV.OPEN_QUEST, atBoard);
    });
    on(EV.OPEN_LEADERBOARD, () => {
      this.closeModalSilently();
      this.open('quest', new LeaderboardPanel(this, this.area, () => this.close()));
      this.reopen = () => bus.emit(EV.OPEN_LEADERBOARD);
    });
    on(EV.OPEN_MAP, () => {
      this.closeModalSilently();
      const farm = this.scene.get('Farm') as unknown as { mapMarkers?: () => MapMarker[] };
      this.open('map', new MapPanel(this, this.area, () => this.close(), () => farm.mapMarkers?.() ?? []));
      this.reopen = () => bus.emit(EV.OPEN_MAP);
    });
    on(EV.OPEN_PET, () => {
      this.closeModalSilently();
      this.open('pet', new PetPanel(this, this.area, () => this.close()));
      this.reopen = () => bus.emit(EV.OPEN_PET);
    });
    on(EV.OPEN_TRADE, () => {
      this.closeModalSilently();
      this.open('trade', new TradePanel(this, this.area, () => this.close()));
      this.reopen = () => bus.emit(EV.OPEN_TRADE);
    });
    on(EV.TRADE_INVITE, (inv: { name: string }) => {
      if (!ctx.modal || ctx.modal === 'pause') bus.emit(EV.OPEN_TRADE);
      else this.toast(`${inv.name} mengajakmu tukar barang. Buka Menu > Tukar barang.`, 3000);
    });
    on(EV.NET_TRADE, () => {
      const open = this.modal instanceof TradePanel;
      if (open) {
        if (!ctx.net?.trade && !ctx.net?.tradeInvite) this.close();
        else (this.modal as TradePanel).refresh();
      } else if (ctx.net?.trade && (!ctx.modal || ctx.modal === 'pause')) bus.emit(EV.OPEN_TRADE);
    });
    on(EV.OPEN_TRAVEL, (from: { x: number; y: number }) => {
      this.closeModalSilently();
      this.open('travel', new TravelPanel(this, this.area, () => this.close(), from));
      this.reopen = () => bus.emit(EV.OPEN_TRAVEL, from);
    });
    on(EV.OPEN_FISHBOOK, () => {
      this.closeModalSilently();
      this.open('book', new FishBook(this, this.area, () => this.close()));
      this.reopen = () => bus.emit(EV.OPEN_FISHBOOK);
    });
    on(EV.NEW_DAY, (sum: DaySummary) => this.onNewDay(sum));
    on(EV.FISH_GAME, (g: Minigame | null) => {
      this.fishUi?.destroy(this);
      this.fishUi = g ? new FishingOverlay(this, g, this.s) : null;
    });
    this.cleanup.push(() => {
      this.fishUi?.destroy(this);
      this.fishUi = null;
    });
    if (ctx.net) {
      on(EV.NET_CHAT, (m: ChatMsg) => this.addChat(m));
      on(EV.NET_NOTE, (n: NoteMsg) => this.toast(n.text));
      on(EV.OPEN_CHAT, (to: string | null) => this.openChat(to));
      on(EV.NET_SLEEPERS, (a: number, t: number, n: number) => this.sleepBox?.show(this.sleepContent(a, t, n)));
      on(EV.NET_NEWDAY, () => this.closeModalSilently());
      on(EV.NET_STATUS, (st: string, msg?: string) => this.onNetStatus(st, msg));
      const onKey = (e: KeyboardEvent) => {
        if ((e.key === 't' || e.key === 'T') && !ctx.modal && !ctx.busy && !domFormOpen()) {
          e.preventDefault();
          this.openChat();
        }
      };
      window.addEventListener('keydown', onKey);
      this.cleanup.push(() => window.removeEventListener('keydown', onKey));
    }

    // klik mouse / tap di dunia (bukan di tombol UI)
    this.input.on('pointerdown', (p: Phaser.Input.Pointer, over: Phaser.GameObjects.GameObject[]) => {
      if (over.length > 0 || ctx.modal || ctx.busy) return;
      if (p.wasTouch && this.touch?.claims(p)) return;
      if (!p.wasTouch && p.button !== 0) return;
      bus.emit(EV.WORLD_CLICK, p.x, p.y);
    });

    this.events.once('shutdown', () => {
      this.closeModalSilently();
      this.touch?.destroy();
      this.touch = undefined;
      this.cleanup.forEach((f) => f());
      this.input.removeAllListeners();
    });
  }

  // ---------- layout ----------
  /** Phaser kadang memicu resize tanpa perubahan ukuran (HP); jangan bangun ulang UI kalau sama. */
  private onResize(): void {
    const ins = safeArea();
    const key = `${this.scale.width}x${this.scale.height}:${ins.top},${ins.bottom},${ins.left},${ins.right}`;
    if (key === this.sizeKey) return;
    this.build();
  }

  private build(): void {
    {
      const ins0 = safeArea();
      this.sizeKey = `${this.scale.width}x${this.scale.height}:${ins0.top},${ins0.bottom},${ins0.left},${ins0.right}`;
    }
    const w = this.scale.width;
    const h = this.scale.height;
    const touch = isTouchDevice();
    const s = (this.s = uiScale(w, h, touch));
    const ins = safeArea();
    const m = 4 * s;
    const L = ins.left + m;
    const R = w - ins.right - m;
    const Tp = ins.top + m;
    const B = h - ins.bottom - m;

    // ukuran layar berubah (rotasi / bilah alamat HP): panel yang sedang terbuka dibuka lagi
    const reopen = this.modal ? this.reopen : null;
    const snap = (this.modal as { snapshot?: () => unknown } | null)?.snapshot?.();
    this.closeModalSilently();
    this.fixed.forEach((o) => o.destroy());
    this.fixed = [];
    this.hud?.container.destroy(true);
    this.hotbar?.container.destroy(true);
    this.touch?.destroy();
    this.touch = undefined;

    this.overlay.setSize(w, h);
    this.area = { x: L, y: Tp, w: R - L, h: B - Tp, s };

    this.hud = new Hud(this, L, Tp, s);

    // tombol kanan atas (menu & tas) — berguna di desktop dan HP
    const bs = 16 * s;
    const menuBtn = button(this, R - bs, Tp, bs, bs, '≡', s, () => ctx.input.tap('menu'));
    this.fixed.push(menuBtn.container);
    if (ctx.net) {
      const chatW = 26 * s;
      const chatBtn = button(this, R - bs - (touch ? 0 : bs + 2 * s) - chatW - 2 * s, Tp, chatW, bs, 'Chat', s, () => this.openChat());
      this.fixed.push(chatBtn.container);
    }
    if (!touch) {
      const bagBtn = button(this, R - bs * 2 - 2 * s, Tp, bs, bs, 'I', s, () => ctx.input.tap('bag'));
      this.fixed.push(bagBtn.container);
    }
    {
      // tombol peta: kiri tombol chat (online) atau kiri tombol tas/menu
      const mapW = 24 * s;
      const right = R - bs - (touch ? 0 : bs + 2 * s) - (ctx.net ? 26 * s + 2 * s : 0);
      const mapBtn = button(this, right - mapW - 2 * s, Tp, mapW, bs, 'Peta', s, () => bus.emit(EV.OPEN_MAP));
      this.fixed.push(mapBtn.container);
    }

    const hbW = Hotbar.width(s);
    const hbH = Hotbar.height(s);
    let hbX = (w - hbW) / 2;
    let hbY = B - hbH;

    if (touch) {
      const joyR = 24 * s;
      const actR = 19 * s;
      const bagR = 11 * s;
      const sideW = joyR * 2 + m * 2;
      let ctrlY: number;
      if (w - ins.left - ins.right - sideW * 2 >= hbW) {
        ctrlY = B - joyR; // landscape: kontrol di sudut, hotbar di tengah bawah
      } else {
        ctrlY = hbY - m * 2 - joyR; // portrait: kontrol di atas hotbar
      }
      hbX = Math.max(L, hbX);
      const joy = { x: L + joyR + m, y: ctrlY, r: joyR };
      const act = { x: R - actR - m, y: ctrlY + joyR - actR, r: actR };
      const bag = { x: act.x - actR - bagR - 2 * m, y: act.y - actR - bagR + 4 * s, r: bagR };
      const ride = { x: act.x + 4 * s, y: act.y - actR - bagR - 6 * s, r: bagR };
      const zone = { x: 0, y: h * 0.35, w: w * 0.5, h: h * 0.65 };
      this.touch = new TouchControls(this, s, { joy, act, bag, ride, zone });
    }
    this.hotbar = new Hotbar(this, hbX, hbY, s);
    this.toastY = Tp + this.hud.height + 4 * s;
    if (ctx.net) {
      this.roomInfo = text(this, L, Tp + this.hud.height + 2 * s, '', s, { size: 0.8, color: '#cfe8ff' });
      this.fixed.push(this.roomInfo);
      this.chatY = Tp + this.hud.height + 12 * s;
      // tata ulang (mis. layar diputar): buat ulang baris chat dengan ukuran baru, jangan dibuang
      const old = this.chatLines.map((c) => ({ str: c.t.text, color: c.t.style.color, until: c.until }));
      this.chatLines.forEach((c) => c.t.destroy());
      this.chatLines = old.map((o) => ({
        t: text(this, this.area.x, 0, o.str, s, { size: 0.8, color: String(o.color), wrap: Math.min(this.area.w * 0.6, 160 * s) }).setDepth(150),
        until: o.until,
      }));
      this.layoutChat();
      this.netBanner = text(this, w / 2, h / 2, '', s, { color: '#ffd28a', align: 'center', wrap: w - 40 })
        .setOrigin(0.5)
        .setDepth(300)
        .setVisible(!!ctx.net.down);
      if (ctx.net.down) this.netBanner.setText('Koneksi terputus, menyambung ulang...');
      this.fixed.push(this.netBanner);
    }
    if (reopen) {
      reopen();
      if (snap !== undefined) (this.modal as { restore?: (v: unknown) => void } | null)?.restore?.(snap);
    }
  }

  // ---------- online ----------
  private openChat(to: string | null = null): void {
    const net = ctx.net;
    if (!net || (ctx.modal && ctx.modal !== 'pause')) return;
    if (ctx.modal === 'pause') this.close();
    ctx.modal = 'pause'; // bekukan pemain selama mengetik
    const names = new Map(net.others.map((o) => [o.pid, o.name]));
    chatInput({
      targets: [...names].map(([pid, name]) => ({ pid, name })),
      to,
      emotes: CHAT.emotes,
      autofocus: !isTouchDevice(),
      onSend: (t, toPid) => {
        // "/w Nama pesan" juga bisa dipakai untuk berbisik
        const w = parseWhisper(t);
        if (w) {
          const hit = [...names].find(([, n]) => n.toLowerCase() === w.to.toLowerCase()) ?? [...names].find(([, n]) => n.toLowerCase().startsWith(w.to.toLowerCase()));
          if (!hit) return this.toast(`Tidak ada pemain bernama ${w.to} di room.`);
          return net.chat(w.text, hit[0]);
        }
        net.chat(t, toPid);
      },
      onEmote: (id) => net.emote(id),
      onHistory: () => void this.showHistory(),
      onClose: () => {
        if (ctx.modal === 'pause' && !this.modal) ctx.modal = null;
      },
    });
  }

  private chatLine(m: ChatMsg): string {
    if (m.w) return m.pid === ctx.net?.pid ? `[bisik ke ${m.w.name}] ${m.text}` : `[bisik dari ${m.name}] ${m.text}`;
    return `${m.name}: ${m.text}`;
  }

  private async showHistory(): Promise<void> {
    const net = ctx.net;
    if (!net) return;
    const fmt = (at?: number) => (at ? new Date(at).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }) : '');
    ctx.modal = 'pause';
    await domList('Riwayat chat', net.history.map((m) => ({ text: this.chatLine(m), sub: fmt(m.at), mine: !!m.w })), 'Belum ada chat.', true);
    if (ctx.modal === 'pause' && !this.modal) ctx.modal = null;
  }

  private addChat(m: ChatMsg): void {
    if (!chatOverlay()) return;
    const s = this.s;
    const t = text(this, this.area.x, 0, this.chatLine(m), s, {
      size: 0.8,
      color: m.w ? '#ffb0e0' : '#ffffff',
      wrap: Math.min(this.area.w * 0.6, 160 * s),
    }).setDepth(150);
    this.chatLines.push({ t, until: this.time.now + 12000 });
    while (this.chatLines.length > 5) this.chatLines.shift()!.t.destroy();
    this.layoutChat();
    ctx.audio.play('click');
  }

  private layoutChat(): void {
    let y = this.chatY;
    for (const c of this.chatLines) {
      c.t.setY(y);
      y += c.t.height + this.s;
    }
  }

  private sleepContent(asleep: number, total: number, need = total): DialogContent {
    return {
      text:
        need < total
          ? `Tidur... (${asleep}/${total}, butuh ${need})\nRoom publik: hari berganti saat separuh pemain tidur, atau otomatis jam 02:00. Yang masih bangun tidak pingsan.`
          : `Menunggu pemain lain tidur... (${asleep}/${total})\nHari berganti saat semua tidur, atau otomatis jam 02:00.`,
      choices: [
        {
          label: 'Bangun lagi',
          onSelect: () => {
            ctx.net?.send('sleep', { on: false });
            this.close();
          },
        },
      ],
    };
  }

  private onNetStatus(st: string, msg?: string): void {
    if (!this.netBanner) return;
    if (st === 'drop') {
      ctx.input.releaseAll();
      this.netBanner.setText('Koneksi terputus, menyambung ulang...').setVisible(true);
    } else if (st === 'ok') {
      this.netBanner.setVisible(false);
      this.toast('Tersambung lagi.');
    } else if (st === 'lost') {
      this.closeModalSilently();
      this.netBanner.setText(`${msg ?? 'Koneksi terputus.'}\nKembali ke menu...`).setVisible(true);
      this.time.delayedCall(2500, () => bus.emit(EV.QUIT_TO_MENU));
    }
  }

  // ---------- modal ----------
  private open(name: Exclude<ModalName, null>, m: Modal): void {
    this.closeModalSilently();
    ctx.modal = name;
    this.modal = m;
    ctx.input.releaseAll();
    this.touch?.setVisible(false);
    ctx.audio.play('click');
  }

  private close(): void {
    this.closeModalSilently();
    bus.emit(EV.MODAL_CLOSED);
  }

  private closeModalSilently(): void {
    this.sleepBox = null;
    this.reopen = null;
    if (this.modal) {
      this.modal.destroy();
      this.modal = null;
    }
    if (ctx.modal) {
      ctx.modal = null;
      this.touch?.setVisible(true);
      this.hotbar?.refresh();
    }
  }

  private openNpcDialog(): void {
    const runner = new DialogRunner(NPC, ctx.state);
    const toContent = (): DialogContent | null => {
      if (!runner.node) return null;
      return {
        name: NPC.name,
        text: runner.text(),
        choices: runner.choices().map((c) => ({
          label: c.text,
          onSelect: () => {
            // online: server menjalankan dialog yang sama & mengirim efeknya (hadiah, pertemanan)
            ctx.net?.send('choose', { i: runner.choices().indexOf(c) });
            runner.choose(c);
            const next = toContent();
            if (next) box.show(next);
            else this.close();
          },
        })),
      };
    };
    ctx.net?.send('talk');
    runner.start();
    const first = toContent();
    if (!first) return;
    const box = new DialogBox(this, this.area, first, () => this.close());
    this.open('dialog', box);
  }

  private openSleep(): void {
    const box = new DialogBox(
      this,
      this.area,
      {
        text: 'Tidur sekarang dan akhiri hari ini?',
        choices: [
          {
            label: 'Tidur',
            onSelect: () => {
              this.close();
              bus.emit(EV.REQUEST_SLEEP);
              if (ctx.net) {
                const total = ctx.net.playerCount;
                const box = new DialogBox(this, this.area, this.sleepContent(1, total, ctx.net.isPrivate ? total : Math.max(1, Math.ceil(total / 2))), () => {});
                this.open('sleep', box);
                this.sleepBox = box;
              }
            },
          },
          { label: 'Belum', onSelect: () => this.close() },
        ],
      },
      () => this.close(),
    );
    this.open('sleep', box);
  }

  private onNewDay(sum: DaySummary): void {
    this.hud?.refresh();
    this.hotbar?.refresh();
    const parts = [sum.title];
    if (sum.seasonChanged) parts.push('Musim berganti!');
    const wx = weatherOf(ctx.state);
    if (wx !== 'cerah') parts.push(`${WEATHER_NAME[wx]}: ladang tersiram otomatis`);
    if (sum.produced > 0) parts.push(`${sum.produced} produk ternak siap diambil`);
    if (sum.hungry > 0) parts.push(`${sum.hungry} hewan kelaparan!`);
    if (sum.petGift) parts.push(sum.petGift);
    if (sum.earned > 0) {
      parts.push(`Penjualan: +${sum.earned}G`);
      ctx.audio.play('coin');
    }
    this.time.delayedCall(900, () => this.toast(parts.join(' · '), 3200));
    const ev = todayEvent(ctx.state);
    const nf = nextFestival(ctx.state);
    if (ev) this.time.delayedCall(1400, () => this.toast(`${ev.festival ? 'Hari ini ' : 'Event hari ini: '}${ev.name}! ${ev.desc}`, 3600));
    else if (nf && nf.inDays === 1) this.time.delayedCall(1400, () => this.toast(`Besok ${nf.name}!`, 2600));
  }

  // ---------- toast ----------
  private toast(msg: string, ms = 2000): void {
    const s = this.s;
    const t = text(this, this.scale.width / 2, this.toastY, msg, s, {
      wrap: Math.min(this.scale.width - 24, 220 * s),
      align: 'center',
    })
      .setOrigin(0.5, 0)
      .setDepth(200);
    this.toasts.push(t);
    this.layoutToasts();
    this.tweens.add({
      targets: t,
      alpha: 0,
      delay: ms,
      duration: 400,
      onComplete: () => {
        t.destroy();
        this.toasts = this.toasts.filter((x) => x !== t);
        this.layoutToasts();
      },
    });
    while (this.toasts.length > 3) this.toasts.shift()?.destroy();
  }

  private layoutToasts(): void {
    let y = this.toastY;
    for (const t of this.toasts) {
      t.setY(y);
      y += t.height + 2 * this.s;
    }
  }

  update(): void {
    const paused = ctx.busy || (!!ctx.modal && !ctx.net);
    const d = daylight(ctx.state.minute + (paused ? 0 : ctx.time.fraction));
    this.overlay.setFillStyle(d.color, d.alpha);
    this.hud?.update();
    this.fishUi?.update();
    if (this.modal) this.modal.update();
    const net = ctx.net;
    if (net && this.roomInfo) {
      const info = `${net.isPrivate ? 'Privat' : 'Publik'} ${net.code} · ${net.playerCount}/${net.maxClients} pemain`;
      if (this.roomInfo.text !== info) this.roomInfo.setText(info);
      const now = this.time.now;
      if (this.chatLines.some((c) => c.until < now)) {
        this.chatLines = this.chatLines.filter((c) => {
          if (c.until >= now) return true;
          c.t.destroy();
          return false;
        });
        this.layoutChat();
      }
    }
  }
}
