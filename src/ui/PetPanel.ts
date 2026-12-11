// Panel hewan peliharaan: elus, ganti nama, ganti warna.
import { ctx } from '../core/ctx';
import { PET_BY_ID, PETS } from '../data';
import { colorPet, hearts, petPet, pettedToday, renamePet } from '../systems/PetSystem';
import { domForm } from './DomForm';
import type { ListItem } from './ListMenu';
import { MenuPanel } from './MenuPanel';

export class PetPanel extends MenuPanel {
  private colors = false;

  constructor(...a: ConstructorParameters<typeof MenuPanel>) {
    super(...a);
    this.rebuild();
  }

  protected back(): void {
    if (this.colors) {
      this.colors = false;
      this.rebuild(true);
    } else this.onClose();
  }

  protected titleText(): string {
    const p = ctx.state.pet;
    return p ? `${p.name} (${PET_BY_ID[p.kind]?.name ?? p.kind})` : 'Hewan peliharaan';
  }

  protected infoText(): string {
    const p = ctx.state.pet;
    if (!p) return 'Belum punya peliharaan. Beli kucing, anjing, atau kelinci di kios (tab Ternak).';
    return `Kasih sayang ${hearts(p.love)}. ${pettedToday(ctx.state) ? 'Sudah dielus hari ini.' : 'Elus setiap hari; yang sayang kadang membawa hadiah di pagi hari.'}`;
  }

  protected items(): ListItem[] {
    const st = ctx.state;
    const p = st.pet;
    if (!p) return [{ label: 'Tutup', onSelect: () => this.onClose() }];
    if (this.colors) {
      return PETS.colors
        .map((c, i): ListItem => ({
          label: c.name,
          right: i === p.color ? 'dipakai' : '',
          enabled: i !== p.color,
          onSelect: async () => {
            if (await this.op('pet', { op: 'color', color: i }, () => colorPet(st, i))) {
              this.colors = false;
              this.rebuild(true);
            }
          },
        }))
        .concat({ label: '‹ Kembali', onSelect: () => this.back() });
    }
    return [
      { label: 'Elus', enabled: !pettedToday(st), onSelect: () => void this.op('pet', { op: 'pat' }, () => petPet(st), `${p.name} senang!`) },
      {
        label: 'Ganti nama',
        onSelect: async () => {
          const f = await domForm('Nama peliharaan', [{ key: 'n', label: 'Nama baru', type: 'text', value: p.name, maxLength: PETS.nameMax }], 'Simpan', (v) => (String(v.n).trim() ? null : 'Isi nama.'));
          if (f) void this.op('pet', { op: 'rename', name: f.n }, () => renamePet(st, f.n));
        },
      },
      { label: 'Ganti warna', right: PETS.colors[p.color]?.name, onSelect: () => ((this.colors = true), this.rebuild(true)) },
      { label: 'Tutup', onSelect: () => this.onClose() },
    ];
  }
}
