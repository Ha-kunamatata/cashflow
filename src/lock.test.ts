import { describe, it, expect } from 'vitest';
import { weakPin, lockoutMs, hashPin } from './lock';

describe('app lock', () => {
  it('rejects easy PINs', () => {
    for (const p of ['0000', '1111', '1234', '4321', '6789', '1004']) expect(weakPin(p)).toBe(true);
    for (const p of ['1357', '2719', '8402']) expect(weakPin(p)).toBe(false);
  });
  it('backs off after five wrong tries', () => {
    expect(lockoutMs(4)).toBe(0);
    expect(lockoutMs(5)).toBe(30_000);
    expect(lockoutMs(6)).toBe(60_000);
    expect(lockoutMs(20)).toBe(15 * 60_000);
  });
  it('hashes with salt so the same PIN differs per device', async () => {
    const s1 = new Uint8Array(16).fill(1), s2 = new Uint8Array(16).fill(2);
    const a = await hashPin('1357', s1, 1000);
    expect(await hashPin('1357', s1, 1000)).toBe(a);
    expect(await hashPin('1357', s2, 1000)).not.toBe(a);
    expect(await hashPin('1358', s1, 1000)).not.toBe(a);
  });
});
