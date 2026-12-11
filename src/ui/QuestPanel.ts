// Panel skill & quest harian. Di papan desa: ambil hadiah quest dan serahkan barang permintaan warga.
import { ctx } from '../core/ctx';
import { EVENTS, PROGRESS } from '../data';
import { nextFestival, todayEvent } from '../systems/EventSystem';
import {
  achCount,
  achValue,
  claimQuest,
  deliver,
  haveForRequest,
  nextLevelXp,
  questLabel,
  quests,
  requestLabel,
  skillLv,
  xpOf,
} from '../systems/ProgressSystem';
import type { ListItem } from './ListMenu';
import { MenuPanel } from './MenuPanel';
import type { Area } from './Modal';

type Page = 'main' | 'skills' | 'perks' | 'ach';

export class QuestPanel extends MenuPanel {
  private page: Page = 'main';

  constructor(
    scene: Phaser.Scene,
    A: Area,
    onClose: () => void,
    private atBoard: boolean,
  ) {
    super(scene, A, onClose);
    this.rebuild();
  }

  snapshot() {
    return { page: this.page };
  }
  restore(d: { page?: Page }) {
    if (d?.page) this.page = d.page;
    this.rebuild();
  }

  protected back(): void {
    if (this.page !== 'main') {
      this.page = this.page === 'perks' ? 'skills' : 'main';
      this.rebuild(true);
    } else this.onClose();
  }

  protected titleText(): string {
    if (this.page === 'skills') return 'Skill';
    if (this.page === 'perks') return 'Daftar perk';
    if (this.page === 'ach') return `Pencapaian ${achCount(ctx.state)}/${EVENTS.achievements.length}`;
    return this.atBoard ? 'Papan Permintaan' : 'Quest harian';
  }

  protected infoText(): string {
    if (this.page === 'skills') return 'XP didapat dari bertani, memancing, menambang, dan beternak. Perk terbuka di level 5 dan 10.';
    if (this.page === 'perks') return 'Perk aktif otomatis saat level skill tercapai.';
    if (this.page === 'ach') return 'Hadiah uang langsung masuk saat pencapaian terbuka.';
    const ev = todayEvent(ctx.state);
    const nf = nextFestival(ctx.state);
    if (ev) return `Hari ini ${ev.name}: ${ev.desc}`;
    const evText = nf ? `${nf.name} ${nf.inDays} hari lagi. ` : '';
    return evText + (this.atBoard ? 'Quest baru tiap pagi; barang diserahkan langsung dibayar.' : 'Ambil hadiah di papan permintaan dekat kios desa.');
  }

  protected items(): ListItem[] {
    const st = ctx.state;
    const items: ListItem[] = [];
    if (this.page === 'skills') {
      for (const k of PROGRESS.skills) {
        const lv = skillLv(st, k.id);
        const next = nextLevelXp(st, k.id);
        items.push({ label: `${k.name} Lv ${lv}`, right: next === null ? 'MAKS' : `${xpOf(st, k.id)}/${next} XP`, enabled: false, onSelect: () => {} });
      }
      items.push({ label: 'Lihat perk', onSelect: () => ((this.page = 'perks'), this.rebuild(true)) });
      items.push({ label: 'Kembali', onSelect: () => this.back() });
      return items;
    }
    if (this.page === 'perks') {
      for (const k of PROGRESS.skills) {
        const lv = skillLv(st, k.id);
        items.push({ label: `${k.name} 5: ${k.perk5}`, right: lv >= 5 ? 'aktif' : '', enabled: false, onSelect: () => {} });
        items.push({ label: `${k.name} 10: ${k.perk10}`, right: lv >= 10 ? 'aktif' : '', enabled: false, onSelect: () => {} });
      }
      items.push({ label: 'Kembali', onSelect: () => this.back() });
      return items;
    }
    if (this.page === 'ach') {
      const done = new Set(st.ach?.done ?? []);
      for (const a of EVENTS.achievements)
        items.push({
          label: `${done.has(a.id) ? '✓ ' + a.name : a.desc}`,
          right: done.has(a.id) ? `+${a.reward}G` : `${Math.min(a.n, achValue(st, a))}/${a.n}`,
          enabled: false,
          onSelect: () => {},
        });
      items.push({ label: 'Kembali', onSelect: () => this.back() });
      return items;
    }
    const qs = quests(st);
    qs.list.forEach((q, i) => {
      const done = q.progress >= q.n;
      items.push({
        label: q.claimed ? `✓ ${questLabel(q.type, q.n)}` : `${questLabel(q.type, q.n)} (${q.progress}/${q.n})`,
        right: q.claimed ? 'selesai' : `${q.reward}G`,
        enabled: this.atBoard && done && !q.claimed,
        onSelect: () => void this.op('quest', { op: 'claim', i }, () => claimQuest(st, i), `Hadiah quest +${q.reward}G`),
      });
    });
    qs.requests.forEach((r, i) => {
      const have = haveForRequest(st, r.item);
      items.push({
        label: `${r.done ? '✓ ' : ''}Antar ${r.n} ${requestLabel(r.item)} (punya ${have})`,
        right: r.done ? 'selesai' : `${r.reward}G`,
        enabled: this.atBoard && !r.done && have >= r.n,
        onSelect: () => void this.op('quest', { op: 'deliver', i }, () => deliver(st, i), `Terima kasih! +${r.reward}G`),
      });
    });
    items.push({ label: 'Skill & perk', onSelect: () => ((this.page = 'skills'), this.rebuild(true)) });
    items.push({ label: 'Pencapaian', right: `${achCount(st)}/${EVENTS.achievements.length}`, onSelect: () => ((this.page = 'ach'), this.rebuild(true)) });
    items.push({ label: 'Tutup', onSelect: () => this.onClose() });
    return items;
  }
}
