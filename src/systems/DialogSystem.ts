// Menjalankan pohon dialog dari data JSON (npc.json).
import { ITEMS, type DialogChoice, type DialogCond, type DialogNode, type NpcDef } from '../data';
import type { GameState } from '../core/state';
import { addItem } from './InventorySystem';
import { seasonId, seasonName } from './TimeSystem';
import { bus, EV } from '../core/events';

export class DialogRunner {
  node: DialogNode | null = null;

  constructor(
    readonly npc: NpcDef,
    private s: GameState,
  ) {}

  private check(c: DialogCond): boolean {
    if (c.ifFlag && !this.s.flags[c.ifFlag]) return false;
    if (c.ifNotFlag && this.s.flags[c.ifNotFlag]) return false;
    if (c.ifSeason && c.ifSeason !== seasonId(this.s)) return false;
    if (c.ifToday !== undefined && c.ifToday !== this.s.talkedToday) return false;
    return true;
  }

  start(): DialogNode | null {
    const entry = this.npc.entry.find((e) => this.check(e));
    this.goto(entry?.node ?? 'end');
    this.s.talkedToday = true;
    return this.node;
  }

  private goto(id: string): void {
    const node = this.npc.nodes[id];
    this.node = node ?? null;
    if (node?.effects) this.apply(node.effects);
  }

  private apply(e: NonNullable<DialogNode['effects']>): void {
    if (e.setFlag) this.s.flags[e.setFlag] = true;
    if (e.friendship) this.s.friendship += e.friendship;
    if (e.gold) {
      this.s.gold += e.gold;
      bus.emit(EV.STATE_CHANGED);
    }
    if (e.give) {
      addItem(this.s, e.give.item, e.give.qty);
      bus.emit(EV.TOAST, `Dapat ${e.give.qty} ${ITEMS[e.give.item]?.name ?? e.give.item}!`);
    }
  }

  text(): string {
    if (!this.node) return '';
    return this.node.text
      .replace(/\{season\}/g, seasonName(this.s))
      .replace(/\{day\}/g, String(this.s.day))
      .replace(/\{player\}/g, 'kamu');
  }

  choices(): DialogChoice[] {
    return this.node ? this.node.choices.filter((c) => this.check(c)) : [];
  }

  choose(c: DialogChoice): DialogNode | null {
    this.goto(c.next);
    return this.node;
  }
}
