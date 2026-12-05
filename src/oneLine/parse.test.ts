import { describe, it, expect } from 'vitest';
import { parseLine, parseKoNumber, parseDateWord, normalize, splitSegments, fuzzyPick, describe as describeItem, spaceOf, type Item, type ParseContext } from './parse';
import { classify } from '../bankImport';

const TODAY = '2026-12-04'; // 금요일
const ctx: ParseContext = {
  today: TODAY,
  subjects: [
    { id: 'sEn', name: '영어' },
    { id: 'sMath', name: '수학' },
    { id: 'sCert', name: '정보처리기사' },
  ],
  exercises: [
    { id: 'ex1', name: '플랭크', unit: '분' },
    { id: 'ex2', name: '러닝', unit: 'km' },
    { id: 'ex3', name: '푸시업', unit: '회' },
    { id: 'ex4', name: '걷기', unit: '걸음' },
  ],
  moves: ['벤치프레스', '스쿼트', '데드리프트', '랫풀다운'],
  classify: (desc, type) => classify(desc, type, { rules: {}, history: new Map() }),
  cards: [{ id: 'c1', name: '신한 Deep Dream' }, { id: 'c2', name: '현대카드 ZERO' }],
};
const P = (s: string, c: ParseContext = ctx) => parseLine(s, c);
const one = (s: string, c: ParseContext = ctx): Item => {
  const r = P(s, c);
  expect(r).toHaveLength(1);
  return r[0];
};

describe('숫자 읽기', () => {
  const cases: [string, number | null][] = [
    ['4500', 4500], ['4,500', 4500], ['4천5백', 4500], ['4천', 4000], ['1.2만', 12000], ['만', 10000],
    ['3만5천', 35000], ['오천', 5000], ['삼만오천', 35000], ['천오백', 1500], ['십만', 100000], ['백만', 1000000],
    ['1억2000만', 120000000], ['2.5만', 25000], ['abc', null], ['', null], ['3만만', 30000 + 10000],
  ];
  for (const [s, v] of cases) it(`${s || '(빈칸)'} → ${v}`, () => expect(parseKoNumber(s)).toBe(v));
});

describe('돈 금액 모양', () => {
  const cases: [string, number][] = [
    ['김밥 4500', 4500], ['김밥 4,500원', 4500], ['김밥 4500원', 4500], ['김밥 4천5백원', 4500],
    ['택시 1.2만', 12000], ['택시 1.2만원', 12000], ['선물 만원', 10000], ['회비 3만5천', 35000],
    ['회비 3만5천원', 35000], ['회비 3만 5천원', 35000], ['김밥 4500 원', 4500], ['커피 5천 원', 5000],
    ['커피 오천원', 5000], ['떡볶이 만 원', 10000], ['노트북 120만원', 1200000], ['김밥4500', 4500],
  ];
  for (const [s, v] of cases) {
    it(s, () => {
      const it = one(s);
      expect(it.kind).toBe('money');
      if (it.kind === 'money') expect(it.amount).toBe(v);
    });
  }
});

describe('예시 한 줄', () => {
  const line = '점심 김밥 4500, 커피 3800, 체중 68.2, 영어 40분, 물 2잔, 스쿼트 80kg 5회 3세트, 어제 잠 7시간';
  const items = P(line);
  it('일곱 개로 나눈다', () => expect(items.map((i) => i.kind)).toEqual(['money', 'money', 'weight', 'study', 'water', 'lift', 'sleep']));
  it('세 공간이 다 나온다', () => expect(new Set(items.map(spaceOf))).toEqual(new Set(['money', 'health', 'growth'])));
  it('김밥은 외식, 커피는 카페', () => {
    expect(items[0]).toMatchObject({ amount: 4500, category: '외식', memo: '점심 김밥', type: 'expense', date: TODAY });
    expect(items[1]).toMatchObject({ amount: 3800, category: '카페', memo: '커피' });
  });
  it('체중, 공부, 물', () => {
    expect(items[2]).toMatchObject({ kg: 68.2 });
    expect(items[3]).toMatchObject({ minutes: 40, subjectId: 'sEn' });
    expect(items[4]).toMatchObject({ cups: 2 });
  });
  it('근력 세트', () => expect(items[5]).toMatchObject({ move: '스쿼트', kg: 80, reps: 5, sets: 3 }));
  it('어제 잠은 어젯밤 잠: 오늘 날짜의 수면', () => expect(items[6]).toMatchObject({ kind: 'sleep', hours: 7, date: TODAY }));
  it('확인 필요가 없다', () => expect(items.filter((i) => i.kind === 'unknown' || i.check)).toEqual([]));
});

describe('쉼표 없이 받아쓰기', () => {
  it('값이 끝나면 다음 기록', () => {
    const r = P('점심 김밥 4500 커피 3800 체중 68.2 영어 40분 물 2잔');
    expect(r.map((i) => i.kind)).toEqual(['money', 'money', 'weight', 'study', 'water']);
  });
  it('체중 뒤의 잠은 새 기록', () => {
    const r = P('체중 68.2 잠 7시간');
    expect(r.map((i) => i.kind)).toEqual(['weight', 'sleep']);
  });
  it('값 뒤의 동사는 같은 기록', () => {
    const r = P('7시간 잤어 영어 30분 공부했어');
    expect(r.map((i) => i.kind)).toEqual(['sleep', 'study']);
    expect(r[1]).toMatchObject({ subjectId: 'sEn', note: '' });
  });
  it('세트 기록 뒤 다른 운동', () => {
    const r = P('스쿼트 80kg 5회 3세트 벤치 60kg 8회 3세트');
    expect(r).toHaveLength(2);
    expect(r[1]).toMatchObject({ kind: 'lift', move: '벤치프레스', kg: 60, reps: 8, sets: 3 });
  });
});

describe('단위', () => {
  it('kg 표기', () => {
    expect(one('68.2kg')).toMatchObject({ kind: 'weight', kg: 68.2 });
    expect(one('몸무게 68.25키로')).toMatchObject({ kind: 'weight', kg: 68.3 });
    expect(one('체중은 70')).toMatchObject({ kind: 'weight', kg: 70 });
    expect(one('체중 68.2 kg')).toMatchObject({ kind: 'weight', kg: 68.2 });
  });
  it('시간 반, 시간 분', () => {
    expect(one('수학 1시간 반')).toMatchObject({ kind: 'study', minutes: 90, subjectId: 'sMath' });
    expect(one('수학 1시간30분')).toMatchObject({ minutes: 90 });
    expect(one('수학 1시간 30분')).toMatchObject({ minutes: 90 });
    expect(one('수학 1.5시간')).toMatchObject({ minutes: 90 });
    expect(one('잠 6시간 반')).toMatchObject({ kind: 'sleep', hours: 6.5 });
    expect(one('수면 7시간 20분')).toMatchObject({ kind: 'sleep', hours: 7.5, check: '30분 단위로 맞췄어요' });
  });
  it('잔, ml, L', () => {
    expect(one('물 3잔')).toMatchObject({ kind: 'water', cups: 3 });
    expect(one('물 500ml')).toMatchObject({ kind: 'water', cups: 2 });
    expect(one('물 1.5L')).toMatchObject({ kind: 'water', cups: 6 });
    expect(one('물 두 잔')).toMatchObject({ kind: 'water', cups: 2 });
    expect(one('물 한잔')).toMatchObject({ kind: 'water', cups: 1 });
    expect(one('물을 2잔')).toMatchObject({ kind: 'water', cups: 2 });
  });
  it('회, 세트', () => {
    expect(one('데드 100kg 5회')).toMatchObject({ kind: 'lift', move: '데드리프트', kg: 100, reps: 5, sets: 1 });
    expect(one('벤치프레스 60kg x 8 3세트')).toMatchObject({ kind: 'lift', kg: 60, reps: 8, sets: 3 });
    expect(one('스쿼트 80x5')).toMatchObject({ kind: 'lift', kg: 80, reps: 5 });
    expect(one('풀업 10회 3세트')).toMatchObject({ kind: 'lift', move: '풀업', kg: 0, reps: 10, sets: 3 });
    expect(one('스쿼트 세 세트 80kg 5회')).toMatchObject({ kind: 'lift', sets: 3, reps: 5, kg: 80 });
  });
  it('체크 운동은 단위가 맞을 때만', () => {
    expect(one('플랭크 3분')).toMatchObject({ kind: 'exercise', exId: 'ex1', value: 3, unit: '분' });
    expect(one('러닝 5km')).toMatchObject({ kind: 'exercise', exId: 'ex2', value: 5 });
    expect(one('푸시업 20회 3세트')).toMatchObject({ kind: 'exercise', exId: 'ex3', value: 60 });
    expect(one('걷기 8000걸음')).toMatchObject({ kind: 'exercise', exId: 'ex4', value: 8000 });
    expect(one('러닝 30분').kind).toBe('unknown');
  });
});

describe('날짜', () => {
  it('날짜 낱말', () => {
    expect(parseDateWord('오늘', TODAY)!.date).toBe(TODAY);
    expect(parseDateWord('어제', TODAY)!.date).toBe('2026-12-03');
    expect(parseDateWord('그저께', TODAY)!.date).toBe('2026-12-02');
    expect(parseDateWord('그제', TODAY)!.date).toBe('2026-12-02');
    expect(parseDateWord('12/3', TODAY)!.date).toBe('2026-12-03');
    expect(parseDateWord('12월3일', TODAY)!.date).toBe('2026-12-03');
    expect(parseDateWord('월요일', TODAY)!.date).toBe('2026-11-30');
    expect(parseDateWord('금요일', TODAY)!.date).toBe(TODAY);
    expect(parseDateWord('지난주금요일', TODAY)!.date).toBe('2026-11-27');
    expect(parseDateWord('어제는', TODAY)!.date).toBe('2026-12-03');
    expect(parseDateWord('2/30', TODAY)).toBeNull();
    expect(parseDateWord('김밥', TODAY)).toBeNull();
  });
  it('앞으로 올 날짜는 작년으로 보고 알린다', () => {
    const d = parseDateWord('12/25', TODAY)!;
    expect(d.date).toBe('2025-12-25');
    expect(d.note).toBe('작년 날짜로 봤어요');
  });
  it('줄 맨 앞의 날짜는 줄 전체에', () => {
    const r = P('어제 점심 김밥 4500, 커피 3800');
    expect(r.map((i) => i.date)).toEqual(['2026-12-03', '2026-12-03']);
  });
  it('중간의 날짜는 그 기록에만', () => {
    const r = P('커피 3800, 어제 택시 12000, 김밥 4500');
    expect(r.map((i) => i.date)).toEqual([TODAY, '2026-12-03', TODAY]);
  });
  it('끝에 붙은 날짜도 그 기록에', () => {
    expect(one('김밥 4500 어제').date).toBe('2026-12-03');
  });
  it('12월 3일 띄어 써도', () => expect(one('12월 3일 커피 3800').date).toBe('2026-12-03'));
  it('요일', () => expect(one('월요일 영어 30분').date).toBe('2026-11-30'));
  it('그저께 잠은 어제 날짜의 수면', () => expect(one('그저께 잠 6시간')).toMatchObject({ kind: 'sleep', date: '2026-12-03' }));
  it('날짜 적은 잠은 그날', () => expect(one('12/3 잠 6시간').date).toBe('2026-12-03'));
});

describe('수입과 지출', () => {
  it('월급', () => expect(one('월급 320만원')).toMatchObject({ type: 'income', amount: 3200000, category: '월급' }));
  it('용돈 받음', () => expect(one('용돈 5만원 받음')).toMatchObject({ type: 'income', category: '용돈', memo: '용돈' }));
  it('용돈 줬음은 지출', () => expect(one('조카 용돈 5만원 줬음')).toMatchObject({ type: 'expense' }));
  it('용돈만 있으면 받은 돈으로 보고 알린다', () => expect(one('용돈 3만원')).toMatchObject({ type: 'income', check: '받은 돈으로 봤어요' }));
  it('환불', () => expect(one('환불 12000')).toMatchObject({ type: 'income', category: '환급' }));
  it('캐시백', () => expect(one('캐시백 3,000원')).toMatchObject({ type: 'income' }));
  it('알바비', () => expect(one('알바비 15만')).toMatchObject({ type: 'income', category: '부수입' }));
  it('모르는 가게는 기타로 두고 알린다', () => expect(one('뭔가 5000')).toMatchObject({ type: 'expense', category: '기타', check: '분류를 골라 주세요' }));
  it('사용자 규칙이 먼저', () => {
    const c: ParseContext = { ...ctx, classify: (d, t) => classify(d, t, { rules: { 'expense:커피': '간식' }, history: new Map() }) };
    expect(one('커피 3800', c)).toMatchObject({ category: '간식' });
  });
  it('개수가 붙은 금액은 하나의 지출', () => expect(one('커피 2잔 9000원')).toMatchObject({ kind: 'money', amount: 9000, memo: '커피' }));
  it('금액이 이어지면 둘째는 알린다', () => expect(P('김밥 4500 3800')[1]).toMatchObject({ kind: 'money', amount: 3800, check: '어디에 쓴 돈인지 적어 주세요' }));
  it('금액만 있으면 알린다', () => expect(one('4500원')).toMatchObject({ kind: 'money', check: '어디에 쓴 돈인지 적어 주세요' }));
});

describe('공부 과목 맞추기', () => {
  it('과목 이름 그대로', () => expect(one('정보처리기사 2시간')).toMatchObject({ subjectId: 'sCert' }));
  it('줄임 (첫 글자부터 순서대로)', () => expect(one('정처기 2시간')).toMatchObject({ kind: 'study', subjectId: 'sCert', minutes: 120 }));
  it('순서가 다른 줄임은 맞추지 않는다', () => expect(one('처정기 2시간').kind).toBe('unknown'));
  it('일부', () => expect(one('정보처리 1시간')).toMatchObject({ subjectId: 'sCert' }));
  it('조사', () => expect(one('영어를 40분')).toMatchObject({ subjectId: 'sEn' }));
  it('한 글자 오타', () => expect(one('정보처리기서 30분')).toMatchObject({ subjectId: 'sCert' }));
  it('과목에 없는 공부는 과목 없이', () => expect(one('토익 공부 1시간')).toMatchObject({ kind: 'study', subjectId: null, note: '토익', check: '과목 없이 적어요' }));
  it('남는 말은 메모', () => expect(one('영어 단어 30분')).toMatchObject({ subjectId: 'sEn', note: '단어' }));
  it('fuzzyPick은 하나로 정해질 때만', () => {
    const list = [{ name: '영어회화' }, { name: '영어문법' }];
    expect(fuzzyPick(['영어'], list).hit).toBeNull();
    expect(fuzzyPick(['영어'], list).ambiguous).toHaveLength(2);
    expect(fuzzyPick(['영어회화'], list).hit?.name).toBe('영어회화');
  });
  it('여러 과목에 걸리면 골라 달라고', () => {
    const c = { ...ctx, subjects: [{ id: 'a', name: '영어회화' }, { id: 'b', name: '영어문법' }] };
    expect(one('영어 30분', c)).toMatchObject({ kind: 'study', subjectId: null });
    expect((one('영어 30분', c) as { check?: string }).check).toMatch(/과목을 골라/);
  });
});

describe('모르는 것은 확인 필요', () => {
  const cases: [string, RegExp][] = [
    ['40분', /무엇을 한 시간/],
    ['안녕하세요', /숫자가 없어요/],
    ['영화 봤음', /숫자가 없어요/],
    ['낮잠 1시간', /공부인지 운동인지/],
    ['커피 2잔', /무엇을 마셨는지/],
    ['스쿼트 80kg', /몇 회/],
    ['아령 10kg', /어떤 운동인지/],
    ['체중 682', /20~400kg/],
    ['물 2', /몇 잔/],
    ['영어 40', /단위/],
    ['12', /무엇의 숫자/],
    ['내일 커피 3800', /오지 않은 날/],
  ];
  for (const [s, re] of cases) {
    it(s, () => {
      const r = P(s);
      const u = r.find((i) => i.kind === 'unknown');
      expect(u, JSON.stringify(r)).toBeTruthy();
      if (u && u.kind === 'unknown') expect(u.reason).toMatch(re);
    });
  }
  it('모르는 말을 버리지 않는다', () => {
    const r = P('커피 3800, 블라블라, 체중 68');
    expect(r.map((i) => i.kind)).toEqual(['money', 'unknown', 'weight']);
    expect(r[1].src).toBe('블라블라');
  });
  it('물 금액은 돈 (물을 산 것)', () => expect(one('물 1500원')).toMatchObject({ kind: 'money' }));
  it('미래 날짜 기록은 저장하지 않는다', () => {
    const c = { ...ctx, today: '2026-12-04' };
    expect(parseLine('2027/1/2 커피 3800', c)[0].kind).not.toBe('money');
  });
});

describe('나누기와 다듬기', () => {
  it('4,500의 쉼표는 나누지 않는다', () => expect(splitSegments('김밥 4,500원, 커피 3,800')).toEqual(['김밥 4,500원', '커피 3,800']));
  it('줄바꿈, 세미콜론, 가운데 점', () => expect(splitSegments('a 1\nb 2; c 3·d 4')).toHaveLength(4));
  it('그리고', () => expect(splitSegments('커피 3800 그리고 물 2잔')).toEqual(['커피 3800', '물 2잔']));
  it('숫자 단위 붙이기', () => {
    expect(normalize('김밥4500 물 2 잔')).toBe('김밥 4500 물 2잔');
    expect(normalize('3만 5천원')).toBe('3만5천원');
    expect(normalize('1시간 반')).toBe('1시간반');
  });
  it('같은 글이 두 번 나와도 키가 다르다', () => {
    const r = P('커피 3800, 커피 3800');
    expect(r[0].key).not.toBe(r[1].key);
  });
  it('빈 줄', () => expect(P('   ')).toEqual([]));
});

describe('결제 알림 붙여넣기', () => {
  it('알림은 가계부 항목으로, 카드도 잇는다', () => {
    const it = one('[Web발신] 신한카드(1234)승인 홍*동 12,000원 일시불 12/04 12:31 스타벅스 누적1,234,567원');
    expect(it).toMatchObject({ kind: 'money', type: 'expense', amount: 12000, memo: '스타벅스', category: '카페', date: TODAY, cardId: 'c1', fromMessage: true });
  });
  it('알림 여러 개', () => {
    const r = P('[Web발신] 신한카드(1234)승인 홍*동 12,000원 일시불 12/04 12:31 스타벅스\n[Web발신] 현대카드 ZERO 승인 홍*동 45,000원 일시불 12/01 20:10 이마트');
    expect(r.map((i) => i.kind === 'money' && i.amount)).toEqual([12000, 45000]);
    expect(r[1]).toMatchObject({ category: '식료품', cardId: 'c2', date: '2026-12-01' });
  });
  it('취소는 환급', () => expect(one('[Web발신] 신한카드(1234)승인취소 홍*동 12,000원 12/04 스타벅스')).toMatchObject({ type: 'income', category: '환급', memo: '스타벅스 취소' }));
  it('이미 같은 금액이 있으면 알린다', () => {
    const c = { ...ctx, hasLedger: (d: string, t: string, a: number) => d === TODAY && a === 12000 };
    expect(one('[Web발신] 신한카드(1234)승인 홍*동 12,000원 12/04 스타벅스', c).check).toBe('이미 같은 금액이 있어요');
  });
  it('알림과 한 줄이 섞여도', () => {
    const r = P('[Web발신] 신한카드(1234)승인 홍*동 12,000원 12/04 스타벅스\n\n체중 68.2');
    expect(r.map((i) => i.kind)).toEqual(['money', 'weight']);
  });
});

describe('칩 글씨', () => {
  it('항목마다', () => {
    const r = P('김밥 4500, 월급 300만원, 영어 40분, 체중 68.2, 물 2잔, 잠 7시간, 스쿼트 80kg 5회 3세트, 플랭크 3분, 블라');
    const t = r.map((i) => describeItem(i).title);
    expect(t).toEqual(['김밥 4,500원', '월급 +3,000,000원', '영어 40분', '체중 68.2kg', '물 2잔', '잠 7시간', '스쿼트 80kg 5회 3세트', '플랭크 3분', '블라']);
    expect(t.join(' ')).not.toContain('·');
  });
});

describe('운동 이름과 결제 수단', () => {
  it('목록에 없는 운동은 공부로 적지 않고 넣으라고 알려 준다', () => {
    const r = one('헬스 1시간');
    expect(r.kind).toBe('unknown');
    expect((r as { reason: string }).reason).toBe('건강의 운동 목록에 헬스를 먼저 넣어 주세요');
    expect((one('수영 50분') as { reason: string }).reason).toBe('건강의 운동 목록에 수영을 먼저 넣어 주세요');
  });
  it('금액 뒤의 결제 수단은 따로 떼지 않고 메모에서 뺀다', () => {
    const r = P('커피 4500 카드');
    expect(r).toHaveLength(1);
    expect(r[0]).toMatchObject({ kind: 'money', amount: 4500, memo: '커피' });
    expect(one('택시 15000 현금')).toMatchObject({ kind: 'money', memo: '택시' });
  });
  it('내 카드 이름이면 그 카드로 잇는다', () => {
    const c = { ...ctx, cards: [{ id: 'c1', name: '신한카드' }, { id: 'c2', name: '현대카드' }] };
    expect(one('신한카드 점심 12000', c)).toMatchObject({ kind: 'money', memo: '점심', cardId: 'c1' });
    expect(one('점심 12000 현대카드', c)).toMatchObject({ cardId: 'c2' });
  });
});

