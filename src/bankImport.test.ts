import { describe, it, expect } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import {
  bytesToRows, csvToRows, htmlToRows, rowsToTransactions, parseAmount, parseDateTime,
  parseMessages, merchantKey, classify, buildImportPlan, learnHistory, ImportError,
} from './bankImport';
import type { LedgerData } from './types';

const REF = new Date(2026, 11, 3); // 2026-12-03
const enc = (s: string) => new TextEncoder().encode(s);

describe('값 읽기', () => {
  it('금액 표기를 숫자로 바꾼다', () => {
    expect(parseAmount('12,500원')).toBe(12500);
    expect(parseAmount('(3,000)')).toBe(-3000);
    expect(parseAmount('-5,000')).toBe(-5000);
    expect(parseAmount('₩ 1,000')).toBe(1000);
    expect(parseAmount('')).toBe(0);
  });
  it('여러 날짜 표기를 읽는다', () => {
    expect(parseDateTime('2026.11.03 14:22:01')).toEqual({ date: '2026-11-03', time: '14:22' });
    expect(parseDateTime('2026-11-03')).toEqual({ date: '2026-11-03', time: '' });
    expect(parseDateTime('20261103')).toEqual({ date: '2026-11-03', time: '' });
    expect(parseDateTime('2026년 11월 3일')).toEqual({ date: '2026-11-03', time: '' });
    expect(parseDateTime('26/11/03')).toEqual({ date: '2026-11-03', time: '' });
    expect(parseDateTime('11.03', 2026)).toEqual({ date: '2026-11-03', time: '', noYear: true });
    expect(parseDateTime('46000')?.date).toBe('2025-12-09');
    expect(parseDateTime('합계')).toBeNull();
  });
});

describe('표 읽기', () => {
  it('KB식 입금, 출금 열이 따로 있는 CSV', () => {
    const csv = [
      '국민은행 거래내역조회',
      '계좌번호,123-45-6789',
      '거래일시,적요,보낸분/받는분,출금액(원),입금액(원),잔액(원),송금메모,거래점',
      '2026.11.25 09:00:00,급여,(주)잘살자,0,"3,200,000","4,500,000",,본점',
      '2026.11.24 12:10:11,체크카드,스타벅스 강남역점,"5,600",0,"1,300,000",,',
      '2026.11.20 08:00:00,자동이체,KT,"69,000",0,"1,305,600",,',
      '합계,,,"74,600","3,200,000",,,',
    ].join('\n');
    const tx = rowsToTransactions(csvToRows(csv), REF);
    expect(tx).toHaveLength(3);
    expect(tx[0]).toMatchObject({ date: '2026-11-25', time: '09:00', type: 'income', amount: 3200000, balance: 4500000 });
    expect(tx[1]).toMatchObject({ type: 'expense', amount: 5600, desc: '스타벅스 강남역점' });
  });

  it('토스식 부호 있는 금액 한 열', () => {
    const csv = '거래 일시,적요,거래 유형,거래 기관,계좌번호,거래 금액,거래 후 잔액,메모\n' +
      '2026-11-30 10:00:00,배달의민족,체크카드결제,,,-23000,977000,\n' +
      '2026-11-29 18:00:00,홍길동,입금,,,50000,1000000,';
    const tx = rowsToTransactions(csvToRows(csv), REF);
    expect(tx.map((t) => [t.type, t.amount])).toEqual([['expense', 23000], ['income', 50000]]);
    expect(tx[0].desc).toBe('배달의민족');
  });

  it('카드 명세서: 연도 없는 날짜와 이용금액', () => {
    const csv = '이용일,이용가맹점,이용금액,할부\n12.01,GS25 역삼점,"3,200",\n12.24,쿠팡,"45,000",';
    const tx = rowsToTransactions(csvToRows(csv), REF);
    expect(tx[0]).toMatchObject({ date: '2026-12-01', type: 'expense', amount: 3200 });
    // 오늘(12/3) 이후 날짜는 작년 것
    expect(tx[1].date).toBe('2025-12-24');
  });

  it('구분 열(입금/출금)과 양수 금액', () => {
    const csv = '거래일자,구분,거래금액,내용\n2026/11/02,출금,10000,교보문고\n2026/11/03,입금,500,예금이자';
    const tx = rowsToTransactions(csvToRows(csv), REF);
    expect(tx.map((t) => t.type)).toEqual(['expense', 'income']);
  });

  it('은행이 주는 HTML 형식 xls', async () => {
    const html = `<html><body><table><tr><th>거래일자</th><th>적요</th><th>찾으신금액</th><th>맡기신금액</th><th>잔액</th></tr>
      <tr><td>2026-11-05</td><td>이마트&amp;트레이더스</td><td>52,000</td><td>0</td><td>100,000</td></tr></table></body></html>`;
    const rows = await bytesToRows(enc(html), 'a.xls');
    expect(rows[1][1]).toBe('이마트&트레이더스');
    const tx = rowsToTransactions(rows, REF);
    expect(tx[0]).toMatchObject({ type: 'expense', amount: 52000, balance: 100000 });
    expect(htmlToRows('<table><tr><td colspan="2">a</td><td>b</td></tr></table>')[0]).toEqual(['a', '', 'b']);
  });

  it('EUC-KR CSV', async () => {
    // '거래일자,내용,출금,입금\n2026-11-01,카페,4000,0' 를 EUC-KR로
    const euc = new Uint8Array([
      ...[0xb0, 0xc5, 0xb7, 0xa1, 0xc0, 0xcf, 0xc0, 0xda], 0x2c, ...[0xb3, 0xbb, 0xbf, 0xeb], 0x2c,
      ...[0xc3, 0xe2, 0xb1, 0xdd], 0x2c, ...[0xc0, 0xd4, 0xb1, 0xdd], 0x0a,
      ...enc('2026-11-01,'), ...[0xc4, 0xab, 0xc6, 0xe4], ...enc(',4000,0'),
    ]);
    const rows = await bytesToRows(euc, 'a.csv');
    expect(rows[0][0]).toBe('거래일자');
    expect(rowsToTransactions(rows, REF)[0]).toMatchObject({ desc: '카페', amount: 4000 });
  });

  it('xlsx (공유 문자열과 인라인 문자열)', async () => {
    const files: Record<string, string> = {
      'xl/workbook.xml': '<workbook><sheets><sheet name="내역" sheetId="1" r:id="rId1"/></sheets></workbook>',
      'xl/_rels/workbook.xml.rels': '<Relationships><Relationship Id="rId1" Target="worksheets/sheet1.xml"/></Relationships>',
      'xl/sharedStrings.xml': '<sst><si><t>거래일시</t></si><si><t>내용</t></si><si><t>출금금액</t></si><si><r><t>스타</t></r><r><t>벅스</t></r></si></sst>',
      'xl/worksheets/sheet1.xml': '<worksheet><sheetData>' +
        '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="D1" t="s"><v>2</v></c></row>' +
        '<row r="2"><c r="A2"><v>46000.5</v></c><c r="B2" t="s"><v>3</v></c><c r="D2"><v>5600</v></c></row>' +
        '<row r="3"><c r="A3" t="inlineStr"><is><t>2026-11-02</t></is></c><c r="B3" t="inlineStr"><is><t>메가커피</t></is></c><c r="D3"><v>2000</v></c></row>' +
        '</sheetData></worksheet>',
    };
    const rows = await bytesToRows(makeZip(files), 'a.xlsx');
    expect(rows[0]).toEqual(['거래일시', '내용', '', '출금금액']);
    const tx = rowsToTransactions(rows, REF);
    expect(tx[0]).toMatchObject({ date: '2025-12-09', time: '12:00', desc: '스타벅스', amount: 5600, type: 'expense' });
    expect(tx[1]).toMatchObject({ date: '2026-11-02', desc: '메가커피', amount: 2000 });
  });

  it('읽을 수 없는 파일은 이유를 알려 준다', async () => {
    await expect(bytesToRows(new Uint8Array([0xd0, 0xcf, 0x11, 0xe0, 0, 0]), 'a.xls')).rejects.toBeInstanceOf(ImportError);
    expect(() => rowsToTransactions([['아무', '표']], REF)).toThrow(ImportError);
  });
});

describe('결제 문자 붙여넣기', () => {
  it('카드 승인 문자 여러 개', () => {
    const text = `[Web발신]
신한카드(1234)승인 홍*동 12,500원(일시불)11/28 14:22 스타벅스 누적512,300원

[Web발신]
KB국민카드3*4*승인
홍*동
45,000원 일시불
12/01 19:05
쿠팡
누적1,000,000원`;
    const tx = parseMessages(text, REF);
    expect(tx).toHaveLength(2);
    expect(tx[0]).toMatchObject({ date: '2026-11-28', time: '14:22', amount: 12500, type: 'expense', desc: '스타벅스' });
    expect(tx[1]).toMatchObject({ date: '2026-12-01', amount: 45000, desc: '쿠팡' });
  });
  it('입금 알림과 취소', () => {
    const tx = parseMessages('[Web발신]\n토스뱅크 입금 3,200,000원 11/25 급여 잔액 4,500,000원\n\n[Web발신]\n현대카드 승인취소 5,000원 11/30 GS25', REF);
    expect(tx[0]).toMatchObject({ type: 'income', amount: 3200000 });
    expect(tx[1]).toMatchObject({ type: 'income', amount: 5000 });
  });
  it('간단한 줄 입력', () => {
    const tx = parseMessages('김밥천국 8000\n스타벅스 5,600', REF);
    expect(tx.map((t) => [t.desc, t.amount, t.date])).toEqual([['김밥천국', 8000, '2026-12-03'], ['스타벅스', 5600, '2026-12-03']]);
  });
});

describe('분류', () => {
  const ctx = { rules: {}, history: new Map<string, string>() };
  it('가맹점 키', () => {
    expect(merchantKey('스타벅스 강남역점')).toBe('스타벅스');
    expect(merchantKey('(주)우아한형제들')).toBe('우아한형제들');
    expect(merchantKey('GS25 역삼점')).toBe('GS25');
  });
  it('키워드로 분류한다', () => {
    expect(classify('스타벅스 강남', 'expense', ctx).category).toBe('카페');
    expect(classify('배달의민족', 'expense', ctx).category).toBe('배달');
    expect(classify('GS25 역삼점', 'expense', ctx).category).toBe('식료품');
    expect(classify('KT 통신요금', 'expense', ctx).category).toBe('인터넷, 통신');
    expect(classify('NETFLIX.COM', 'expense', ctx).category).toBe('구독');
    expect(classify('삼성카드 결제대금', 'expense', ctx)).toMatchObject({ category: '이체', note: '카드 대금' });
    expect(classify('홍길동', 'expense', ctx).category).toBe('이체');
    expect(classify('급여', 'income', ctx).category).toBe('월급');
    expect(classify('예금이자', 'income', ctx).category).toBe('이자');
    expect(classify('알수없는가게', 'expense', ctx)).toMatchObject({ category: '기타', source: 'default' });
  });
  it('사용자 규칙과 예전 기록이 먼저다', () => {
    const ledger: LedgerData = { '2026-10-01': [{ id: '1', type: 'expense', category: '운동, 헬스', amount: 1, memo: '동네가게' }] };
    const c2 = { rules: { 'expense:스타벅스': '모임' }, history: learnHistory(ledger) };
    expect(classify('스타벅스 역삼점', 'expense', c2)).toMatchObject({ category: '모임', source: 'rule' });
    expect(classify('동네가게', 'expense', c2)).toMatchObject({ category: '운동, 헬스', source: 'history' });
  });
});

describe('가져오기 계획', () => {
  const tx = (date: string, desc: string, amount: number, type: 'income' | 'expense' = 'expense', balance: number | null = null, order = 0) =>
    ({ date, time: '', type, amount, desc, balance, order });

  it('이미 있는 기록은 중복으로 표시하고 빼 둔다', () => {
    const ledger: LedgerData = { '2026-11-02': [{ id: 'a', type: 'expense', category: '카페', amount: 4500, memo: '카페' }] };
    const plan = buildImportPlan([tx('2026-11-02', '메가커피', 4500), tx('2026-11-02', '메가커피', 4500, 'expense', null, 1)], { ledger, rules: {}, entries: [] });
    expect(plan.rows.map((r) => r.duplicate)).toEqual([true, false]);
    expect(plan.rows[0].include).toBe(false);
  });

  it('최신 잔액과 기간', () => {
    // 최신순 파일
    const plan = buildImportPlan([
      tx('2026-11-03', 'b', 100, 'expense', 900, 0),
      tx('2026-11-01', 'a', 1000, 'income', 1000, 1),
    ], { ledger: {}, rules: {}, entries: [] });
    expect(plan.from).toBe('2026-11-01');
    expect(plan.to).toBe('2026-11-03');
    expect(plan.latestBalance).toBe(900);
  });

  it('매달 비슷한 날 나가는 항목을 고정 지출 후보로', () => {
    const list = [
      tx('2026-09-20', 'KT 통신', 69000), tx('2026-10-20', 'KT 통신', 69000), tx('2026-11-21', 'KT 통신', 69000),
      tx('2026-10-02', '스타벅스', 5000), tx('2026-10-05', '스타벅스', 5000), tx('2026-11-02', '스타벅스', 5000),
      tx('2026-11-08', '스타벅스', 6000),
      tx('2026-10-25', '급여', 3000000, 'income'), tx('2026-11-25', '급여', 3000000, 'income'),
    ];
    const plan = buildImportPlan(list, { ledger: {}, rules: {}, entries: [] });
    const names = plan.recurring.map((r) => [r.name, r.day, r.type]);
    expect(names).toContainEqual(['KT 통신', 20, 'expense']);
    expect(names).toContainEqual(['급여', 25, 'income']);
    expect(names.some((n) => n[0] === '스타벅스')).toBe(false);
    // 이미 고정 항목에 있으면 제안하지 않는다
    const plan2 = buildImportPlan(list, { ledger: {}, rules: {}, entries: [{ id: 'e', type: 'income', category: '월급', name: '월급', amount: 3000000, repeat: '매월', day: 25 }] });
    expect(plan2.recurring.some((r) => r.type === 'income')).toBe(false);
  });
});

// ── 테스트용 zip 만들기 ──
function makeZip(files: Record<string, string>): Uint8Array {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const [name, content] of Object.entries(files)) {
    const nameB = enc(name);
    const data = deflateRawSync(Buffer.from(enc(content)));
    const local = new Uint8Array(30 + nameB.length);
    const dv = new DataView(local.buffer);
    dv.setUint32(0, 0x04034b50, true); dv.setUint16(8, 8, true);
    dv.setUint32(18, data.length, true); dv.setUint16(26, nameB.length, true);
    local.set(nameB, 30);
    const cen = new Uint8Array(46 + nameB.length);
    const cv = new DataView(cen.buffer);
    cv.setUint32(0, 0x02014b50, true); cv.setUint16(10, 8, true); cv.setUint32(20, data.length, true);
    cv.setUint16(28, nameB.length, true); cv.setUint32(42, offset, true);
    cen.set(nameB, 46);
    parts.push(local, data);
    central.push(cen);
    offset += local.length + data.length;
  }
  const cenSize = central.reduce((s, c) => s + c.length, 0);
  const end = new Uint8Array(22);
  const ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, central.length, true); ev.setUint16(10, central.length, true);
  ev.setUint32(12, cenSize, true); ev.setUint32(16, offset, true);
  const all = [...parts, ...central, end];
  const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
  let p = 0;
  for (const a of all) { out.set(a, p); p += a.length; }
  return out;
}
