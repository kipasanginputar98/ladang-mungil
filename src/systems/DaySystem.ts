// Mengakhiri hari: tidur atau pingsan. Menggabungkan sistem waktu, tanaman dan ekonomi.
import { BALANCE } from '../data';
import type { GameState } from '../core/state';
import { advanceDay, seasonName } from './TimeSystem';
import { overnight } from './FarmSystem';
import { settleShipping } from './EconomySystem';
import { animalsOvernight } from './AnimalSystem';
import { doorTile, myRegionId } from './RegionSystem';
import { rainWater } from './WeatherSystem';
import { petOvernight } from './PetSystem';

export interface DaySummary {
  earned: number;
  fainted: boolean;
  seasonChanged: boolean;
  grown: string[];
  title: string;
  produced: number;
  hungry: number;
  rained?: boolean;
  /** Hadiah dari hewan peliharaan pagi ini. */
  petGift?: string | null;
}

export function endDay(s: GameState, fainted: boolean): DaySummary {
  const earned = settleShipping(s);
  const petGift = petOvernight(s, Math.random);
  const seasonChanged = advanceDay(s);
  if (seasonChanged) {
    for (const k of Object.keys(s.flags)) if (k.endsWith('Season')) delete s.flags[k];
  }
  const grown = overnight(s);
  const rained = rainWater(s);
  const { produced, hungry } = animalsOvernight(s);
  s.energy = fainted ? Math.floor(s.maxEnergy * BALANCE.faintEnergyRatio) : s.maxEnergy;
  s.talkedToday = false;
  const door = doorTile(myRegionId(s));
  s.player = { x: door.x, y: door.y, facing: 'down' };
  if (s.vehicles) s.vehicles.riding = null; // bangun di rumah: kendaraan disimpan
  s.buffs = {}; // efek masakan habis setelah tidur
  return {
    earned,
    fainted,
    seasonChanged,
    grown,
    rained,
    produced,
    hungry,
    petGift,
    title: `${seasonName(s)}, Hari ${s.day}${s.year > 1 ? ` (Tahun ${s.year})` : ''}`,
  };
}
