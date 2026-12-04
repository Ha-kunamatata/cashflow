import { describe, it, expect } from 'vitest';
import * as L from './lifts';
import { emptyHealth, normalizeHealth, type HealthData, type LiftSet } from './model';

let n = 0;
const set = (move: string, kg: number, reps: number): LiftSet => ({ id: `s${++n}`, move, kg, reps });
function withLifts(days: Record<string, [string, number, number][]>): HealthData {
  const h = emptyHealth();
  for (const [d, list] of Object.entries(days)) h.lifts[d] = list.map(([m, kg, r]) => set(m, kg, r));
  return h;
}

describe('e1rm', () => {
  it('uses Epley and returns the weight itself for a single', () => {
    expect(L.e1rm(100, 1)).toBe(100);
    expect(L.e1rm(100, 5)).toBeCloseTo(116.667, 2);
    expect(L.e1rm(60, 12)).toBeCloseTo(84, 5);
  });
  it('skips high reps and bodyweight sets', () => {
    expect(L.e1rm(60, 13)).toBeNull();
    expect(L.e1rm(0, 10)).toBeNull();
  });
});

describe('roundLoad', () => {
  it('rounds to plate steps', () => {
    expect(L.roundLoad(61.2)).toBe(60);
    expect(L.roundLoad(61.3)).toBe(62.5);
    expect(L.roundLoad(54, 'down')).toBe(52.5);
    expect(L.roundLoad(11.9)).toBe(12.5); // 20kg 미만은 1.25 단위
    expect(L.roundLoad(10.6, 'down')).toBe(10);
    expect(L.roundLoad(0)).toBe(0);
  });
});

describe('isLower', () => {
  it('detects lower body moves by keyword, ignoring spaces', () => {
    expect(L.isLower('백 스쿼트')).toBe(true);
    expect(L.isLower('루마니안 데드리프트')).toBe(true);
    expect(L.isLower('레그 프레스')).toBe(true);
    expect(L.isLower('벤치프레스')).toBe(false);
  });
});

describe('sessions and bests', () => {
  const h = withLifts({
    '2026-11-02': [['벤치프레스', 60, 5], ['벤치프레스', 60, 5], ['스쿼트', 80, 5]],
    '2026-11-05': [['벤치 프레스', 62.5, 5], ['벤치프레스', 62.5, 4]],
    '2026-11-09': [['벤치프레스', 70, 1], ['벤치프레스', 50, 15]],
  });
  it('groups sets per movement ignoring spacing', () => {
    expect(L.sessions(h, '벤치프레스').map((s) => s.sets.length)).toEqual([2, 2, 2]);
  });
  it('computes session stats and running best e1RM', () => {
    const st = L.sessionStats(h.lifts['2026-11-02'].filter((s) => s.move === '벤치프레스'));
    expect(st.volume).toBe(600);
    expect(st.topKg).toBe(60);
    const series = L.e1rmSeries(h, '벤치프레스');
    expect(series.map((p) => +p.e1rm.toFixed(1))).toEqual([70, 72.9, 70]);
    expect(series[2].best).toBeCloseTo(72.917, 2);
  });
  it('finds best records', () => {
    const b = L.bests(h, '벤치프레스');
    expect(b.e1rm?.kg).toBe(62.5);
    expect(b.heaviest).toEqual({ kg: 70, reps: 1, date: '2026-11-09' });
    expect(b.volume?.value).toBe(820); // 70 × 1 + 50 × 15
    expect(b.repMax.find((r) => r.reps === 5)?.kg).toBe(62.5);
    expect(b.repMax.find((r) => r.reps === 10)?.kg).toBe(50);
  });
  it('lists moves by recency', () => {
    expect(L.movesFromHistory(h).map((m) => m.name)).toEqual(['벤치프레스', '스쿼트']);
  });
});

describe('checkPR', () => {
  it('needs prior history', () => {
    expect(L.checkPR([], { kg: 100, reps: 5 })).toMatchObject({ e1rm: false, repMax: false });
  });
  it('flags new best e1RM and rep max', () => {
    const prior = [set('벤치', 60, 5), set('벤치', 65, 3)];
    expect(L.checkPR(prior, { kg: 62.5, reps: 5 })).toMatchObject({ e1rm: true, repMax: true, prevKg: 60 });
    // 3회 65kg보다 가벼운 3회는 기록이 아님
    expect(L.checkPR(prior, { kg: 62.5, reps: 3 })).toMatchObject({ e1rm: false, repMax: false });
    // 8회는 이전에 8회 이상 한 세트가 없어 횟수 기록 비교 불가, e1RM만 비교
    expect(L.checkPR(prior, { kg: 60, reps: 8 })).toMatchObject({ e1rm: true, repMax: false });
  });
  it('marks PR sets within a day in order', () => {
    const h = withLifts({
      '2026-11-01': [['벤치', 60, 5]],
      '2026-11-03': [['벤치', 60, 5], ['벤치', 62.5, 5], ['벤치', 62.5, 5]],
    });
    const ids = L.prIdsOn(h, '2026-11-03');
    expect([...ids]).toEqual([h.lifts['2026-11-03'][1].id]);
  });
});

describe('weeklyVolume', () => {
  it('buckets by Monday weeks and computes trend', () => {
    const h = withLifts({
      '2026-10-12': [['벤치', 100, 10]], // 8주 전 주
      '2026-11-30': [['벤치', 50, 10], ['스쿼트', 100, 5]], // 이번 주 월요일
      '2026-12-06': [['벤치', 10, 10]], // 이번 주 일요일
      '2026-12-07': [['벤치', 999, 10]], // 범위 밖
    });
    const w = L.weeklyVolume(h, '2026-12-06', 8);
    expect(w).toHaveLength(8);
    expect(w[0].week).toBe('2026-10-12');
    expect(w[0].volume).toBe(1000);
    expect(w[7].volume).toBe(500 + 500 + 100);
    expect(w[7].byMove['스쿼트']).toBe(500);
    expect(L.weeklyVolume(h, '2026-12-06', 8, '벤치')[7].volume).toBe(600);
    const t = L.volumeTrend(w)!;
    expect(t.before).toBe(1000);
    expect(t.change).toBeCloseTo(0.1, 5);
    expect(L.volumeTrend(L.weeklyVolume(emptyHealth(), '2026-12-06'))).toBeNull();
  });
});

describe('suggestNext', () => {
  const S = (date: string, move: string, kg: number, reps: number[]) => ({ date, sets: reps.map((r) => set(move, kg, r)) });
  it('starts fresh without history', () => {
    expect(L.suggestNext([]).kind).toBe('none');
  });
  it('adds 2.5kg for upper and 5kg for lower when all sets hit', () => {
    const up = L.suggestNext([S('2026-11-01', '벤치프레스', 60, [5, 5, 5])]);
    expect(up).toMatchObject({ kind: 'up', kg: 62.5, reps: 5, sets: 3 });
    expect(up.reason).toContain('2.5kg');
    expect(L.suggestNext([S('2026-11-01', '스쿼트', 100, [5, 5])])).toMatchObject({ kind: 'up', kg: 105 });
    expect(L.suggestNext([S('2026-11-01', '덤벨컬', 10, [10, 10])])).toMatchObject({ kind: 'up', kg: 11.25 });
  });
  it('only counts the top-weight sets (warm-ups ignored)', () => {
    const s = { date: '2026-11-01', sets: [set('벤치', 40, 10), set('벤치', 60, 5), set('벤치', 60, 5)] };
    expect(L.suggestNext([s])).toMatchObject({ kind: 'up', kg: 62.5 });
  });
  it('ignores a single heavier top set after the working sets', () => {
    const s = { date: '2026-11-01', sets: [set('벤치', 60, 5), set('벤치', 60, 5), set('벤치', 60, 5), set('벤치', 65, 3)] };
    expect(L.suggestNext([s])).toMatchObject({ kind: 'up', kg: 62.5, reps: 5, sets: 3 });
  });
  it('repeats when a set fell short', () => {
    expect(L.suggestNext([S('2026-11-01', '벤치', 60, [5, 5, 4])])).toMatchObject({ kind: 'same', kg: 60, reps: 5 });
  });
  it('deloads about 10% after 3 missed sessions', () => {
    const list = [S('2026-11-01', '벤치', 80, [5, 4]), S('2026-11-04', '벤치', 80, [5, 3]), S('2026-11-07', '벤치', 80, [5, 4, 4])];
    const s = L.suggestNext(list);
    expect(s).toMatchObject({ kind: 'deload', kg: 72.5 });
    expect(s.reason).toContain('3번 연속');
  });
  it('adds reps for bodyweight moves', () => {
    expect(L.suggestNext([S('2026-11-01', '풀업', 0, [8, 8])])).toMatchObject({ kind: 'reps', reps: 9 });
  });
});

describe('normalizeHealth lifts', () => {
  it('loads old data without lifts', () => {
    const h = normalizeHealth({ version: 2, weights: { '2026-01-01': 70 }, exercises: [] });
    expect(h.lifts).toEqual({});
    expect(h.weights['2026-01-01']).toBe(70);
  });
  it('validates and clamps sets defensively', () => {
    const h = normalizeHealth({
      lifts: {
        '2026-11-01': [
          { id: 'a', move: '  벤치   프레스 ', kg: '60', reps: 5.4, rpe: 8.3, note: ' 좋음 ' },
          { move: '스쿼트', kg: 100, reps: 5, rpe: 3 },
          { move: '', kg: 60, reps: 5 },
          { move: '데드', kg: -5, reps: 5 },
          { move: '데드', kg: 100, reps: 0 },
          { move: '데드', kg: 5000, reps: 5 },
          'junk',
        ],
        'bad-date': [{ move: '벤치', kg: 60, reps: 5 }],
        '2026-11-02': 'nope',
        '2026-11-03': [],
      },
    });
    expect(Object.keys(h.lifts)).toEqual(['2026-11-01']);
    const [a, b] = h.lifts['2026-11-01'];
    expect(h.lifts['2026-11-01']).toHaveLength(2);
    expect(a).toEqual({ id: 'a', move: '벤치 프레스', kg: 60, reps: 5, rpe: 8.5, note: '좋음' });
    expect(b.rpe).toBeUndefined();
    expect(typeof b.id).toBe('string');
  });
});
