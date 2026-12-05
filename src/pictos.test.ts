// 공간 표시: 브랜드 자리는 늘 한자, 기능 자리는 설정(그림이 기본)을 따른다 (docs/brand.md)
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { seal, sealInk, sealIntroHTML, markMode, setMarkMode, normalizeMark, DEFAULT_MARK, MARK_KEY, SEAL_ORDER, SEAL_HAN } from './seal';
import { PICTO, PICTO_PATHS } from './pictos';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const HANJA = /[智金體]/;

/** 노드에는 localStorage가 없어 작은 가짜를 쓴다 */
function fakeStorage(init: Record<string, string> = {}) {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
    clear: () => m.clear(),
    key: (i: number) => [...m.keys()][i] ?? null,
    get length() { return m.size; },
  };
}

describe('pictogram set', () => {
  it('draws every space on one 24-unit grid with one stroke style', () => {
    for (const k of SEAL_ORDER) {
      expect(PICTO[k]).toContain('viewBox="0 0 24 24"');
      expect(PICTO[k]).toContain('fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round"');
      expect(PICTO[k]).toContain('aria-hidden="true"');
      // 모양은 선만: 다른 색이나 굵기를 path에 박지 않는다 (seal.css가 굵기를 맞춘다)
      expect(PICTO_PATHS[k]).not.toMatch(/fill=|stroke=|stroke-width/);
      // 모든 좌표가 격자 안에 있다
      const nums = [...PICTO_PATHS[k].matchAll(/[MLHVCSQTA]\s*(-?\d*\.?\d+)/g)].map((x) => +x[1]);
      for (const n of nums) { expect(n).toBeGreaterThanOrEqual(0); expect(n).toBeLessThanOrEqual(24); }
    }
  });
  it('the three pictograms are different drawings', () => {
    expect(new Set(SEAL_ORDER.map((k) => PICTO_PATHS[k])).size).toBe(3);
  });
});

describe('seal() modes', () => {
  it('stays hanja by default (brand spots)', () => {
    for (const k of SEAL_ORDER) {
      const h = seal(k, { size: 'l', solid: true });
      expect(h).toContain(`>${SEAL_HAN[k]}</span>`);
      expect(h).not.toContain('<svg');
      expect(h).not.toContain('data-mark-auto');
      expect(sealInk(k)).toContain(SEAL_HAN[k]);
    }
  });
  it('draws the pictogram in the same seal box', () => {
    const h = seal('money', { size: 's', mark: 'picto' });
    expect(h).toMatch(/^<span class="seal seal-s seal-pic" data-seal="money" aria-hidden="true"><svg class="picto"/);
    expect(h).not.toMatch(HANJA);
    const solid = seal('體', { size: 'xl', solid: true, mark: 'picto' });
    expect(solid).toContain('seal-xl seal-solid seal-pic');
    const ink = sealInk('智', 'x', 'picto');
    expect(ink).toContain('class="seal-ink seal-ink-pic x"');
    expect(ink).not.toMatch(HANJA);
  });
  it('keeps the accessible name when it stands alone, in both modes', () => {
    for (const mark of ['han', 'picto'] as const) {
      const h = seal('health', { label: true, mark });
      expect(h).toContain('role="img" aria-label="건강"');
      expect(h).not.toMatch(/<span[^>]*aria-hidden="true"[^>]*data-seal/);
    }
  });
});

describe('the "공간 표시" setting', () => {
  const g = globalThis as unknown as { localStorage?: unknown };
  let saved: unknown;
  beforeEach(() => { saved = g.localStorage; });
  afterEach(() => { g.localStorage = saved; setMarkMode(DEFAULT_MARK); });

  it('defaults to pictures, also for existing users and odd values', () => {
    expect(DEFAULT_MARK).toBe('picto');
    expect(normalizeMark(null)).toBe('picto');
    expect(normalizeMark('')).toBe('picto');
    expect(normalizeMark('kanji')).toBe('picto');
    expect(normalizeMark('han')).toBe('han');
    expect(markMode()).toBe('picto');
  });
  it('is stored per device and drives functional spots only', () => {
    const ls = fakeStorage();
    g.localStorage = ls;
    setMarkMode('han');
    expect(ls.getItem(MARK_KEY)).toBe('han');
    expect(markMode()).toBe('han');
    expect(seal('growth', { mark: 'auto' })).toContain('>智</span>');
    expect(seal('growth', { mark: 'auto' })).toContain('data-mark-auto');
    setMarkMode('picto');
    expect(ls.getItem(MARK_KEY)).toBe('picto');
    const auto = seal('growth', { mark: 'auto' });
    expect(auto).toContain('<svg class="picto"');
    expect(auto).not.toMatch(HANJA);
    expect(sealInk('金', '', 'auto')).not.toMatch(HANJA);
    // 브랜드 자리는 설정과 상관없이 한자
    expect(seal('growth', { size: 'l', solid: true })).toContain('智');
  });
  it('hub hint strip makes sense in both modes', () => {
    g.localStorage = fakeStorage();
    setMarkMode('picto');
    const pic = sealIntroHTML('2026-12-05');
    expect(pic).not.toMatch(HANJA);
    expect(pic).toContain('공부');
    expect(pic).toContain('돈');
    expect(pic).toContain('몸');
    expect(pic).toContain('한자 도장은 설정');
    setMarkMode('han');
    const han = sealIntroHTML('2026-12-05');
    expect(han).toMatch(HANJA);
    expect(han).toContain('길게 누르면');
  });
});

describe('functional spots follow the setting', () => {
  // 기능 자리의 seal()/sealInk() 호출은 모두 mark: 'auto' (또는 sealInk의 세 번째 인자 'auto')
  const FUNCTIONAL: Record<string, RegExp> = {
    'src/hubPage.ts': /seal\((?:t|o)\.space[^)]*\)|sealInk\(f\.marks\[\d\][^)]*\)/g,
    'src/oneLine/sheet.ts': /seal\(sp,[^)]*\)/g,
    'src/weeklyView.ts': /sealMark\([^)]*\)|sealInk\(m[^)]*\)/g,
    'src/money/review.js': /seal\((?:sp\.key|k)[^)]*\)|sealInk\(f\.marks\[\d\][^)]*\)/g,
    'src/firstRunView.ts': /seal\(i\.space[^)]*\)/g,
    'src/ringsView.ts': /sealInk\(sum\.mark[^)]*\)/g,
  };
  for (const [file, re] of Object.entries(FUNCTIONAL)) {
    it(`${file} uses the setting`, () => {
      const calls = read(file).match(re) || [];
      expect(calls.length, file).toBeGreaterThan(0);
      for (const c of calls) expect(c, `${file}: ${c}`).toMatch(/'auto'/);
    });
  }

  it('notification titles and bodies never carry a hanja prefix', () => {
    // 알림 글을 만드는 곳의 문자열에 한자가 낱자(공간 표시 값) 말고 섞이지 않는다
    for (const file of ['src/weekly.ts', 'src/app.ts', 'src/notifySchedule.ts', 'src/rings.ts', 'public/sw.js']) {
      const src = read(file).split('\n').filter((l) => !/^\s*(\/\/|\*|\/\*)/.test(l)).join('\n');
      const lits = src.match(/'[^'\n]*'|`[^`]*`/g) || [];
      const bad = lits.filter((l) => HANJA.test(l) && !/^['`][智金體]+['`]$/.test(l));
      expect(bad, file).toEqual([]);
    }
  });
});
