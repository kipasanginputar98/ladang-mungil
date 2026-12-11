import { describe, expect, it } from 'vitest';
import { newGameState } from '../src/core/state';
import { blockedFor, buyPost, buyVehicle, cartPut, cartTake, dismount, mount, ownedPosts, paint, postPrice, speedMul, travel } from '../src/systems/VehicleSystem';

const rich = () => {
  const s = newGameState();
  s.gold = 100000;
  s.inventory[10] = { id: 'wood', qty: 200 };
  s.inventory[11] = { id: 'ore_iron', qty: 20 };
  return s;
};

describe('kendaraan', () => {
  it('beli: uang & bahan berkurang, tidak bisa beli dua kali', () => {
    const s = rich();
    expect(buyVehicle(s, 'gerobak')).toBeNull();
    expect(s.gold).toBe(100000 - 600);
    expect(s.inventory[10]!.qty).toBe(170);
    expect(buyVehicle(s, 'gerobak')).toMatch(/sudah punya/);
    const poor = newGameState();
    poor.gold = 10;
    expect(buyVehicle(poor, 'sepeda')).not.toBeNull();
    expect(poor.vehicles?.owned.sepeda).toBeUndefined();
  });

  it('naik sepeda menambah kecepatan, cat butuh uang', () => {
    const s = rich();
    buyVehicle(s, 'sepeda');
    expect(mount(s, 'sepeda', { x: 8, y: 8 }, 'down').err).toBeNull();
    expect(speedMul(s)).toBe(1.6);
    expect(mount(s, 'sepeda', { x: 8, y: 8 }, 'down').err).toMatch(/Turun dulu/);
    expect(paint(s, 'sepeda', 2)).toBeNull();
    expect(s.vehicles!.owned.sepeda.color).toBe(2);
    expect(paint(s, 'sepeda', 99)).not.toBeNull();
    expect(dismount(s, { x: 8, y: 8 }, 'down').err).toBeNull();
    expect(speedMul(s)).toBe(1);
  });

  it('perahu hanya dari dermaga, lalu bergerak di air dan turun ke darat', () => {
    const s = rich();
    expect(buyVehicle(s, 'perahu')).toBeNull();
    expect(mount(s, 'perahu', { x: 5, y: 100 }, 'down').err).toMatch(/dermaga/);
    const r = mount(s, 'perahu', { x: 9, y: 104 }, 'down');
    expect(r.err).toBeNull();
    expect(r.to).toEqual({ x: 9, y: 105 });
    expect(blockedFor(s, 9, 106)).toBe(false); // laut dalam
    expect(blockedFor(s, 9, 100)).toBe(true); // pasir
    expect(dismount(s, { x: 9, y: 107 }, 'down').err).not.toBeNull(); // masih di tengah laut
    expect(dismount(s, { x: 8, y: 105 }, 'right').err).not.toBeNull(); // depan masih air
    const d = dismount(s, { x: 9, y: 105 }, 'up');
    expect(d.err).toBeNull();
    expect(d.to).toEqual({ x: 9, y: 104 }); // kembali ke dermaga
  });

  it('bak gerobak hanya saat naik gerobak', () => {
    const s = rich();
    buyVehicle(s, 'gerobak');
    expect(cartPut(s, 10)).toMatch(/Naik gerobak/);
    mount(s, 'gerobak', { x: 8, y: 8 }, 'down');
    expect(cartPut(s, 10)).toBeNull();
    expect(s.inventory[10]).toBeNull();
    expect(cartTake(s, 0)).toBeNull();
    expect(s.inventory.some((x) => x?.id === 'wood')).toBe(true);
  });
});

describe('pos perjalanan cepat', () => {
  it('desa gratis, pos lain dibeli sekali, harga naik dengan jarak', () => {
    const s = rich();
    expect(ownedPosts(s)).toEqual(['desa']);
    expect(postPrice('pantai')).toBeGreaterThan(postPrice('danau'));
    expect(travel(s, { x: 26, y: 8 }, 'pantai').err).toMatch(/Beli/);
    expect(buyPost(s, 'pantai')).toBeNull();
    expect(buyPost(s, 'pantai')).toMatch(/sudah/);
    const r = travel(s, { x: 26, y: 8 }, 'pantai');
    expect(r.err).toBeNull();
    expect(r.to).toEqual({ x: 14, y: 100 });
    expect(travel(s, { x: 5, y: 5 }, 'pantai').err).toMatch(/dekat pos/);
  });
});
