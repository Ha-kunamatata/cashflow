import { describe, it, expect, beforeEach } from 'vitest';
import { onboardSteps, decideOnboard, onboardActive, setOnboard } from './onboard';

const base = { hasLedger: false, balanceSet: false, hasEntries: false, sawForecast: false, notif: 'default' as const };

const mem = new Map<string, string>();
globalThis.localStorage = {
  getItem: (k: string) => mem.get(k) ?? null,
  setItem: (k: string, v: string) => void mem.set(k, String(v)),
  removeItem: (k: string) => void mem.delete(k),
  clear: () => mem.clear(),
} as Storage;

describe('onboard', () => {
  beforeEach(() => localStorage.clear());

  it('lists five steps and marks what is done', () => {
    const s = onboardSteps({ ...base, hasLedger: true, balanceSet: true });
    expect(s.map((x) => x.id)).toEqual(['import', 'balance', 'fixed', 'forecast', 'notify']);
    expect(s.filter((x) => x.done).map((x) => x.id)).toEqual(['import', 'balance']);
  });

  it('skips the alert step where notifications do not exist, and counts a no as answered', () => {
    expect(onboardSteps({ ...base, notif: 'unsupported' })).toHaveLength(4);
    expect(onboardSteps({ ...base, notif: 'denied' }).find((x) => x.id === 'notify')!.done).toBe(true);
  });

  it('turns on only for an empty account, once', () => {
    decideOnboard(false);
    expect(onboardActive()).toBe(false);
    decideOnboard(true); // 이미 정했으면 바꾸지 않는다
    expect(onboardActive()).toBe(false);
    localStorage.clear();
    decideOnboard(true);
    expect(onboardActive()).toBe(true);
    setOnboard('off');
    expect(onboardActive()).toBe(false);
  });
});
