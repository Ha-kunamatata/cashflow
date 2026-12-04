import { describe, it, expect, beforeEach } from 'vitest';
import {
  OLD_CATEGORY_NAMES,
  normalizeCategoryName,
  migrateCategoryNames,
  migrateCategoryList,
  replaceOldCategoryNames,
} from './categoryNames';
import { LEDGER_CATEGORIES, CAT_ICONS } from './config';
import { state, resetState, ensureStateFields, load } from './state';
import { classify, learnHistory } from './bankImport';

const DOT = '·';
const old = (a: string, b: string) => `${a}${DOT}${b}`;

function oldState() {
  return {
    ledgerData: {
      '2026-11-01': [
        { id: 'a', type: 'expense', category: old('운동', '헬스'), amount: 89000, memo: '헬스장' },
        { id: 'b', type: 'expense', category: '외식', amount: 12000, memo: '점심' },
      ],
      '2026-11-02': [{ id: 'c', type: 'expense', category: old('저축', '투자'), amount: 500000, memo: '적금' }],
    },
    entries: [{ id: 'e', type: 'expense', category: old('인터넷', '통신'), name: 'KT', amount: 33000 }],
    ledgerTemplates: [{ id: 't', type: 'expense', category: old('문화', '공연'), amount: 15000 }],
    budgets: { '2026-11': { [old('운동', '헬스')]: 100000, '외식': 300000 } },
    catRules: { 'expense:스포애니': old('운동', '헬스'), 'expense:스타벅스': '카페' },
  };
}

describe('normalizeCategoryName', () => {
  it('maps every old default name to the comma form', () => {
    for (const [o, n] of Object.entries(OLD_CATEGORY_NAMES)) {
      expect(normalizeCategoryName(o)).toBe(n);
      expect(n).not.toContain(DOT);
      expect(n).toMatch(/^\S+, \S+$/);
    }
  });
  it('turns a user-made name with a middle dot into the comma form', () => {
    expect(normalizeCategoryName(old('책', '문구'))).toBe('책, 문구');
    expect(normalizeCategoryName(`꽃 ${DOT} 화분`)).toBe('꽃, 화분');
  });
  it('leaves other values alone', () => {
    expect(normalizeCategoryName('운동, 헬스')).toBe('운동, 헬스');
    expect(normalizeCategoryName('식비/음료')).toBe('식비/음료');
    expect(normalizeCategoryName(undefined)).toBeUndefined();
    expect(normalizeCategoryName(3)).toBe(3);
  });
  it('every current category exists, has an icon and no middle dot', () => {
    const all = Object.values(LEDGER_CATEGORIES).flat();
    for (const n of Object.values(OLD_CATEGORY_NAMES)) if (n !== '음료, 카페') expect(all).toContain(n);
    for (const c of all) expect(c).not.toContain(DOT);
    for (const k of Object.keys(CAT_ICONS)) expect(k).not.toContain(DOT);
    expect(CAT_ICONS['운동, 헬스']).toBeTruthy();
  });
});

describe('migrateCategoryNames', () => {
  it('migrates old data everywhere and keeps amounts', () => {
    const s = oldState();
    expect(migrateCategoryNames(s)).toBe(true);
    expect(s.ledgerData['2026-11-01'][0]).toMatchObject({ category: '운동, 헬스', amount: 89000 });
    expect(s.ledgerData['2026-11-01'][1].category).toBe('외식');
    expect(s.ledgerData['2026-11-02'][0].category).toBe('저축, 투자');
    expect(s.entries[0].category).toBe('인터넷, 통신');
    expect(s.ledgerTemplates[0].category).toBe('문화, 공연');
    expect(s.budgets['2026-11']).toEqual({ '운동, 헬스': 100000, '외식': 300000 });
    expect(s.catRules).toEqual({ 'expense:스포애니': '운동, 헬스', 'expense:스타벅스': '카페' });
    expect(JSON.stringify(s)).not.toContain(DOT);
  });
  it('is idempotent', () => {
    const s = oldState();
    migrateCategoryNames(s);
    const once = JSON.stringify(s);
    expect(migrateCategoryNames(s)).toBe(false);
    expect(JSON.stringify(s)).toBe(once);
  });
  it('leaves already-new data untouched', () => {
    const s = oldState();
    migrateCategoryNames(s);
    const copy = JSON.parse(JSON.stringify(s));
    const budgetsRef = s.budgets['2026-11'];
    expect(migrateCategoryNames(copy)).toBe(false);
    expect(copy).toEqual(s);
    expect(migrateCategoryNames(s)).toBe(false);
    expect(s.budgets['2026-11']).toBe(budgetsRef);
  });
  it('merges a user-made dotted name into an existing comma name', () => {
    const s = {
      ledgerData: { '2026-11-03': [
        { id: '1', type: 'expense', category: old('책', '문구'), amount: 1000 },
        { id: '2', type: 'expense', category: '책, 문구', amount: 2000 },
      ] },
      budgets: { '2026-11': { '책, 문구': 10000, [old('책', '문구')]: 20000, '외식': 1 } },
    };
    migrateCategoryNames(s);
    expect(s.ledgerData['2026-11-03'].map((i) => i.category)).toEqual(['책, 문구', '책, 문구']);
    // 예전 이름 쪽 금액이 남는다 (예전 버전이 나중에 고친 값)
    expect(s.budgets['2026-11']).toEqual({ '책, 문구': 20000, '외식': 1 });
  });
  it('an old client writing an old name later is migrated again', () => {
    const s = oldState();
    migrateCategoryNames(s);
    s.ledgerData['2026-11-05'] = [{ id: 'z', type: 'expense', category: old('게임', '앱'), amount: 5500, memo: '스팀' }];
    (s.budgets['2026-11'] as Record<string, number>)[old('운동', '헬스')] = 150000;
    expect(migrateCategoryNames(s)).toBe(true);
    expect(s.ledgerData['2026-11-05'][0].category).toBe('게임, 앱');
    expect(s.budgets['2026-11']).toEqual({ '운동, 헬스': 150000, '외식': 300000 });
  });
  it('copes with missing or odd fields', () => {
    expect(migrateCategoryNames(null)).toBe(false);
    expect(migrateCategoryNames({})).toBe(false);
    expect(migrateCategoryNames({ ledgerData: { x: null as unknown as [] }, budgets: { m: 3 as unknown as Record<string, number> }, entries: [null] as unknown as [] })).toBe(false);
  });
});

describe('other places names live', () => {
  it('recent category list is renamed and deduplicated', () => {
    expect(migrateCategoryList([old('운동', '헬스'), '운동, 헬스', '외식', 3])).toEqual(['운동, 헬스', '외식']);
    expect(migrateCategoryList(null)).toEqual([]);
  });
  it('cached text with old names is rewritten', () => {
    expect(replaceOldCategoryNames(`${old('운동', '헬스')} 지출이 늘었어요`)).toBe('운동, 헬스 지출이 늘었어요');
  });
  it('bank import never returns an old name from rules or history', () => {
    const ledger = { '2026-10-01': [{ id: '1', type: 'expense' as const, category: old('운동', '헬스'), amount: 1, memo: '동네가게' }] };
    const ctx = { rules: { 'expense:어떤곳': old('미용', '뷰티') }, history: learnHistory(ledger) };
    expect(classify('동네가게', 'expense', ctx).category).toBe('운동, 헬스');
    expect(classify('어떤곳', 'expense', ctx).category).toBe('미용, 뷰티');
  });
});

describe('state load and ensureStateFields', () => {
  const store: Record<string, string> = {};
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k];
    (globalThis as unknown as { localStorage: Storage }).localStorage = {
      getItem: (k: string) => (k in store ? store[k] : null),
      setItem: (k: string, v: string) => { store[k] = String(v); },
      removeItem: (k: string) => { delete store[k]; },
      clear: () => {}, key: () => null, length: 0,
    } as Storage;
    resetState();
  });
  it('load() migrates old local data', () => {
    store.cashflow_v21 = JSON.stringify(oldState());
    load();
    expect(state.ledgerData['2026-11-01'][0].category).toBe('운동, 헬스');
    expect(state.budgets['2026-11']['운동, 헬스']).toBe(100000);
    expect(JSON.stringify(state)).not.toContain(DOT);
    // 이 기기 저장본도 고쳐 둔다
    expect(store.cashflow_v21).not.toContain(DOT);
    expect(JSON.parse(store.cashflow_v21).budgets['2026-11']['운동, 헬스']).toBe(100000);
  });
  it('load() leaves already-new local data as it was', () => {
    store.cashflow_v21 = JSON.stringify({ ledgerData: { '2026-11-01': [{ id: 'a', type: 'expense', category: '운동, 헬스', amount: 1 }] } });
    const before = store.cashflow_v21;
    load();
    expect(store.cashflow_v21).toBe(before);
  });
  it('ensureStateFields() migrates data merged from the cloud and reports it', () => {
    Object.assign(state, oldState());
    expect(ensureStateFields()).toBe(true);
    expect(state.entries[0].category).toBe('인터넷, 통신');
    expect(ensureStateFields()).toBe(false);
  });
});
