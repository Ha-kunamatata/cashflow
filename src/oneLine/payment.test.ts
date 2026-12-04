import { describe, it, expect } from 'vitest';
import { parsePayment, looksLikePayment, splitMessages, findIssuer, sharedTextFrom } from './payment';

// 모든 예시는 지어낸 것이다 (실제 이름, 카드 번호 아님)
const REF = new Date(2026, 11, 4, 18, 0); // 2026-12-04

describe('카드사별 승인 문자', () => {
  const cases: { name: string; text: string; issuer: string; amount: number; merchant: string; date: string; time: string }[] = [
    {
      name: '신한카드',
      text: '[Web발신] 신한카드(1234)승인 홍*동 12,000원 일시불 12/04 12:31 스타벅스 누적1,234,567원',
      issuer: '신한', amount: 12000, merchant: '스타벅스', date: '2026-12-04', time: '12:31',
    },
    {
      name: '신한카드 여러 줄',
      text: '[Web발신]\n신한카드(1234)승인\n홍*동\n8,500원(일시불)\n12/03 08:12\n김밥천국\n누적512,300원',
      issuer: '신한', amount: 8500, merchant: '김밥천국', date: '2026-12-03', time: '08:12',
    },
    {
      name: 'KB국민카드',
      text: '[Web발신]\nKB국민카드1*2*승인\n홍*동님\n23,400원 일시불\n12/02 19:45\n교촌치킨\n누적1,020,000원',
      issuer: 'KB국민', amount: 23400, merchant: '교촌치킨', date: '2026-12-02', time: '19:45',
    },
    {
      name: '삼성카드',
      text: '[Web발신]\n삼성1234승인 홍*동\n4,800원 일시불\n12/04 09:02 GS25 역삼점\n누적98,000원',
      issuer: '삼성', amount: 4800, merchant: 'GS25 역삼점', date: '2026-12-04', time: '09:02',
    },
    {
      name: '현대카드 상품명',
      text: '[Web발신]\n현대카드 ZERO 승인\n홍*동\n45,000원 일시불\n12/01 20:10\n이마트 성수점\n누적300,000원',
      issuer: '현대', amount: 45000, merchant: '이마트 성수점', date: '2026-12-01', time: '20:10',
    },
    {
      name: '롯데카드 금액 먼저',
      text: '[Web발신] 롯데카드 2,500원 승인 홍*동 일시불, 12/04 07:55 메가MGC커피 누적55,000원',
      issuer: '롯데', amount: 2500, merchant: '메가MGC커피', date: '2026-12-04', time: '07:55',
    },
    {
      name: '하나카드',
      text: '[Web발신]\n하나(1*2*)승인\n홍*동님\n15,900원 일시불\n12/03 13:20\n쿠팡\n누적150,000원',
      issuer: '하나', amount: 15900, merchant: '쿠팡', date: '2026-12-03', time: '13:20',
    },
    {
      name: '우리카드',
      text: '[Web발신] 우리(1234)승인 홍*동 32,000원 3개월 12/02 18:00 올리브영 강남점 누적410,000원',
      issuer: '우리', amount: 32000, merchant: '올리브영 강남점', date: '2026-12-02', time: '18:00',
    },
    {
      name: 'NH농협카드',
      text: '[Web발신]\nNH카드1*2*승인\n홍*동\n6,000원 일시불\n12/04 12:05\n한솥도시락\n총누적210,000원',
      issuer: 'NH농협', amount: 6000, merchant: '한솥도시락', date: '2026-12-04', time: '12:05',
    },
    {
      name: '농협은행 출금',
      text: '[Web발신]\n농협 출금12,000원\n12/04 12:31\n352-****-1234-56\n스타벅스\n잔액1,234,567원',
      issuer: 'NH농협', amount: 12000, merchant: '스타벅스', date: '2026-12-04', time: '12:31',
    },
    {
      name: '카카오뱅크 체크카드',
      text: '[카카오뱅크] 홍*동(1234) 12/04 12:31 체크카드 결제 7,200원 버거킹 잔액 523,000원',
      issuer: '카카오뱅크', amount: 7200, merchant: '버거킹', date: '2026-12-04', time: '12:31',
    },
    {
      name: '토스뱅크 체크카드',
      text: '토스뱅크 체크카드 결제 13,500원 | 배달의민족 | 잔액 88,000원',
      issuer: '토스뱅크', amount: 13500, merchant: '배달의민족', date: '2026-12-04', time: '',
    },
    {
      name: '토스 알림 문장형',
      text: '[토스] 다이소 홍대점에서 5,000원 결제했어요',
      issuer: '토스', amount: 5000, merchant: '다이소 홍대점', date: '2026-12-04', time: '',
    },
    {
      name: '카카오페이',
      text: '카카오페이 결제 완료\n가맹점: 카카오T 택시\n결제금액 9,800원\n2026.12.03 23:40',
      issuer: '카카오페이', amount: 9800, merchant: '카카오T 택시', date: '2026-12-03', time: '23:40',
    },
    {
      name: '월일 표기',
      text: '[Web발신] 신한체크승인 홍*동 3,300원 12월03일 15:02 이디야커피 잔액 400,000원',
      issuer: '신한', amount: 3300, merchant: '이디야커피', date: '2026-12-03', time: '15:02',
    },
  ];
  for (const c of cases) {
    it(c.name, () => {
      const t = parsePayment(c.text, REF);
      expect(t).not.toBeNull();
      expect(t!.issuer).toBe(c.issuer);
      expect(t!.amount).toBe(c.amount);
      expect(t!.merchant).toBe(c.merchant);
      expect(t!.date).toBe(c.date);
      expect(t!.time).toBe(c.time);
      expect(t!.type).toBe('expense');
      expect(t!.cancel).toBe(false);
    });
  }
});

describe('취소와 입금', () => {
  it('승인 취소는 수입(환급)으로', () => {
    const t = parsePayment('[Web발신] 신한카드(1234)승인취소 홍*동 12,000원 12/04 12:40 스타벅스', REF)!;
    expect(t.cancel).toBe(true);
    expect(t.type).toBe('income');
    expect(t.amount).toBe(12000);
    expect(t.merchant).toBe('스타벅스');
  });
  it('은행 입금', () => {
    const t = parsePayment('[Web발신] 우리은행 12/04 09:00 1002-***-123456 입금 3,000,000원 (주)잘살자컴퍼니 잔액5,200,000원', REF)!;
    expect(t.type).toBe('income');
    expect(t.amount).toBe(3000000);
    expect(t.merchant).toBe('잘살자컴퍼니');
    expect(t.issuer).toBe('우리');
  });
  it('카카오뱅크 입금', () => {
    const t = parsePayment('[카카오뱅크] 홍*동(5678) 12/02 14:10 입금 50,000원 김철수 잔액 1,050,000원', REF)!;
    expect(t.type).toBe('income');
    expect(t.amount).toBe(50000);
    expect(t.merchant).toBe('김철수');
  });
});

describe('날짜', () => {
  it('연도가 없는 미래 날짜는 작년으로', () => {
    const t = parsePayment('[Web발신] 신한카드(1234)승인 홍*동 12,000원 일시불 12/28 12:31 스타벅스', REF)!;
    expect(t.date).toBe('2025-12-28');
    expect(t.lastYear).toBe(true);
  });
  it('날짜가 없으면 오늘', () => {
    expect(parsePayment('카카오페이 결제 완료 4,500원 스타벅스', REF)!.date).toBe('2026-12-04');
  });
});

describe('알아보기', () => {
  it('결제 문자인지', () => {
    expect(looksLikePayment('[Web발신] 신한카드(1234)승인 홍*동 12,000원')).toBe(true);
    expect(looksLikePayment('점심 김밥 4500원, 커피 3800')).toBe(false);
    expect(looksLikePayment('체중 68.2')).toBe(false);
    expect(looksLikePayment('[Web발신] 인증번호 [123456]을 입력해 주세요')).toBe(false);
    expect(looksLikePayment('[Web발신] 신한카드 잔액 1,000원')).toBe(false);
  });
  it('여러 알림을 나눈다', () => {
    const parts = splitMessages('[Web발신] 신한카드(1234)승인 홍*동 12,000원 스타벅스\n[Web발신] 삼성1234승인 홍*동 4,800원 GS25');
    expect(parts).toHaveLength(2);
    expect(splitMessages('a 1,000원 승인\n\nb 2,000원 승인')).toHaveLength(2);
  });
  it('가맹점 이름 속 카드사 이름보다 앞의 카드사를 고른다', () => {
    expect(findIssuer('우리(1234)승인 홍*동 32,000원 롯데마트')!.name).toBe('우리');
  });
  it('금액을 못 찾으면 null', () => {
    expect(parsePayment('신한카드 승인 안내', REF)).toBeNull();
  });
});

describe('공유로 들어온 글', () => {
  it('share_text를 꺼낸다', () => {
    const q = `?share_text=${encodeURIComponent('[Web발신] 신한카드(1234)승인 홍*동 12,000원 스타벅스')}`;
    expect(sharedTextFrom(q)).toBe('[Web발신] 신한카드(1234)승인 홍*동 12,000원 스타벅스');
  });
  it('제목과 본문을 합치고, 겹치는 것은 한 번만', () => {
    expect(sharedTextFrom('?share_title=신한카드&share_text=승인 12,000원 스타벅스')).toBe('신한카드\n승인 12,000원 스타벅스');
    expect(sharedTextFrom('?share_title=스타벅스&share_text=신한카드 승인 12,000원 스타벅스')).toBe('신한카드 승인 12,000원 스타벅스');
    expect(sharedTextFrom('?share_title=메시지&share_text=[Web발신] 신한카드(1234)승인 12,000원 스타벅스')).toBe('[Web발신] 신한카드(1234)승인 12,000원 스타벅스');
  });
  it('공유가 아니면 null', () => {
    expect(sharedTextFrom('?action=water')).toBeNull();
    expect(sharedTextFrom('')).toBeNull();
    expect(sharedTextFrom('?share_text=%20%20')).toBeNull();
  });
});
