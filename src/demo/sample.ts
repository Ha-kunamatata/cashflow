// ════════════════════════════════════════════════════════
// demo/sample.ts — 둘러보기에 쓰는 예시 생활 (순수 함수)
//  같은 날, 같은 씨앗이면 늘 같은 결과. 날짜는 모두 오늘 기준이라 언제 열어도 지금 같은 기록이다.
//  서울에 사는 직장인 한 명의 5주: 월급과 고정 지출, 가계부, 체중 감량, 자격증 공부.
// ════════════════════════════════════════════════════════
import * as D from '../health/date';
import { badges } from '../health/analytics';
import type { HealthData, LiftSet } from '../health/model';
import type { GrowthData, Session, Card, ReviewLog, PlanItem } from '../growth/model';
import type { StateShape } from '../state';
import type { Entry, LedgerData, LedgerItem, Goal, Asset } from '../types';

export interface DemoLife {
  money: Partial<StateShape>;
  health: HealthData;
  growth: GrowthData;
}

/** 작고 빠른 씨앗 난수 (mulberry32) */
export function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 가계부에 쓰는 금액처럼 100원 단위로 */
const won = (n: number) => Math.round(n / 100) * 100;

export const DEMO_DAYS = 35;

export function buildDemoLife(now: Date, seed = 20261204): DemoLife {
  const today = D.fmt(now);
  const day = (off: number) => D.add(today, off);
  const rnd = seeded(seed);
  const pick = <T>(xs: readonly T[]): T => xs[Math.floor(rnd() * xs.length)];
  const between = (lo: number, hi: number) => lo + rnd() * (hi - lo);
  let n = 0;
  const id = (p: string) => `demo-${p}-${++n}`;

  // ───────── 금 (돈) ─────────
  const entries: Entry[] = [
    { id: id('e'), type: 'income', category: '월급', name: '월급', amount: 3_150_000, repeat: '매월', day: 25 },
    { id: id('e'), type: 'expense', category: '기타지출', name: '월세', amount: 650_000, repeat: '매월', day: 1 },
    { id: id('e'), type: 'expense', category: '공과금', name: '관리비, 가스', amount: 128_000, repeat: '매월', day: 20 },
    { id: id('e'), type: 'expense', category: '공과금', name: '휴대폰, 인터넷', amount: 72_000, repeat: '매월', day: 15 },
    { id: id('e'), type: 'expense', category: '보험', name: '실손보험', amount: 38_000, repeat: '매월', day: 10 },
    { id: id('e'), type: 'expense', category: '기타지출', name: '청년 적금', amount: 500_000, repeat: '매월', day: 26 },
  ];

  const ledgerData: LedgerData = {};
  const add = (dk: string, it: Omit<LedgerItem, 'id'>) => { (ledgerData[dk] ||= []).push({ id: id('l'), ...it }); };
  const lunches = ['회사 앞 김치찌개', '샐러드', '국밥', '돈가스', '쌀국수', '편의점 도시락', '비빔밥'];
  const dinners = ['친구랑 저녁', '동료들과 회식', '주말 브런치', '삼겹살', '파스타'];
  const shops = ['생활용품 정리', '겨울 니트', '운동화', '수건 세트', '주방 세제, 휴지'];
  for (let off = -DEMO_DAYS + 1; off <= 0; off++) {
    const dk = day(off);
    const dow = D.dow(dk);
    const weekend = dow === 0 || dow === 6;
    const isToday = off === 0;
    if (!weekend) {
      if (!isToday || rnd() < 0.6) add(dk, { type: 'expense', category: '외식', amount: won(between(8500, 13000)), memo: pick(lunches) });
      if (!isToday) add(dk, { type: 'expense', category: '대중교통', amount: 2900, memo: '출퇴근' });
      if (rnd() < 0.55) add(dk, { type: 'expense', category: '카페', amount: pick([4500, 4800, 5200, 6100]), memo: pick(['아메리카노', '라테', '디카페인 라테']) });
    } else if (!isToday) {
      if (rnd() < 0.7) add(dk, { type: 'expense', category: '외식', amount: won(between(24000, 58000)), memo: pick(dinners) });
      if (rnd() < 0.5) add(dk, { type: 'expense', category: '카페', amount: won(between(5500, 9800)), memo: '동네 카페' });
    }
    if (dow === 6 && !isToday) add(dk, { type: 'expense', category: '식료품', amount: won(between(42000, 78000)), memo: '주말 장보기' });
    if (!isToday && rnd() < 0.12) add(dk, { type: 'expense', category: '배달', amount: won(between(18000, 29000)), memo: pick(['치킨', '떡볶이', '마라탕']) });
    if (!isToday && rnd() < 0.08) add(dk, { type: 'expense', category: '쇼핑', amount: won(between(19000, 69000)), memo: pick(shops) });
    if (!isToday && rnd() < 0.05) add(dk, { type: 'expense', category: '택시', amount: won(between(9000, 16000)), memo: '야근 후 택시' });
  }
  // 한 달에 한 번씩 있는 것들
  add(day(-29), { type: 'expense', category: '운동, 헬스', amount: 99_000, memo: '헬스장 한 달' });
  add(day(-18), { type: 'expense', category: '도서', amount: 32_400, memo: '정보처리기사 실기 책' });
  add(day(-12), { type: 'expense', category: '구독', amount: 13_900, memo: '음악 스트리밍' });
  add(day(-9), { type: 'expense', category: '경조사', amount: 100_000, memo: '대학 동기 결혼식' });
  add(day(-4), { type: 'income', category: '부수입', amount: 120_000, memo: '중고 거래' });

  // 지난날 가계부는 이미 잔고에 반영된 것으로 둔다 (처음 열 때 잔고가 두 번 빠지지 않게)
  const appliedCheckData: Record<string, number> = {};
  for (const [dk, items] of Object.entries(ledgerData)) {
    if (dk > today) continue;
    const net = items.reduce((s, it) => s + (it.type === 'expense' ? it.amount : -it.amount), 0);
    if (net) appliedCheckData[dk] = net;
  }

  const ym = now.getFullYear() * 100 + now.getMonth() + 1;
  const monthKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
  const ahead = (months: number) => {
    const d = new Date(now.getFullYear(), now.getMonth() + months, 1);
    return `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}`;
  };
  const goals: Goal[] = [
    { id: id('g'), name: '제주 여행', targetAmount: 1_200_000, savedAmount: 740_000, targetDate: ahead(4), emoji: '✈️', createdAt: now.getTime() - 60 * 864e5 },
    { id: id('g'), name: '비상금 300만 원', targetAmount: 3_000_000, savedAmount: 1_850_000, targetDate: ahead(9), emoji: '🛟', createdAt: now.getTime() - 120 * 864e5 },
  ];
  const assets: Asset[] = [
    { id: id('a'), type: 'savings', purpose: '저축', name: '청년 적금', amount: 4_500_000, rate: 4.5 },
    { id: id('a'), type: 'bank', purpose: '비상금', name: '파킹 통장', amount: 1_850_000, rate: 2.8 },
    { id: id('a'), type: 'investment', purpose: '투자금', name: '미국 지수 ETF', amount: 2_340_000 },
  ];

  const money: Partial<StateShape> = {
    balance: 2_486_300,
    dangerLine: 300_000,
    entries,
    cards: null,
    cardData: {},
    checkData: {},
    ledgerData,
    appliedCheckData,
    goals,
    assets,
    loans: [],
    budgets: { [monthKey]: { '외식': 380_000, '카페': 90_000, '식료품': 250_000, '쇼핑': 150_000, '배달': 80_000 } },
    badges: [],
    streak: { count: 12, lastDate: today },
    wishlist: [],
    watchlist: [],
    ledgerTemplates: [],
    netWorthHistory: [],
    lastSeenMonth: ym,
    budgetCarryover: {},
    dismissedRecurringMemos: [],
    catRules: {},
    subsIgnored: [],
    forecastEstimate: true,
  };

  // ───────── 體 (몸) ─────────
  const exercises = [
    { id: 'demo-ex-squat', name: '스쿼트', target: 50, unit: '회', days: [1, 3, 5], createdOn: day(-DEMO_DAYS), archivedOn: null },
    { id: 'demo-ex-plank', name: '플랭크', target: 2, unit: '분', days: [1, 2, 3, 4, 5], createdOn: day(-DEMO_DAYS), archivedOn: null },
    { id: 'demo-ex-walk', name: '걷기', target: 30, unit: '분', days: [0, 1, 2, 3, 4, 5, 6], createdOn: day(-DEMO_DAYS), archivedOn: null },
  ];
  const weights: Record<string, number> = {};
  const logs: HealthData['logs'] = {};
  const water: Record<string, number> = {};
  const sleep: Record<string, number> = {};
  const journal: HealthData['journal'] = {};
  const lifts: Record<string, LiftSet[]> = {};
  const startW = 74.6;
  // 체중은 따로 씨앗을 둬 요일과 상관없이 같은 날짜 간격으로 찍히게 한다
  const rw = seeded(seed + 11);
  const notes = ['야근해서 피곤했어요', '아침 운동하니 개운해요', '잠을 잘 잤어요', '점심을 너무 많이 먹었어요', '컨디션 좋아요'];
  for (let off = -DEMO_DAYS + 1; off <= 0; off++) {
    const dk = day(off);
    const dow = D.dow(dk);
    const isToday = off === 0;
    const k = off + DEMO_DAYS - 1;
    // 주 0.4kg쯤 빠지는 흐름 + 하루하루 물 무게
    const wr = rw(), noise = rw() * 0.7 - 0.35;
    if (isToday || wr < 0.82) weights[dk] = Math.round((startW - k * 0.058 + noise) * 10) / 10;
    if (!isToday) {
      water[dk] = Math.round(between(4, 9.4));
      sleep[dk] = Math.round(between(5.5, 8.2) * 2) / 2;
      const l: Record<string, { done: boolean; value?: number }> = {};
      for (const ex of exercises) if (ex.days.includes(dow) && rnd() < 0.78) l[ex.id] = { done: true };
      if (Object.keys(l).length) logs[dk] = l;
      if (rnd() < 0.3) journal[dk] = { mood: 2 + Math.floor(rnd() * 4), note: pick(notes) };
      if ((dow === 2 || dow === 4) && rnd() < 0.9) {
        const step = Math.floor(k / 7) * 2.5;
        const sets: LiftSet[] = [];
        for (let s = 0; s < 3; s++) sets.push({ id: id('s'), move: '벤치프레스', kg: 40 + step, reps: 8 + (s === 0 ? 2 : 0) });
        for (let s = 0; s < 3; s++) sets.push({ id: id('s'), move: '바벨 로우', kg: 35 + step, reps: 10 });
        lifts[dk] = sets;
      } else if (dow === 6 && rnd() < 0.85) {
        const step = Math.floor(k / 7) * 5;
        const sets: LiftSet[] = [];
        for (let s = 0; s < 4; s++) sets.push({ id: id('s'), move: '바벨 스쿼트', kg: 55 + step, reps: 8 });
        for (let s = 0; s < 3; s++) sets.push({ id: id('s'), move: '루마니안 데드리프트', kg: 45 + step, reps: 10 });
        lifts[dk] = sets;
      }
    }
  }
  water[today] = 3;
  const health: HealthData = {
    version: 2,
    updatedAt: now.getTime(),
    profile: {
      height: 172, startWeight: startW, startDate: day(-DEMO_DAYS + 1), goalWeight: 69, goalDate: null,
      waterGoal: 8, sleepGoal: 7, milestoneStep: 2,
    },
    exercises,
    weights,
    logs,
    body: { [day(-28)]: { fat: 24.1, muscle: 31.2, waist: 86 }, [day(-6)]: { fat: 22.8, muscle: 31.6, waist: 84 } },
    water,
    sleep,
    journal,
    lifts,
    routines: [
      { id: 'demo-rt-upper', name: '상체 A', items: [{ move: '벤치프레스', sets: 3, reps: 8 }, { move: '바벨 로우', sets: 3, reps: 10 }] },
      { id: 'demo-rt-lower', name: '하체 B', items: [{ move: '바벨 스쿼트', sets: 4, reps: 8 }, { move: '루마니안 데드리프트', sets: 3, reps: 10 }] },
    ],
    moveGroups: {},
    liftRest: {},
    prefs: { onboardingDismissed: true, seenBadges: [] },
  };
  // 이미 받은 배지는 본 것으로 (둘러보다 처음 기록할 때 배지 알림이 몰려 나오지 않게)
  health.prefs.seenBadges = badges(health, today).filter((b) => b.earned).map((b) => b.id);

  // ───────── 智 (공부) ─────────
  const subjects = [
    { id: 'demo-sj-cert', name: '정보처리기사', color: 0, archivedOn: null },
    { id: 'demo-sj-eng', name: '영어 회화', color: 2, archivedOn: null },
    { id: 'demo-sj-read', name: '독서', color: 4, archivedOn: null },
  ];
  const sessions: Record<string, Session[]> = {};
  for (let off = -DEMO_DAYS + 1; off < 0; off++) {
    const dk = day(off);
    const dow = D.dow(dk);
    const weekend = dow === 0 || dow === 6;
    if (rnd() < 0.12) continue; // 쉬는 날도 있다
    const list: Session[] = [];
    list.push({ id: id('ss'), subjectId: 'demo-sj-cert', minutes: Math.round(between(weekend ? 60 : 35, weekend ? 150 : 80) / 5) * 5, at: weekend ? '10:30' : '21:10' });
    if (rnd() < 0.6) list.push({ id: id('ss'), subjectId: 'demo-sj-eng', minutes: pick([15, 20, 25, 30]), at: '07:40' });
    if (rnd() < 0.35) list.push({ id: id('ss'), subjectId: 'demo-sj-read', minutes: pick([20, 30, 40]), at: '23:00' });
    sessions[dk] = list;
  }
  sessions[today] = [{ id: id('ss'), subjectId: 'demo-sj-eng', minutes: 20, at: '07:40' }];

  const fronts: [string, string, string][] = [
    ['demo-sj-cert', '제2정규형(2NF)의 조건', '1NF를 만족하고 부분 함수 종속을 없앤 상태'],
    ['demo-sj-cert', 'OSI 7계층 중 4계층', '전송 계층 (TCP, UDP)'],
    ['demo-sj-cert', '결합도가 가장 약한 것', '자료 결합도'],
    ['demo-sj-cert', '응집도가 가장 강한 것', '기능적 응집도'],
    ['demo-sj-cert', 'SQL에서 GROUP BY 뒤 조건절', 'HAVING'],
    ['demo-sj-cert', '블랙박스 테스트 예', '동등 분할, 경계값 분석, 원인 결과 그래프'],
    ['demo-sj-cert', '트랜잭션의 성질 4가지', '원자성, 일관성, 독립성, 영속성 (ACID)'],
    ['demo-sj-cert', '디자인 패턴: 객체 생성을 서브클래스에 맡김', '팩토리 메서드'],
    ['demo-sj-cert', 'RAID 1', '미러링, 같은 데이터를 두 디스크에'],
    ['demo-sj-cert', '스키마 3단계', '외부, 개념, 내부 스키마'],
    ['demo-sj-eng', 'I\'m running late.', '좀 늦을 것 같아요.'],
    ['demo-sj-eng', 'Let\'s touch base next week.', '다음 주에 한번 얘기 나눠요.'],
    ['demo-sj-eng', 'procrastinate', '미루다'],
    ['demo-sj-eng', 'That makes sense.', '그럴 수 있겠네요. 이해돼요.'],
    ['demo-sj-eng', 'I\'ll get back to you.', '확인하고 다시 연락드릴게요.'],
    ['demo-sj-eng', 'take it easy', '무리하지 마, 쉬엄쉬엄 해'],
    ['demo-sj-eng', 'be on the same page', '같은 생각이다, 이해가 맞다'],
    ['demo-sj-eng', 'come up with', '(생각을) 떠올리다'],
  ];
  const cards: Card[] = [];
  const reviewLog: ReviewLog[] = [];
  fronts.forEach(([sj, front, back], i) => {
    const created = day(-30 + i);
    const history: { d: string; g: 'a' | 'h' | 'g' }[] = [];
    let interval = 0, reps = 0, lapses = 0, cursor = created;
    // 처음 본 날부터 오늘 전까지 몇 번 넘겨 본 기록
    while (cursor < today) {
      const g: 'a' | 'h' | 'g' = rnd() < 0.18 ? 'a' : rnd() < 0.25 ? 'h' : 'g';
      history.push({ d: cursor, g });
      reviewLog.push({ d: cursor, g, ...(history.length === 1 ? { n: 1 as const } : {}) });
      if (g === 'a') { interval = 1; reps = 0; lapses++; } else { interval = reps === 0 ? 1 : reps === 1 ? 3 : Math.round(Math.max(interval + 1, interval * 2.4)); reps++; }
      cursor = D.add(cursor, interval);
    }
    cards.push({
      id: `demo-card-${i}`, subjectId: sj, front, back, createdOn: created,
      due: i % 4 === 0 ? today : cursor, interval, ease: 2.5, reps, lapses,
      ...(history.length ? { history: history.slice(-30) } : {}),
    });
  });
  reviewLog.sort((a, b) => (a.d < b.d ? -1 : a.d > b.d ? 1 : 0));

  const plans: Record<string, PlanItem[]> = {
    [today]: [
      { id: id('p'), text: '영단어 30개', done: true, subjectId: 'demo-sj-eng', rid: 'demo-rt-words' },
      { id: id('p'), text: '실기 기출 1회분 풀기', done: false, subjectId: 'demo-sj-cert' },
      { id: id('p'), text: 'SQL 오답 정리', done: false, subjectId: 'demo-sj-cert' },
    ],
  };
  const growth: GrowthData = {
    version: 1,
    updatedAt: now.getTime(),
    profile: { dailyMin: 90, yearBooks: 12 },
    subjects,
    sessions,
    plans,
    goals: [
      {
        id: 'demo-goal-exam', kind: 'exam', name: '정보처리기사 실기', subjectId: 'demo-sj-cert', date: day(38), targetHours: null,
        createdOn: day(-40), status: 'active', closedOn: null, weeklyHours: 8, passScore: 60,
        scores: [
          { id: 'demo-sc-1', date: day(-21), score: 48, note: '첫 모의고사' },
          { id: 'demo-sc-2', date: day(-7), score: 63 },
        ],
        steps: [
          { id: 'demo-st-1', text: '필기 합격', done: true },
          { id: 'demo-st-2', text: '기출 5개년 1회독', done: true },
          { id: 'demo-st-3', text: '약점 단원 정리', done: false },
          { id: 'demo-st-4', text: '실전 모의고사 3회', done: false },
        ],
      },
      {
        id: 'demo-goal-eng', kind: 'hours', name: '영어 회화 50시간', subjectId: 'demo-sj-eng', date: day(120), targetHours: 50,
        createdOn: day(-DEMO_DAYS), status: 'active', closedOn: null, steps: [],
      },
    ],
    books: [
      { id: 'demo-bk-1', title: '아주 작은 습관의 힘', author: '제임스 클리어', totalPages: 360, page: 214, status: 'reading', addedOn: day(-26), startedOn: day(-24), finishedOn: null, rating: null, pageLog: { [day(-20)]: 60, [day(-12)]: 142, [day(-3)]: 214 } },
      { id: 'demo-bk-2', title: '돈의 심리학', author: '모건 하우절', totalPages: 300, page: 300, status: 'done', addedOn: day(-70), startedOn: day(-60), finishedOn: day(-31), rating: 5, pageLog: {} },
    ],
    cards,
    reviewLog,
    routines: [
      { id: 'demo-rt-words', text: '영단어 30개', subjectId: 'demo-sj-eng', days: [1, 2, 3, 4, 5], createdOn: day(-DEMO_DAYS) },
      { id: 'demo-rt-past', text: '기출 1회분', subjectId: 'demo-sj-cert', days: [0, 6], createdOn: day(-DEMO_DAYS) },
    ],
    reviews: {},
    prefs: { onboardingDismissed: true },
  };

  return { money, health, growth };
}
