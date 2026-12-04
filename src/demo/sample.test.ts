import { describe, it, expect } from 'vitest';
import { buildDemoLife, seeded, DEMO_DAYS } from './sample';
import { validateState } from '../state';
import { normalizeHealth, hasContent as healthHas } from '../health/model';
import { normalizeGrowth, hasContent as growthHas } from '../growth/model';
import * as D from '../health/date';

const NOW = new Date(2026, 11, 4, 9, 30);
const today = D.fmt(NOW);

describe('seeded', () => {
  it('같은 씨앗이면 같은 수열', () => {
    const a = seeded(42), b = seeded(42);
    const xs = Array.from({ length: 5 }, a), ys = Array.from({ length: 5 }, b);
    expect(xs).toEqual(ys);
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
  });
});

describe('buildDemoLife', () => {
  it('같은 날, 같은 씨앗이면 늘 같다 (순수 함수)', () => {
    expect(JSON.stringify(buildDemoLife(NOW))).toBe(JSON.stringify(buildDemoLife(new Date(NOW))));
  });

  it('씨앗이 다르면 다른 기록', () => {
    expect(JSON.stringify(buildDemoLife(NOW, 1).money.ledgerData)).not.toBe(JSON.stringify(buildDemoLife(NOW, 2).money.ledgerData));
  });

  it('날짜는 모두 오늘 기준: 다른 날 만들어도 오늘에서 같은 거리에 기록이 있다', () => {
    const later = new Date(2027, 2, 18, 20, 0);
    const a = buildDemoLife(NOW), b = buildDemoLife(later);
    const shape = (l: ReturnType<typeof buildDemoLife>, t: string) =>
      Object.keys(l.health.weights).map((k) => D.diff(t, k)).sort((x, y) => x - y);
    expect(shape(a, today)).toEqual(shape(b, D.fmt(later)));
    // 가장 최근 체중이 오늘이다
    expect(Object.keys(b.health.weights).sort().pop()).toBe(D.fmt(later));
  });

  it('기록은 지난 5주 안에만 있고 미래 기록은 없다', () => {
    const l = buildDemoLife(NOW);
    const first = D.add(today, -DEMO_DAYS + 1);
    const keys = [
      ...Object.keys(l.money.ledgerData || {}),
      ...Object.keys(l.health.weights), ...Object.keys(l.health.logs), ...Object.keys(l.health.lifts),
      ...Object.keys(l.growth.sessions),
    ];
    expect(keys.length).toBeGreaterThan(80);
    for (const k of keys) {
      expect(k >= first, k).toBe(true);
      expect(k <= today, k).toBe(true);
    }
  });

  it('앱의 검증과 정리를 그대로 통과한다', () => {
    const l = buildDemoLife(NOW);
    expect(validateState(l.money)).toBe(true);
    const h = normalizeHealth(JSON.parse(JSON.stringify(l.health)));
    const g = normalizeGrowth(JSON.parse(JSON.stringify(l.growth)));
    expect(healthHas(h) && growthHas(g)).toBe(true);
    expect(Object.keys(h.weights).length).toBe(Object.keys(l.health.weights).length);
    expect(Object.keys(h.lifts).length).toBe(Object.keys(l.health.lifts).length);
    expect(g.cards.length).toBe(l.growth.cards.length);
    expect(g.goals.map((x) => x.name)).toEqual(l.growth.goals.map((x) => x.name));
  });

  it('그럴듯한 숫자: 체중은 목표 쪽으로, 지출은 100원 단위, 지난 가계부는 잔고에 이미 반영', () => {
    const l = buildDemoLife(NOW);
    const ws = Object.entries(l.health.weights).sort(([a], [b]) => (a < b ? -1 : 1)).map(([, w]) => w);
    expect(ws[0]).toBeGreaterThan(ws[ws.length - 1]);
    expect(ws.every((w) => w > 60 && w < 80)).toBe(true);
    const items = Object.values(l.money.ledgerData || {}).flat();
    expect(items.every((i) => i.amount > 0 && i.amount % 100 === 0)).toBe(true);
    for (const [dk, list] of Object.entries(l.money.ledgerData || {})) {
      const net = list.reduce((s, i) => s + (i.type === 'expense' ? i.amount : -i.amount), 0);
      expect(l.money.appliedCheckData?.[dk] ?? 0).toBe(net);
    }
    expect(l.money.balance).toBeGreaterThan(0);
  });

  it('오늘 할 일이 남아 있다 (다 끝난 하루로 보이지 않게)', () => {
    const l = buildDemoLife(NOW);
    expect(l.growth.plans[today].some((p) => !p.done)).toBe(true);
    expect(l.growth.cards.some((c) => c.due <= today)).toBe(true);
    expect(l.health.water[today] || 0).toBeLessThan(l.health.profile.waterGoal);
  });

  it('예시 글(메모, 이름, 카드)에 가운데 점을 쓰지 않는다', () => {
    const l = buildDemoLife(NOW);
    const texts = [
      ...Object.values(l.money.ledgerData || {}).flat().map((i) => i.memo || ''),
      ...(l.money.entries || []).map((e) => e.name),
      ...(l.money.goals || []).map((g) => g.name),
      ...Object.values(l.health.journal).map((j) => j.note || ''),
      ...l.growth.cards.flatMap((c) => [c.front, c.back || '']),
      ...l.growth.goals.map((g) => g.name),
    ];
    expect(texts.join('|')).not.toContain('·');
  });
});
