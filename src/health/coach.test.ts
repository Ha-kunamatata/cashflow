import { describe, it, expect } from 'vitest';
import * as D from './date';
import { emptyHealth, type HealthData } from './model';
import { patterns, targetTips, goalChance, niceStep, bhQ } from './coach';
import { slopeFit } from './analytics';

const T = '2026-12-04';
let seed = 3;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;

function base(): HealthData {
  const h = emptyHealth();
  h.profile.sleepGoal = 7;
  h.profile.waterGoal = 8;
  h.exercises = [{ id: 'sq', name: '스쿼트', target: 50, unit: '회', days: [0, 1, 2, 3, 4, 5, 6], createdOn: '2026-08-01', archivedOn: null }];
  return h;
}

describe('patterns', () => {
  it('finds that good sleep goes with a better mood', () => {
    const h = base();
    for (const d of D.range(D.add(T, -89), T)) {
      const good = rnd() < 0.5;
      h.sleep[d] = good ? 7.5 : 5.5;
      h.journal[d] = { mood: good ? (rnd() < 0.8 ? 4 : 3) : (rnd() < 0.8 ? 2 : 3) };
    }
    const p = patterns(h, T);
    const s = p.find((x) => x.id === 'sleep-mood');
    expect(s).toBeDefined();
    expect(s!.strength).toBe('뚜렷');
    expect(s!.title).toContain('좋아요');
  });

  it('stays quiet when there is no real difference', () => {
    const h = base();
    for (const d of D.range(D.add(T, -89), T)) {
      h.sleep[d] = rnd() < 0.5 ? 7.5 : 5.5;
      h.journal[d] = { mood: 1 + Math.floor(rnd() * 5) };
      h.water[d] = Math.floor(rnd() * 10);
    }
    const p = patterns(h, T);
    expect(p.find((x) => x.id === 'sleep-mood')).toBeUndefined();
    expect(p.find((x) => x.id === 'water-mood')).toBeUndefined();
  });

  it('needs enough days in each group', () => {
    const h = base();
    for (const d of D.range(D.add(T, -6), T)) { h.sleep[d] = 8; h.journal[d] = { mood: 5 }; }
    h.sleep[T] = 4; h.journal[T] = { mood: 1 };
    expect(patterns(h, T)).toHaveLength(0);
  });

  it('gives a range for the difference', () => {
    const h = base();
    for (const d of D.range(D.add(T, -89), T)) {
      const good = rnd() < 0.5;
      h.sleep[d] = good ? 7.5 : 5.5;
      h.journal[d] = { mood: good ? (rnd() < 0.8 ? 4 : 3) : (rnd() < 0.8 ? 2 : 3) };
    }
    const s = patterns(h, T).find((x) => x.id === 'sleep-mood')!;
    expect(s.range).toMatch(/^차이 \d\.\d점~\d\.\d점$/);
    expect(s.q).toBeGreaterThanOrEqual(s.p);
  });

  it('notices better sleep on nights after a workout', () => {
    const h = base();
    for (const d of D.range(D.add(T, -89), T)) {
      const did = rnd() < 0.6;
      if (did) h.logs[d] = { sq: { done: true } };
      h.sleep[D.add(d, 1)] = (did ? 7.6 : 6.6) + (rnd() - 0.5) * 0.8;
    }
    const e = patterns(h, T).find((x) => x.id === 'ex-sleep');
    expect(e).toBeDefined();
    expect(e!.title).toContain('더 오래');
  });

  it('notices weekend catch-up sleep', () => {
    const h = base();
    for (const d of D.range(D.add(T, -41), T)) {
      const k = D.dow(d);
      h.sleep[d] = k === 0 || k === 6 ? 9 + rnd() * 0.5 : 6 + rnd() * 0.5;
    }
    expect(patterns(h, T).some((x) => x.id === 'weekend-sleep')).toBe(true);
  });
});

describe('targetTips', () => {
  it('suggests raising a target that is always met', () => {
    const h = base();
    for (const d of D.range(D.add(T, -21), D.add(T, -1))) h.logs[d] = { sq: { done: true, value: 55 } };
    const t = targetTips(h, T);
    expect(t).toHaveLength(1);
    expect(t[0]).toMatchObject({ kind: 'up', from: 50, to: 55 });
  });

  it('suggests lowering a target that is mostly missed', () => {
    const h = base();
    for (const d of D.range(D.add(T, -21), D.add(T, -1)).filter((_, i) => i % 4 === 0)) h.logs[d] = { sq: { done: true, value: 30 } };
    const t = targetTips(h, T);
    expect(t[0]).toMatchObject({ kind: 'down', from: 50, to: 40 });
  });

  it('leaves a new or middling exercise alone', () => {
    const h = base();
    h.exercises[0].createdOn = D.add(T, -5);
    expect(targetTips(h, T)).toHaveLength(0);
    const h2 = base();
    for (const d of D.range(D.add(T, -21), D.add(T, -1)).filter((_, i) => i % 3 !== 0)) h2.logs[d] = { sq: { done: true } };
    expect(targetTips(h2, T)).toHaveLength(0);
  });

  it('rounds to friendly numbers', () => {
    expect(niceStep(55, 1)).toBe(55);
    expect(niceStep(33, 1)).toBe(34);
    expect(niceStep(8.8, 1)).toBe(9);
    expect(niceStep(0.4, -1)).toBe(1);
  });
});

describe('goalChance', () => {
  function losing(perDay: number, noise = 0.3) {
    const h = base();
    h.profile.goalWeight = 70;
    h.profile.goalDate = D.add(T, 60);
    D.range(D.add(T, -27), T).forEach((d, i) => { h.weights[d] = 78 + perDay * i + (rnd() - 0.5) * noise * 2; });
    return h;
  }
  it('is high when the trend gets there with room to spare', () => {
    // 하루 0.1kg씩 빠지면 60일 뒤 목표보다 훨씬 아래
    const g = goalChance(losing(-0.1), T)!;
    expect(g.p).toBeGreaterThan(0.9);
    expect(g.nowPerWeek).toBeLessThan(0);
  });
  it('is low when the trend is flat', () => {
    const g = goalChance(losing(0), T)!;
    expect(g.p).toBeLessThan(0.1);
    expect(g.needPerWeek).toBeLessThan(-0.5);
  });
  it('needs a goal date and enough records', () => {
    const h = losing(-0.1);
    h.profile.goalDate = null;
    expect(goalChance(h, T)).toBeNull();
  });
});

describe('bhQ', () => {
  it('adjusts p-values by rank and keeps them monotone', () => {
    const q = bhQ([0.01, 0.04, 0.03, 0.5]);
    // 정렬: 0.01(1), 0.03(2), 0.04(3), 0.5(4) → 0.04, 0.0533, 0.0533, 0.5
    expect(q[0]).toBeCloseTo(0.04);
    expect(q[2]).toBeCloseTo(0.16 / 3);
    expect(q[1]).toBeCloseTo(0.16 / 3);
    expect(q[3]).toBeCloseTo(0.5);
  });
});

describe('slopeFit', () => {
  const pts = (ws: number[]) => ws.map((w, i) => ({ date: D.add(T, i - ws.length + 1), w }));
  it('ignores a single typo', () => {
    const ws = Array.from({ length: 20 }, (_, i) => 80 - 0.1 * i);
    ws[12] = 8.0;
    expect(slopeFit(pts(ws))!.k).toBeCloseTo(-0.1, 2);
  });
  it('widens the error when swings last several days', () => {
    // 같은 크기의 흔들림이라도 며칠씩 이어지면 정보가 적다
    const wave = Array.from({ length: 28 }, (_, i) => 80 + 0.6 * Math.sin(i / 3));
    const jitter = Array.from({ length: 28 }, (_, i) => 80 + 0.6 * (i % 2 ? 1 : -1) * Math.abs(Math.sin(i / 3)));
    expect(slopeFit(pts(wave))!.se).toBeGreaterThan(slopeFit(pts(jitter))!.se);
  });
});
