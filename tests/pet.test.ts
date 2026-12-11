import { describe, expect, it } from 'vitest';
import { newGameState } from '../src/core/state';
import { buyPet, cleanPetName, colorPet, petOvernight, petPet } from '../src/systems/PetSystem';
import { endDay } from '../src/systems/DaySystem';
import { PETS } from '../src/data';

describe('hewan peliharaan', () => {
  it('beli sekali, uang terpotong, nama dibersihkan', () => {
    const s = newGameState();
    s.gold = 5000;
    expect(buyPet(s, 'naga', 'x')).toMatch(/tidak dikenal/);
    expect(buyPet(s, 'kucing', '<b>Mochi</b>!!', 2)).toBeNull();
    expect(s.gold).toBe(3500);
    expect(s.pet?.name).toBe('bMochib');
    expect(s.pet?.color).toBe(2);
    expect(buyPet(s, 'anjing', 'Bobi')).toMatch(/sudah punya/);
    expect(cleanPetName('   ', 'Kucing')).toBe('Kucing');
    expect(cleanPetName('a'.repeat(50), 'x').length).toBe(PETS.nameMax);
    expect(colorPet(s, 99)).toMatch(/Warna/);
  });
  it('elus sekali sehari, hadiah hanya kalau sayang & dielus', () => {
    const s = newGameState();
    s.gold = 5000;
    buyPet(s, 'anjing', 'Bobi');
    expect(petPet(s)).toBeNull();
    expect(petPet(s)).toMatch(/sudah dielus/);
    s.pet!.love = 90;
    expect(petOvernight(s, () => 0)).toMatch(/Bobi membawakan/);
    s.day += 1; // hari baru, belum dielus
    const love = s.pet!.love;
    expect(petOvernight(s, () => 0)).toBeNull();
    expect(s.pet!.love).toBe(love - PETS.loveDecay);
  });
  it('tidur: ringkasan hari membawa hadiah peliharaan', () => {
    const s = newGameState();
    s.gold = 5000;
    buyPet(s, 'kelinci', 'Pipi');
    s.pet!.love = 100;
    petPet(s);
    let got = 0;
    for (let i = 0; i < 40; i++) {
      petPet(s);
      if (endDay(s, false).petGift) got++;
    }
    expect(got).toBeGreaterThan(3);
  });
});
