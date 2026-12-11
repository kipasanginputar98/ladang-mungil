import { describe, expect, it } from 'vitest';
import { censor, parseWhisper, RepeatGuard } from '../src/systems/ChatFilter';

describe('filter chat', () => {
  it('menyensor kata kasar dan variasinya', () => {
    expect(censor('dasar anjing')).toBe('dasar ******');
    expect(censor('ANJIIING lu')).toBe('******** lu');
    expect(censor('4nj1ng')).toBe('******');
    expect(censor('a.n.j.i.n.g')).toBe('***********');
    expect(censor('fuck you')).toBe('**** you');
  });
  it('tidak menyensor kata biasa yang mengandung kata pendek', () => {
    expect(censor('pasukan babit asuransi')).toBe('pasukan babit asuransi');
    expect(censor('halo semua, panen tomat yuk')).toBe('halo semua, panen tomat yuk');
    expect(censor('dasar asu')).toBe('dasar ***');
  });
  it('emoji tetap utuh', () => {
    expect(censor('halo 😄 anjing')).toBe('halo 😄 ******');
  });
  it('perintah bisik', () => {
    expect(parseWhisper('/w Budi halo kamu')).toEqual({ to: 'Budi', text: 'halo kamu' });
    expect(parseWhisper('/b "Pak Tani" hai')).toEqual({ to: 'Pak Tani', text: 'hai' });
    expect(parseWhisper('halo')).toBeNull();
  });
  it('spam pesan sama ditolak', () => {
    const g = new RepeatGuard();
    expect(g.allow('beli tomat', 0)).toBe(true);
    expect(g.allow('beli tomat', 1000)).toBe(true);
    expect(g.allow('Beli  tomat', 2000)).toBe(true);
    expect(g.allow('beli tomat', 3000)).toBe(false);
    expect(g.allow('lain', 4000)).toBe(true);
  });
});

import { sha256Hex } from '../src/systems/sha256';
describe('sha256', () => {
  it('cocok dengan vektor uji', () => {
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855');
    expect(sha256Hex('a'.repeat(200))).toBe('c2a908d98f5df987ade41b5fce213067efbcc21ef2240212a41e54b5e7c28ae5');
  });
});
