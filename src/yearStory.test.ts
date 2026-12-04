import { describe, it, expect } from 'vitest';
import {
  buildYearStory, storyTitle, storyRange, longestRun, yearPRs, bestFinding, hasStoryCards,
  STORY_RULES, TITLE_RULES, type StoryInput, type StoryHealth, type StoryStats, type YearStory,
} from './yearStory';
import { reviewYearFor } from './yearReview';
import type { LedgerData } from './types';
import type { GrowthData } from './growth/model';

const pad = (n: number) => String(n).padStart(2, '0');
const key = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const day = (s: string, n: number) => { const [y, m, d] = s.split('-').map(Number); return key(new Date(y, m - 1, d + n)); };
const range = (a: string, b: string) => { const o: string[] = []; for (let d = a; d <= b; d = day(d, 1)) o.push(d); return o; };
const fmt = (n: number) => `${Math.round(n / 10000)}만원`;
const TODAY = new Date(2026, 11, 4);

const add = (l: LedgerData, dk: string, category: string, amount: number, type: 'expense' | 'income' = 'expense') =>
  (l[dk] ||= []).push({ id: `${dk}-${(l[dk] || []).length}`, type, category, amount, memo: '' });

const growthOf = (sessions: Record<string, { minutes: number; subjectId?: string | null }[]>, extra: Partial<GrowthData> = {}): GrowthData => ({
  subjects: [{ id: 's1', name: '영어', color: 0, archivedOn: null }, { id: 's2', name: '정보처리기사', color: 1, archivedOn: null }],
  sessions: Object.fromEntries(Object.entries(sessions).map(([d, l]) => [d, l.map((x, i) => ({ id: `${d}${i}`, subjectId: x.subjectId ?? null, minutes: x.minutes }))])),
  books: [], goals: [], cards: [], reviewLog: [], routines: [], plans: {}, reviews: {},
  profile: { dailyMin: 60, yearBooks: 12 }, prefs: { onboardingDismissed: false }, version: 1, updatedAt: 0,
  ...extra,
} as GrowthData);

const emptyHealth = (): StoryHealth => ({ weights: {}, logs: {}, sleep: {}, water: {}, lifts: {} });

function input(o: Partial<StoryInput>): StoryInput {
  return { year: 2026, today: TODAY, ledger: {}, health: null, growth: null, cashflow: null, ringDays: null, showAmounts: false, fmt, findings: false, ...o };
}
const ids = (s: YearStory) => s.cards.map((c) => c.id);
const card = (s: YearStory, id: string) => s.cards.find((c) => c.id === id);
const allText = (s: YearStory) => JSON.stringify(s.cards);

// ── 한 해를 꽉 채운 사용자 ──
let seed = 7;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };

function fullYear() {
  seed = 7;
  const ledger: LedgerData = {};
  const health = emptyHealth();
  health.profile = { goalWeight: 70 };
  const sessions: Record<string, { minutes: number; subjectId: string }[]> = {};
  const ringDays: string[] = [];
  let w = 76;
  // 작년 벤치프레스 기록
  health.lifts!['2025-11-03'] = [{ move: '벤치프레스', kg: 60, reps: 5 }];
  range('2026-01-01', '2026-12-04').forEach((d, i) => {
    const workout = rnd() < 0.5;
    if (workout) health.logs[d] = { a: { done: true } };
    if (workout && i % 3 === 0) health.lifts![d] = [{ move: '벤치프레스', kg: 60 + Math.floor(i / 30) * 2.5, reps: 5 }];
    const sleep = 5.5 + Math.round(rnd() * 6) / 2;
    health.sleep![d] = sleep;
    if (i % 4 === 0) { w -= 0.04; health.weights[d] = Math.round(w * 10) / 10; }
    if (i % 6 !== 5) {
      add(ledger, d, '배달', (workout ? 3000 : 18000) + Math.round(rnd() * 4000));
      add(ledger, d, '식비', (d.slice(5, 7) === '04' ? 4000 : 12000) + Math.round(rnd() * 3000));
    }
    if (rnd() < 0.8) sessions[d] = [{ minutes: (sleep >= 7 ? 80 : 40) + Math.round(rnd() * 20), subjectId: i % 3 ? 's1' : 's2' }];
    if (i % 5 === 0 || (i >= 100 && i < 106)) ringDays.push(d);
  });
  const cashflow = Array.from({ length: 12 }, () => ({ income: 3000000, expense: 2250000 }));
  return { ledger, health, growth: growthOf(sessions, { books: [{ id: 'b', title: '책', totalPages: 100, page: 100, status: 'done', addedOn: '2026-01-01', startedOn: '2026-01-02', finishedOn: '2026-03-01', rating: null, pageLog: {} }] }), cashflow, ringDays };
}

describe('buildYearStory: full year', () => {
  const data = fullYear();
  const s = buildYearStory(input({ ...data, findings: true }));

  it('makes a cover, 7 to 10 cards, and ends with the title card', () => {
    expect(s.cards.length).toBeGreaterThanOrEqual(7);
    expect(s.cards.length).toBeLessThanOrEqual(10);
    expect(s.cards[0].id).toBe('cover');
    expect(s.cards[s.cards.length - 1].id).toBe('summary');
    expect(hasStoryCards(s)).toBe(true);
    expect(s.partial).toBe(true);
    expect(s.upTo).toBe('2026-12-04');
  });

  it('keeps at most 8 facts and drops the lowest priority (subject) first', () => {
    expect(s.facts).toBe(STORY_RULES.maxFacts);
    expect(ids(s)).toEqual(['cover', 'study', 'workout', 'weight', 'rings', 'category', 'bestMonth', 'savings', 'finding', 'summary']);
    const noFind = buildYearStory(input({ ...data, findings: false }));
    expect(ids(noFind)).toContain('subject');
  });

  it('never lists words with the middle dot and hides amounts by default', () => {
    expect(allText(s)).not.toMatch(/\u00B7/);
    expect(allText(s)).not.toMatch(/만원/);
    const shown = buildYearStory(input({ ...data, showAmounts: true }));
    expect(card(shown, 'category')!.note).toMatch(/만원 썼어요$/);
    expect(card(shown, 'savings')!.note).toMatch(/만원 남겼어요$/);
  });

  it('fills the cards with honest numbers', () => {
    expect(card(s, 'study')!.line).toBe('그사이 책도 1권 끝까지 읽었어요');
    expect(card(s, 'workout')!.note).toMatch(/^올해 최고 기록: 벤치프레스 \d+(\.5)?kg × 5회$/);
    expect(card(s, 'savings')).toMatchObject({ big: '25', unit: '%', line: '차곡차곡 남겼어요' });
    expect(card(s, 'bestMonth')).toMatchObject({ big: '4', unit: '월' });
    expect(card(s, 'category')!.big).toBe('식비');
    expect(card(s, 'finding')!.sentence).toBe(true);
    expect(card(s, 'finding')!.note).toMatch(/원인은 아니에요$/);
    expect(card(s, 'rings')!.line).toBe('가장 길게는 6일 연속으로 채웠어요');
  });

  it('gives a deterministic title from the stats', () => {
    expect(s.title.key).toBe('allround');
    expect(card(s, 'summary')!.big).toBe('다 챙기는 올라운더');
    expect(card(s, 'summary')!.chips!.map((c) => c.seal)).toEqual(['智', '金', '體']);
    expect(buildYearStory(input({ ...data, findings: true })).title).toEqual(s.title);
  });
});

describe('buildYearStory: sparse data', () => {
  it('has no facts for an empty user', () => {
    const s = buildYearStory(input({}));
    expect(ids(s)).toEqual(['cover', 'summary']);
    expect(hasStoryCards(s)).toBe(false);
    expect(s.title.key).toBe('first-page');
    expect(card(s, 'summary')!.chips).toEqual([]);
  });

  it('makes a short story without empty cards', () => {
    const sessions: Record<string, { minutes: number; subjectId: string }[]> = {};
    for (const d of range('2026-03-01', '2026-03-10')) sessions[d] = [{ minutes: 70, subjectId: 's1' }];
    const s = buildYearStory(input({ growth: growthOf(sessions) }));
    expect(ids(s)).toEqual(['cover', 'study', 'subject', 'summary']);
    expect(card(s, 'subject')!.line).toBe('올해는 한 우물만 깊게 팠어요');
    expect(card(s, 'cover')!.big).toBe('10');
    expect(hasStoryCards(s)).toBe(true);
    for (const c of s.cards) { expect(c.big).not.toBe(''); expect(c.line).not.toBe(''); }
    // 칭호 카드의 요약 줄도 너무 적은 숫자는 빼요 (가계부 1일 같은 것)
    const one: LedgerData = {};
    add(one, '2026-03-02', '식비', 9000);
    const t = buildYearStory(input({ growth: growthOf(sessions), ledger: one }));
    expect(card(t, 'summary')!.chips).toEqual([{ seal: '智', text: '공부 11시간' }]);
  });
});

describe('card thresholds', () => {
  const studyGrowth = (days: number, minutes: number, subjectId: string | null = 's1') => {
    const sessions: Record<string, { minutes: number; subjectId: string | null }[]> = {};
    range('2026-02-01', day('2026-02-01', days - 1)).forEach((d, i) => { sessions[d] = [{ minutes: i === 0 ? minutes - (days - 1) * Math.floor(minutes / days) : Math.floor(minutes / days), subjectId }]; });
    return growthOf(sessions);
  };

  it('study: 600 minutes and 5 days', () => {
    expect(ids(buildYearStory(input({ growth: studyGrowth(5, 600) })))).toContain('study');
    expect(ids(buildYearStory(input({ growth: studyGrowth(5, 599) })))).not.toContain('study');
    expect(ids(buildYearStory(input({ growth: studyGrowth(4, 800) })))).not.toContain('study');
    const s = buildYearStory(input({ growth: studyGrowth(5, 600) }));
    expect(card(s, 'study')).toMatchObject({ big: '10', unit: '시간', line: '5일 동안 책상 앞에 앉았어요' });
  });

  it('study: says "꼬박 N일" only for 48 hours or more', () => {
    const s = buildYearStory(input({ growth: studyGrowth(60, 60 * 50) }));
    expect(card(s, 'study')!.line).toBe('꼬박 2일을 쉬지 않고 공부한 셈이에요');
  });

  it('subject: needs a named subject with 300 minutes', () => {
    const sessions: Record<string, { minutes: number; subjectId: string | null }[]> = {};
    range('2026-02-01', '2026-02-10').forEach((d, i) => { sessions[d] = [{ minutes: 60, subjectId: i < 5 ? 's2' : null }]; });
    expect(card(buildYearStory(input({ growth: growthOf(sessions) })), 'subject')).toMatchObject({ big: '정보처리기사' });
    sessions['2026-02-01'] = [{ minutes: 59, subjectId: 's2' }];
    expect(ids(buildYearStory(input({ growth: growthOf(sessions) })))).not.toContain('subject');
    const two: Record<string, { minutes: number; subjectId: string | null }[]> = {};
    range('2026-02-01', '2026-02-10').forEach((d, i) => { two[d] = [{ minutes: 60, subjectId: i < 7 ? 's1' : 's2' }]; });
    expect(card(buildYearStory(input({ growth: growthOf(two) })), 'subject')!.line).toBe('공부 시간의 70%를 여기에 썼어요');
  });

  it('workout: 12 days, counts lifts too', () => {
    const h = emptyHealth();
    range('2026-05-01', '2026-05-11').forEach((d) => { h.logs[d] = { a: { done: true } }; });
    expect(ids(buildYearStory(input({ health: h })))).not.toContain('workout');
    h.lifts!['2026-06-01'] = [{ move: '스쿼트', kg: 80, reps: 5 }];
    const s = buildYearStory(input({ health: h }));
    expect(card(s, 'workout')).toMatchObject({ big: '12', unit: '일', line: '가장 길게는 11일 연속으로 움직였어요' });
    expect(card(s, 'workout')!.note).toBeUndefined();
  });

  describe('weight', () => {
    const withWeights = (goal: number | null, ws: number[]) => {
      const h = emptyHealth();
      h.profile = { goalWeight: goal };
      ws.forEach((w, i) => { h.weights[day('2026-02-01', i * 7)] = w; });
      return buildYearStory(input({ health: h }));
    };
    it('needs a goal', () => {
      expect(ids(withWeights(null, [80, 79, 78, 77]))).not.toContain('weight');
    });
    it('shows a loss toward a lower goal from 0.5kg', () => {
      expect(card(withWeights(70, [80, 79, 78, 77]), 'weight')).toMatchObject({ big: '−3', unit: 'kg', line: '목표까지 7kg 남았어요' });
      expect(ids(withWeights(70, [80, 80, 80, 79.6]))).not.toContain('weight');
      expect(ids(withWeights(70, [80, 80, 80, 79.5]))).toContain('weight');
    });
    it('never shows a move away from the goal', () => {
      expect(ids(withWeights(70, [75, 76, 77, 78]))).not.toContain('weight');
      expect(ids(withWeights(80, [75, 74, 73, 72]))).not.toContain('weight');
    });
    it('celebrates reaching the goal and gaining toward a higher goal', () => {
      expect(card(withWeights(72, [75, 74, 73, 71.8]), 'weight')!.line).toBe('목표 체중에 닿았어요');
      expect(card(withWeights(65, [60, 61, 62, 62.4]), 'weight')!.big).toBe('+2.4');
    });
    it('says "유지" for a keep goal only within 1kg', () => {
      expect(card(withWeights(70, [70.2, 70.8, 69.6, 70.9]), 'weight')!.big).toBe('유지');
      expect(ids(withWeights(70, [70.2, 70.8, 72, 71.4]))).not.toContain('weight');
    });
    it('needs 4 weigh-ins', () => {
      expect(ids(withWeights(70, [80, 78, 77]))).not.toContain('weight');
    });
  });

  it('rings: 3 days, streak only when 2 or more in a row', () => {
    expect(ids(buildYearStory(input({ ringDays: ['2026-03-01', '2026-03-05'] })))).not.toContain('rings');
    const s = buildYearStory(input({ ringDays: ['2026-03-01', '2026-03-05', '2026-03-09'] }));
    expect(card(s, 'rings')).toMatchObject({ big: '3', line: '공부, 돈 기록, 몸을 하루에 다 챙긴 날이에요' });
  });

  it('category: 30 expenses, name comes from the data', () => {
    const l: LedgerData = {};
    for (let i = 0; i < 29; i++) add(l, day('2026-02-01', i), i % 2 ? '아무 카테고리, 이름' : '식비', 10000);
    expect(ids(buildYearStory(input({ ledger: l })))).not.toContain('category');
    add(l, '2026-03-05', '아무 카테고리, 이름', 50000);
    const c = card(buildYearStory(input({ ledger: l })), 'category')!;
    expect(c.big).toBe('아무 카테고리, 이름');
    expect(c.line).toMatch(/^지출의 \d+%가 여기로 갔어요$/);
    expect(c.note).toBe('가계부 30건 기준');
  });

  describe('bestMonth', () => {
    const months = (spends: number[], days = 8) => {
      const l: LedgerData = {};
      spends.forEach((s, m) => { for (let d = 1; d <= days; d++) add(l, `2026-${pad(m + 1)}-${pad(d)}`, '식비', s / days); });
      return l;
    };
    it('needs 3 finished months with 8 record days', () => {
      expect(card(buildYearStory(input({ ledger: months([100000, 80000, 100000]) })), 'bestMonth')).toMatchObject({ big: '2', line: '다른 달 평균보다 20% 덜 썼어요', note: '가계부 기준' });
      expect(ids(buildYearStory(input({ ledger: months([100000, 80000]) })))).not.toContain('bestMonth');
      expect(ids(buildYearStory(input({ ledger: months([100000, 80000, 100000], 7) })))).not.toContain('bestMonth');
    });
    it('needs a 10% gap', () => {
      expect(ids(buildYearStory(input({ ledger: months([100000, 91000, 100000]) })))).not.toContain('bestMonth');
    });
    it('ignores the month still in progress', () => {
      const l = months([100000, 100000, 100000, 0, 0, 0, 0, 0, 0, 0, 0, 10000]);
      expect(ids(buildYearStory(input({ ledger: l })))).not.toContain('bestMonth');
      expect(card(buildYearStory(input({ ledger: l, today: new Date(2027, 0, 5) })), 'bestMonth')!.big).toBe('12');
    });
  });

  describe('savings', () => {
    const cf = (n: number, income: number, expense: number) => Array.from({ length: 12 }, (_, i) => (i < n ? { income, expense } : null));
    it('needs 3 finished months and 5%', () => {
      expect(card(buildYearStory(input({ cashflow: cf(3, 100, 95) })), 'savings')).toMatchObject({ big: '5', line: '조금씩이라도 꾸준히 남겼어요', note: '3개월 수입 기준' });
      expect(ids(buildYearStory(input({ cashflow: cf(3, 100, 96) })))).not.toContain('savings');
      expect(ids(buildYearStory(input({ cashflow: cf(2, 100, 50) })))).not.toContain('savings');
      expect(card(buildYearStory(input({ cashflow: cf(5, 100, 60) })), 'savings')!.line).toBe('단단하게 모았어요');
    });
    it('never shows a negative rate', () => {
      expect(ids(buildYearStory(input({ cashflow: cf(11, 100, 140) })))).not.toContain('savings');
    });
    it('leaves out the current month', () => {
      const list = cf(12, 100, 100);
      list[11] = { income: 100000, expense: 0 };
      expect(ids(buildYearStory(input({ cashflow: list })))).not.toContain('savings');
    });
  });

  it('finding: only when the year has a clear link', () => {
    const data = fullYear();
    const f = bestFinding(data.ledger, data.health, data.growth, 2026, '2026-12-04');
    expect(f).not.toBeNull();
    expect(f!.first >= '2026-01-01').toBe(true);
    const flat: LedgerData = {};
    for (const d of range('2026-01-01', '2026-12-04')) add(flat, d, '식비', 10000);
    expect(bestFinding(flat, emptyHealth(), null, 2026, '2026-12-04')).toBeNull();
    // 3월 전에는 12주가 해 안에 들지 않는다
    expect(bestFinding(data.ledger, data.health, data.growth, 2026, '2026-03-10')).toBeNull();
  });
});

describe('year boundaries', () => {
  it('shows last year in January and counts the whole year', () => {
    expect(reviewYearFor(new Date(2027, 0, 20))).toBe(2026);
    expect(storyRange(2026, new Date(2027, 0, 20))).toEqual({ first: '2026-01-01', upTo: '2026-12-31', partial: false });
    expect(storyRange(2026, TODAY)).toEqual({ first: '2026-01-01', upTo: '2026-12-04', partial: true });
  });

  it('ignores records outside the year', () => {
    const sessions: Record<string, { minutes: number; subjectId: string }[]> = {};
    for (const d of [...range('2025-12-20', '2025-12-31'), ...range('2027-01-01', '2027-01-10')]) sessions[d] = [{ minutes: 120, subjectId: 's1' }];
    const h = emptyHealth();
    for (const d of range('2025-12-01', '2025-12-31')) h.logs[d] = { a: { done: true } };
    const s = buildYearStory(input({ growth: growthOf(sessions), health: h, ringDays: ['2025-12-30', '2025-12-31', '2027-01-01'], today: new Date(2027, 0, 20) }));
    expect(ids(s)).toEqual(['cover', 'summary']);
    expect(s.stats.studyMinutes).toBe(0);
    expect(s.stats.activeDays).toBe(0);
  });

  it('does not count days after today', () => {
    const h = emptyHealth();
    for (const d of range('2026-11-25', '2026-12-20')) h.logs[d] = { a: { done: true } };
    expect(buildYearStory(input({ health: h })).stats.workoutDays).toBe(10);
  });

  it('counts runs across month and year ends', () => {
    expect(longestRun(['2026-01-30', '2026-01-31', '2026-02-01', '2026-02-03'])).toBe(3);
    expect(longestRun(['2025-12-31', '2026-01-01'])).toBe(2);
    expect(longestRun([])).toBe(0);
  });
});

describe('yearPRs', () => {
  it('beats last year or improves a new move over 3 days', () => {
    const h = emptyHealth();
    h.lifts = {
      '2025-10-01': [{ move: '벤치프레스', kg: 70, reps: 5 }],
      '2026-02-01': [{ move: '벤치프레스', kg: 72.5, reps: 5 }],
      '2026-03-01': [{ move: '스쿼트', kg: 80, reps: 5 }],
      '2026-03-08': [{ move: '스쿼트', kg: 85, reps: 5 }],
      '2026-03-15': [{ move: '스쿼트', kg: 90, reps: 5 }],
      '2026-04-01': [{ move: '데드리프트', kg: 100, reps: 5 }],
      '2026-04-08': [{ move: '데드리프트', kg: 110, reps: 5 }],
    };
    const r = yearPRs(h, '2026-01-01', '2026-12-31');
    expect(r.count).toBe(2);
    expect(r.top).toEqual({ move: '스쿼트', kg: 90, reps: 5 });
  });

  it('does not count a move that did not beat last year', () => {
    const h = emptyHealth();
    h.lifts = { '2025-10-01': [{ move: '벤치프레스', kg: 80, reps: 5 }], '2026-02-01': [{ move: '벤치프레스', kg: 70, reps: 5 }] };
    expect(yearPRs(h, '2026-01-01', '2026-12-31')).toEqual({ count: 0, top: null });
  });
});

describe('storyTitle', () => {
  const base: StoryStats = {
    activeDays: 0, studyMinutes: 0, studyDays: 0, booksDone: 0, topSubject: null,
    workoutDays: 0, longestWorkout: 0, prCount: 0, pr: null, ringDays: 0, ringStreak: 0,
    recordDays: 0, spendCount: 0, savingsRate: null, savingsMonths: 0,
  };
  const T = TITLE_RULES;
  const G = { studyMinutes: T.studyMinutes };
  const H = { workoutDays: T.workoutDays };
  const M = { savingsRate: T.savingsRate };
  const t = (o: Partial<StoryStats>) => storyTitle({ ...base, ...o });

  it('combines the strong spaces', () => {
    expect(t({ ...G, ...H, ...M }).title).toBe('다 챙기는 올라운더');
    expect(t({ ...G, ...H }).title).toBe('문무를 겸비한 사람');
    expect(t({ ...G, ...M }).title).toBe('알뜰한 공부러');
    expect(t({ ...H, ...M }).title).toBe('튼튼한 저축가');
  });

  it('picks a study title by days', () => {
    expect(t({ studyDays: T.steadyStudyDays }).title).toBe('꾸준한 공부러');
    expect(t({ studyDays: T.studyDays }).title).toBe('몰입하는 공부러');
    expect(t({ studyMinutes: T.studyMinutes - 1, studyDays: T.studyDays - 1 }).key).not.toMatch(/learner/);
  });

  it('picks a workout title by PRs, then streak', () => {
    expect(t({ ...H, prCount: T.prMoves, longestWorkout: 30 }).title).toBe('기록 깨는 운동러');
    expect(t({ ...H, prCount: 2, longestWorkout: T.streak }).title).toBe('멈추지 않는 운동러');
    expect(t({ ...H, longestWorkout: T.streak - 1 }).title).toBe('땀 흘리는 운동러');
    expect(t({ workoutDays: T.workoutDays - 1 }).key).toBe('first-page');
  });

  it('picks a money title by savings, then record days', () => {
    expect(t(M).title).toBe('조용한 저축가');
    expect(t({ recordDays: T.recordDays, savingsRate: 10 }).title).toBe('꼼꼼한 기록가');
    expect(t({ savingsRate: T.savingsRate - 1 }).key).toBe('first-page');
  });

  it('falls back kindly when no space stands out', () => {
    expect(t({ ringDays: T.ringDays }).title).toBe('링을 채우는 사람');
    expect(t({ activeDays: T.activeDays }).title).toBe('매일 쌓는 사람');
    expect(t({}).title).toBe('첫 페이지를 연 사람');
  });

  it('uses no middle dots in any title', () => {
    const all = [t({ ...G, ...H, ...M }), t({ ...G, ...H }), t({ ...G, ...M }), t({ ...H, ...M }), t({ studyDays: 200 }), t(G), t({ ...H, prCount: 5 }), t({ ...H, longestWorkout: 20 }), t(H), t(M), t({ recordDays: 300 }), t({ ringDays: 20 }), t({ activeDays: 200 }), t({})];
    expect(new Set(all.map((x) => x.key)).size).toBe(14);
    expect(JSON.stringify(all)).not.toMatch(/\u00B7/);
  });
});
