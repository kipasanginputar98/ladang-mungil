// HUD kiri atas: musim/hari, jam, uang, energi.
import Phaser from 'phaser';
import { ctx } from '../core/ctx';
import { clockText, seasonName } from '../systems/TimeSystem';
import { WEATHER_NAME, weatherOf } from '../systems/WeatherSystem';
import { hex, P } from '../art/palette';
import { panel, text } from './widgets';
import { activeBuffs } from '../systems/CraftSystem';
import { CRAFT } from '../data';
import { todayEvent } from '../systems/EventSystem';

export class Hud {
  readonly container: Phaser.GameObjects.Container;
  private dayText: Phaser.GameObjects.Text;
  private clock: Phaser.GameObjects.Text;
  private gold: Phaser.GameObjects.Text;
  private wx: Phaser.GameObjects.Text;
  private buffs: Phaser.GameObjects.Text;
  private bar: Phaser.GameObjects.Graphics;
  private lastMinute = -1;
  readonly height: number;

  constructor(
    scene: Phaser.Scene,
    x: number,
    y: number,
    private s: number,
  ) {
    const w = 78 * s;
    const h = (this.height = 36 * s);
    this.container = scene.add.container(x, y);
    this.container.add(panel(scene, 0, 0, w, h, s, 0.85));
    this.dayText = text(scene, 5 * s, 4 * s, '', s);
    this.clock = text(scene, w - 5 * s, 4 * s, '', s, { color: '#cfe8ff' }).setOrigin(1, 0);
    const coin = scene.add.circle(9 * s, 18 * s, 3 * s, hex(P.gold)).setStrokeStyle(s, 0x8a6a10);
    this.gold = text(scene, 15 * s, 18 * s, '', s, { color: '#f7c948' }).setOrigin(0, 0.5);
    this.wx = text(scene, w - 5 * s, 18 * s, '', s, { size: 0.75, color: '#bfe0ff' }).setOrigin(1, 0.5);
    this.bar = scene.add.graphics();
    // efek masakan aktif, di kanan panel
    this.buffs = text(scene, w + 3 * s, 3 * s, '', s, { size: 0.7, color: '#b8f0a0' });
    this.container.add([this.dayText, this.clock, coin, this.gold, this.wx, this.bar, this.buffs]);
    this.refresh();
  }

  refresh(): void {
    const st = ctx.state;
    const s = this.s;
    this.dayText.setText(`${seasonName(st)} H${st.day}`);
    this.clock.setText(clockText(st));
    this.gold.setText(`${st.gold}G`);
    const wx = weatherOf(st);
    this.wx.setText(WEATHER_NAME[wx]).setColor(wx === 'cerah' ? '#ffe9a0' : wx === 'hujan' ? '#bfe0ff' : '#c9b8ff');
    const bw = 68 * s;
    const ratio = Math.max(0, st.energy / st.maxEnergy);
    const g = this.bar.clear();
    g.fillStyle(0x120c1a, 1).fillRect(5 * s, 25 * s, bw, 6 * s);
    const col = ratio > 0.5 ? hex(P.energy) : ratio > 0.2 ? 0xf2b134 : 0xe2483b;
    g.fillStyle(col, 1).fillRect(6 * s, 26 * s, Math.round((bw - 2 * s) * ratio), 4 * s);
    g.fillStyle(0xffffff, 0.35).fillRect(6 * s, 26 * s, Math.round((bw - 2 * s) * ratio), s);
    const ev = todayEvent(st);
    this.buffs.setText((ev ? [`★ ${ev.name}`] : []).concat(activeBuffs(st).map((b) => `${CRAFT.buffs[b.id].name} ${b.left >= 60 ? `${Math.ceil(b.left / 60)}j` : `${b.left}m`}`)).join('\n'));
    this.lastMinute = st.minute;
  }

  update(): void {
    if (Math.floor(ctx.state.minute / 10) !== Math.floor(this.lastMinute / 10)) this.refresh();
  }
}
