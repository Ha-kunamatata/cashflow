import { describe, it, expect } from 'vitest';
import { todayRows, routinesFirst } from './today';
import { emptyHealth } from './model';
import * as D from './date';

const date = '2026-12-04'; // 금요일
const dowOf = D.dow(date);

describe('todayRows', () => {
  it('shows prompts for a brand-new user', () => {
    const rows = todayRows(emptyHealth(), date);
    expect(rows.map((r) => r.key)).toEqual(['weight', 'sleep', 'water', 'exercise']);
    expect(rows.find((r) => r.key === 'weight')).toMatchObject({ value: '기록 전', done: false, empty: true });
    expect(rows.find((r) => r.key === 'sleep')).toMatchObject({ value: '기록 전', empty: true });
    expect(rows.find((r) => r.key === 'water')).toMatchObject({ value: '0/8잔', done: false, empty: true });
    // 예정된 운동이 없으면 쉬는 날이고, 비어 있다고 재촉하지 않는다
    expect(rows.find((r) => r.key === 'exercise')).toMatchObject({ value: '쉬는 날', done: false, empty: false });
  });

  it('reports values and goals once logged', () => {
    const h = emptyHealth();
    h.profile.waterGoal = 6;
    h.profile.sleepGoal = 7;
    h.weights[date] = 72.35;
    h.sleep[date] = 7.5;
    h.water[date] = 6;
    h.exercises.push({ id: 'a', name: '스쿼트', target: 50, unit: '회', days: [dowOf], createdOn: '2026-01-01', archivedOn: null });
    h.exercises.push({ id: 'b', name: '걷기', target: 30, unit: '분', days: [dowOf], createdOn: '2026-01-01', archivedOn: null });
    h.logs[date] = { a: { done: true, value: 50 } };
    const rows = Object.fromEntries(todayRows(h, date).map((r) => [r.key, r]));
    expect(rows.weight).toMatchObject({ value: '72.3kg', done: true, empty: false });
    expect(rows.sleep.done).toBe(true);
    expect(rows.water).toMatchObject({ value: '6/6잔', done: true });
    expect(rows.exercise).toMatchObject({ value: '1/2', done: false, empty: false });
  });

  it('marks short sleep as logged but not done', () => {
    const h = emptyHealth();
    h.sleep[date] = 5;
    const sleep = todayRows(h, date).find((r) => r.key === 'sleep')!;
    expect(sleep).toMatchObject({ done: false, empty: false });
  });
});

describe('routinesFirst', () => {
  const withRoutine = () => {
    const h = emptyHealth();
    h.routines.push({ id: 'r', name: '상체', items: [{ move: '벤치프레스', sets: 3, reps: 8 }] });
    return h;
  };
  it('is false without routines', () => expect(routinesFirst(emptyHealth(), false, date)).toBe(false));
  it('leads with routines before the workout starts', () => expect(routinesFirst(withRoutine(), false, date)).toBe(true));
  it('leads with the logger while a routine runs', () => expect(routinesFirst(withRoutine(), true, date)).toBe(false));
  it('leads with the logger once sets are logged today', () => {
    const h = withRoutine();
    h.lifts[date] = [{ id: 's', move: '스쿼트', kg: 60, reps: 5 }];
    expect(routinesFirst(h, false, date)).toBe(false);
  });
});
