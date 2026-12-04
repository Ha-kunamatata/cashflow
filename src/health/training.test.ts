import { describe, it, expect } from 'vitest';
import * as T from './training';
import * as L from './lifts';
import { emptyHealth, normalizeHealth, normalizeRoutine, type HealthData, type LiftSet, type Routine } from './model';

let n = 0;
const set = (move: string, kg: number, reps: number): LiftSet => ({ id: `t${++n}`, move, kg, reps });
function withLifts(days: Record<string, [string, number, number][]>): HealthData {
  const h = emptyHealth();
  for (const [d, list] of Object.entries(days)) h.lifts[d] = list.map(([m, kg, r]) => set(m, kg, r));
  return h;
}

describe('normalizeHealth (new strength fields)', () => {
  it('fills empty defaults for old data without routines, groups or rest', () => {
    const h = normalizeHealth({ weights: { '2026-01-01': 70 }, lifts: { '2026-01-01': [{ move: '스쿼트', kg: 60, reps: 5 }] } });
    expect(h.routines).toEqual([]);
    expect(h.moveGroups).toEqual({});
    expect(h.liftRest).toEqual({});
    expect(h.lifts['2026-01-01']).toHaveLength(1);
  });

  it('keeps valid routines and drops broken ones and items', () => {
    const h = normalizeHealth({
      routines: [
        { id: 'r1', name: '  상체   A ', items: [
          { move: ' 벤치  프레스 ', sets: 4, reps: 8 },
          { move: '', sets: 3, reps: 10 }, // 이름 없음
          { move: '로우', sets: 'x', reps: 10 }, // 세트 수 이상
          { move: '컬', sets: 99, reps: 0 }, // 범위 밖은 맞춤
          'junk',
        ] },
        { id: 'r2', name: '', items: [{ move: '스쿼트', sets: 3, reps: 5 }] }, // 이름 없음
        { id: 'r3', name: '빈 루틴', items: [] }, // 종목 없음
        { id: 'r1', name: '중복 id', items: [{ move: '스쿼트', sets: 3, reps: 5 }] },
        null,
      ],
    });
    expect(h.routines).toHaveLength(2);
    expect(h.routines[0]).toEqual({ id: 'r1', name: '상체 A', items: [{ move: '벤치 프레스', sets: 4, reps: 8 }, { move: '컬', sets: 10, reps: 1 }] });
    expect(h.routines[1].name).toBe('중복 id');
    expect(h.routines[1].id).not.toBe('r1');
  });

  it('caps routine items and name length', () => {
    const items = Array.from({ length: 30 }, (_, i) => ({ move: `종목${i}`, sets: 3, reps: 10 }));
    const r = normalizeRoutine({ name: '아주아주아주아주아주아주아주아주긴 이름입니다', items })!;
    expect(r.items).toHaveLength(12);
    expect(r.name.length).toBeLessThanOrEqual(20);
    expect(r.id).toBeTruthy();
  });

  it('normalizes move groups and rest times', () => {
    const h = normalizeHealth({
      moveGroups: { '케이블 크로스': 'chest', 'X': 'wings', '': 'back', '랫': 3 },
      liftRest: { '벤치 프레스': 95.4, '스쿼트': 5, '컬': 'abc', '로우': 9999, '데드': 180 },
    });
    expect(h.moveGroups).toEqual({ '케이블크로스': 'chest' });
    expect(h.liftRest).toEqual({ '벤치프레스': 95, '데드': 180 });
  });

  it('survives garbage in new fields', () => {
    const h = normalizeHealth({ routines: 'x', moveGroups: [1, 2], liftRest: null });
    expect(h.routines).toEqual([]);
    expect(h.moveGroups).toEqual({});
    expect(h.liftRest).toEqual({});
  });
});

describe('routineProgress', () => {
  const r: Routine = { id: 'r', name: 'A', items: [{ move: '벤치프레스', sets: 3, reps: 8 }, { move: '바벨 로우', sets: 2, reps: 8 }, { move: '벤치프레스', sets: 1, reps: 12 }] };
  it('counts sets per item in order and fills repeated moves front first', () => {
    const day = [set('벤치 프레스', 60, 8), set('벤치프레스', 60, 8), set('바벨로우', 50, 8), set('벤치프레스', 60, 8), set('벤치프레스', 40, 12)];
    const p = T.routineProgress(r, day);
    expect(p.map((x) => x.done)).toEqual([3, 1, 1]);
    expect(p.map((x) => x.complete)).toEqual([true, false, true]);
    expect(T.nextOpenItem(p, 0)).toBe(1);
    expect(T.nextOpenItem(p, 2)).toBe(1);
  });
  it('returns -1 when everything is done', () => {
    const day = [...Array(4)].map(() => set('벤치프레스', 60, 8)).concat([set('바벨로우', 50, 8), set('바벨로우', 50, 8)]);
    expect(T.nextOpenItem(T.routineProgress(r, day))).toBe(-1);
    expect(T.routineSetCount(r)).toBe(6);
  });
  it('templates are valid routines', () => {
    for (const t of T.ROUTINE_TEMPLATES) expect(normalizeRoutine({ name: t.name, items: t.items })?.items).toHaveLength(t.items.length);
  });
});

describe('rest timer', () => {
  it('gives longer rest to big lower compounds and shorter to isolation', () => {
    expect(T.restKind('백 스쿼트')).toBe('heavy');
    expect(T.restKind('데드리프트')).toBe('heavy');
    expect(T.restKind('벤치프레스')).toBe('compound');
    expect(T.restKind('덤벨컬')).toBe('isolation');
    expect(T.restKind('레그 익스텐션')).toBe('isolation');
    expect(T.restKind('레그컬')).toBe('isolation');
    const h = emptyHealth();
    expect(T.restFor(h, '스쿼트')).toBe(180);
    expect(T.restFor(h, '랫풀다운')).toBe(120);
    expect(T.restFor(h, '사이드 레터럴 레이즈')).toBe(60);
    h.liftRest['스쿼트'] = 150;
    expect(T.restFor(h, '스 쿼트')).toBe(150);
  });
  it('counts down from a timestamp and goes negative after the end', () => {
    const t = { move: '스쿼트', start: 1_000_000, dur: 90 };
    expect(T.restLeft(t, 1_000_000)).toBe(90);
    expect(T.restLeft(t, 1_000_000 + 500)).toBe(90);
    expect(T.restLeft(t, 1_000_000 + 89_100)).toBe(1);
    expect(T.restLeft(t, 1_000_000 + 90_000)).toBe(0);
    expect(T.restLeft(t, 1_000_000 + 95_000)).toBe(-5);
    expect(T.fmtClock(125)).toBe('2:05');
    expect(T.fmtClock(-7)).toBe('0:07');
  });
  it('clamps rest and drops stale or broken saved timers', () => {
    expect(T.clampRest(5)).toBe(15);
    expect(T.clampRest(1000)).toBe(600);
    const now = 10_000_000;
    expect(T.normalizeRest({ move: '벤치', start: now - 30_000, dur: 120 }, now)).toEqual({ move: '벤치', start: now - 30_000, dur: 120 });
    expect(T.normalizeRest({ move: '벤치', start: now - 60 * 60_000, dur: 120 }, now)).toBeNull();
    expect(T.normalizeRest({ move: '벤치', start: now + 3_600_000, dur: 120 }, now)).toBeNull();
    expect(T.normalizeRest({ start: 'x', dur: 120 }, now)).toBeNull();
    expect(T.normalizeRest({ start: now, dur: 2 }, now)).toBeNull();
    expect(T.normalizeRest('nope', now)).toBeNull();
  });
});

describe('muscle groups', () => {
  it('guesses groups from names with secondary muscles at half a set', () => {
    expect(T.guessContrib('벤치프레스')).toEqual({ chest: 1, triceps: 0.5, shoulders: 0.5 });
    expect(T.guessContrib('인클라인 덤벨 플라이')).toEqual({ chest: 1 });
    expect(T.guessContrib('랫풀다운')).toEqual({ back: 1, biceps: 0.5 });
    expect(T.guessContrib('케이블 푸시다운')).toEqual({ triceps: 1 });
    expect(T.guessContrib('루마니안 데드리프트')).toEqual({ glutes: 1 });
    expect(T.guessContrib('데드리프트')).toEqual({ glutes: 1, back: 0.5 });
    expect(T.guessContrib('레그 익스텐션')).toEqual({ quads: 1 });
    expect(T.guessContrib('레그컬')).toEqual({ glutes: 1 });
    expect(T.guessContrib('카프레이즈')).toEqual({ calves: 1 });
    expect(T.guessContrib('행잉 레그레이즈')).toEqual({ core: 1 });
    expect(T.guessContrib('사이드 레터럴 레이즈')).toEqual({ shoulders: 1 });
    expect(T.guessContrib('업라이트 로우')).toEqual({ shoulders: 1 });
    expect(T.guessContrib('해머컬')).toEqual({ biceps: 1 });
    expect(T.guessContrib('Back Squat')).toEqual({ quads: 1, glutes: 0.5 });
    expect(T.guessContrib('케틀벨 스윙')).toBeNull();
  });
  it('uses the user-picked group over the guess', () => {
    const h = emptyHealth();
    h.moveGroups['케틀벨스윙'] = 'glutes';
    h.moveGroups['벤치프레스'] = 'triceps';
    expect(T.contribOf(h, '케틀벨 스윙')).toEqual({ glutes: 1 });
    expect(T.primaryGroup(h, '벤치프레스')).toBe('triceps');
    expect(T.primaryGroup(emptyHealth(), '벤치프레스')).toBe('chest');
    expect(T.primaryGroup(emptyHealth(), '케틀벨 스윙')).toBeNull();
  });
  it('drops warm-up sets lighter than 60% of the top set', () => {
    const day = [set('스쿼트', 20, 10), set('스쿼트', 60, 5), set('스쿼트', 100, 5), set('스쿼트', 100, 5), set('풀업', 0, 8), set('컬', 10, 12)];
    expect(T.workingSets(day).map((s) => s.kg)).toEqual([60, 100, 100, 0, 10]);
  });
  it('counts working sets per group for the week, Monday start', () => {
    // 2026-11-30은 월요일
    const h = withLifts({
      '2026-11-29': [['벤치프레스', 60, 8]], // 지난주 일요일, 제외
      '2026-11-30': [['벤치프레스', 20, 10], ['벤치프레스', 60, 8], ['벤치프레스', 60, 8], ['바벨로우', 50, 8]],
      '2026-12-02': [['스쿼트', 80, 5], ['케틀벨 스윙', 16, 15], ['케틀벨 스윙', 16, 15]],
      '2026-12-05': [['벤치프레스', 60, 8]], // end 이후, 제외
    });
    const w = T.groupSetsForWeek(h, '2026-12-04');
    expect(w.week).toBe('2026-11-30');
    expect(w.sets.chest).toBe(2);
    expect(w.sets.triceps).toBe(1);
    expect(w.sets.shoulders).toBe(1);
    expect(w.sets.back).toBe(1);
    expect(w.sets.biceps).toBe(0.5);
    expect(w.sets.quads).toBe(1);
    expect(w.sets.glutes).toBe(0.5);
    expect(w.unknown).toEqual([{ move: '케틀벨 스윙', sets: 2 }]);
    expect(w.total).toBe(6);
    const all = T.groupSetsForWeek(h, '2026-12-04', '2026-12-06');
    expect(all.sets.chest).toBe(3);
  });
  it('flags under-trained main groups and grades status', () => {
    const h = withLifts({ '2026-11-30': Array.from({ length: 12 }, () => ['벤치프레스', 60, 8] as [string, number, number]) });
    const w = T.groupSetsForWeek(h, '2026-12-04');
    const u = T.underTrained(w);
    expect(u.find((x) => x.group === 'chest')).toBeUndefined();
    expect(u[0].sets).toBe(0);
    expect(u.find((x) => x.group === 'triceps')).toEqual({ group: 'triceps', sets: 6, need: 4 });
    expect(T.groupStatus(0)).toBe('none');
    expect(T.groupStatus(9.5)).toBe('low');
    expect(T.groupStatus(10)).toBe('ok');
    expect(T.groupStatus(20)).toBe('ok');
    expect(T.groupStatus(21)).toBe('high');
  });
  it('judges push and pull balance', () => {
    const base = T.groupSetsForWeek(emptyHealth(), '2026-12-04');
    const mk = (s: Partial<Record<string, number>>) => ({ ...base, sets: { ...base.sets, ...s } });
    expect(T.pushPull(mk({ chest: 1, back: 1 })).verdict).toBe('none');
    expect(T.pushPull(mk({ chest: 10, back: 9 })).verdict).toBe('ok');
    expect(T.pushPull(mk({ chest: 12, triceps: 4, back: 6 })).verdict).toBe('push');
    expect(T.pushPull(mk({ chest: 3, back: 8, biceps: 2 })).verdict).toBe('pull');
    expect(T.pushPull(mk({ chest: 6 })).verdict).toBe('push');
  });
});

describe('liftDaySummaries', () => {
  it('summarizes sets, volume and PR count per day', () => {
    const h = withLifts({
      '2026-12-01': [['벤치프레스', 60, 5], ['벤치프레스', 60, 5]],
      '2026-12-03': [['벤치프레스', 62.5, 5], ['스쿼트', 100, 5]],
      '2026-12-04': [['벤치프레스', 50, 5]],
    });
    const m = T.liftDaySummaries(h);
    expect(m.get('2026-12-01')).toEqual({ sets: 2, volume: 600, prs: 0, moves: 1 });
    expect(m.get('2026-12-03')).toEqual({ sets: 2, volume: 812.5, prs: 1, moves: 2 });
    expect(m.get('2026-12-04')!.prs).toBe(0);
  });
  it('matches prIdsOn for every day on random data', () => {
    let seed = 7;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    const moves = ['벤치프레스', '스쿼트', '풀업'];
    const days: Record<string, [string, number, number][]> = {};
    for (let i = 1; i <= 25; i++) {
      const d = `2026-10-${String(i).padStart(2, '0')}`;
      days[d] = Array.from({ length: 1 + Math.floor(rnd() * 5) }, () => {
        const m = moves[Math.floor(rnd() * 3)];
        return [m, m === '풀업' ? 0 : 40 + Math.floor(rnd() * 12) * 2.5, 1 + Math.floor(rnd() * 14)] as [string, number, number];
      });
    }
    const h = withLifts(days);
    const m = T.liftDaySummaries(h);
    for (const d of Object.keys(days)) expect(m.get(d)!.prs).toBe(L.prIdsOn(h, d).size);
  });
});
