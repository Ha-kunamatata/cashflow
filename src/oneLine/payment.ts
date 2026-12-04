// ════════════════════════════════════════════════════════
// oneLine/payment.ts — 카드 승인 문자, 은행 입출금 알림, 간편결제 알림 읽기
//  [Web발신] 신한카드(1234)승인 홍*동 12,000원 일시불 12/04 12:31 스타벅스 누적…
//  같은 글에서 금액, 가맹점, 날짜, 시각, 카드사를 꺼낸다.
//  순수 함수만 둔다 (DOM 없음, 테스트 대상). 네트워크를 쓰지 않는다.
// ════════════════════════════════════════════════════════

export interface PayTx {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM 또는 ''
  amount: number;
  merchant: string;
  issuer: string; // 신한, KB국민 … 모르면 ''
  type: 'expense' | 'income';
  cancel: boolean;
  /** 연도 없는 날짜가 앞으로 가서 작년으로 돌렸는지 */
  lastYear?: boolean;
}

const ISSUERS: [RegExp, string][] = [
  [/카카오\s*뱅크/, '카카오뱅크'],
  [/카카오\s*페이/, '카카오페이'],
  [/토스\s*뱅크/, '토스뱅크'],
  [/토스\s*페이|토스(?![가-힣])/, '토스'],
  [/네이버\s*페이/, '네이버페이'],
  [/케이\s*뱅크|K\s*뱅크/i, '케이뱅크'],
  [/KB\s*국민|국민(?=카드|은행|\s*체크|\s*\(|\s*\d)|KB(?=카드|\s*\d|\s*승인|\s*체크)/i, 'KB국민'],
  [/신한/, '신한'],
  [/삼성(?=카드|\s*\d|\s*\(|\s*승인|\s*체크)/, '삼성'],
  [/현대(?=카드|\s*\d|\s*\(|\s*승인)/, '현대'],
  [/롯데(?=카드|\s*\d|\s*\(|\s*승인)/, '롯데'],
  [/하나(?=카드|은행|\s*\d|\s*\(|\s*승인|\s*체크)/, '하나'],
  [/우리(?=카드|은행|\s*\d|\s*\(|\s*승인|\s*체크)/, '우리'],
  [/NH\s*농협|농협|NH(?=카드|\s*\d|\s*승인|\s*체크)/i, 'NH농협'],
  [/IBK|기업은행/i, 'IBK기업'],
  [/BC\s*카드|비씨\s*카드/i, 'BC'],
  [/씨티/, '씨티'],
];

const CANCEL = /승인\s*취소|취소\s*승인|결제\s*취소|취소\s*완료|취소되었|취소$|\s취소\s|환불/;
const INCOME = /입금|받으셨|받았|들어왔/;
const EXPENSE = /승인|결제|사용|출금|이체|송금|체크카드|자동납부/;
/** 금액처럼 보이지만 쓴 돈이 아닌 것 (잔액, 누적, 한도) */
const NOT_SPENT = /(총\s*누적|누적|잔액|잔고|한도|잔여|이용\s*가능|가능\s*금액|포인트|적립)\s*[:：]?\s*-?[\d,]+\s*원?/g;

const p2 = (n: number) => String(n).padStart(2, '0');

/** 가장 앞에 나오는 카드사, 은행 (가맹점 이름 속 '롯데마트' 같은 것보다 앞선 것) */
export function findIssuer(text: string): { name: string; index: number; len: number } | null {
  let best: { name: string; index: number; len: number } | null = null;
  for (const [re, name] of ISSUERS) {
    const m = re.exec(text);
    if (m && (!best || m.index < best.index)) best = { name, index: m.index, len: m[0].length };
  }
  return best;
}

/** 결제 알림처럼 보이는지: 금액(원)과 결제 동사가 있고, 카드사나 [Web발신] 표시가 있다 */
export function looksLikePayment(text: string): boolean {
  const s = String(text || '');
  if (!/\d[\d,]*\s*원/.test(s.replace(NOT_SPENT, ' '))) return false;
  if (!(EXPENSE.test(s) || INCOME.test(s) || CANCEL.test(s))) return false;
  return /\[(Web|국외)발신\]/.test(s) || !!findIssuer(s) || /일시불|할부|누적|잔액/.test(s);
}

/** 붙여넣거나 공유한 글을 알림 하나씩으로 나눈다 */
export function splitMessages(text: string): string[] {
  return String(text || '')
    .replace(/\r/g, '')
    .split(/\n\s*\n|(?=\[(?:Web|국외)발신\])|\n(?=\[[^\]\n]{2,10}\])/)
    .map((c) => c.trim())
    .filter(Boolean);
}

function parseDate(flat: string, ref: Date): { date: string; time: string; lastYear: boolean } {
  const y0 = ref.getFullYear();
  const todayKey = `${y0}-${p2(ref.getMonth() + 1)}-${p2(ref.getDate())}`;
  let y: number | null = null, mo = 0, d = 0;
  let m = /(20\d{2})\s*[./-]\s*(\d{1,2})\s*[./-]\s*(\d{1,2})/.exec(flat);
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; }
  else if ((m = /(\d{1,2})\s*월\s*(\d{1,2})\s*일/.exec(flat))) { mo = +m[1]; d = +m[2]; }
  else if ((m = /(?<![\d,.])(\d{1,2})[/.-](\d{1,2})(?![\d,]|\.\d)/.exec(flat))) { mo = +m[1]; d = +m[2]; }
  const tm = /(?<!\d)(\d{1,2}):(\d{2})(?!\d)/.exec(flat);
  const time = tm && +tm[1] < 24 ? `${p2(+tm[1])}:${tm[2]}` : '';
  if (!mo || mo > 12 || d < 1 || d > 31) return { date: todayKey, time, lastYear: false };
  let year = y ?? y0;
  let date = `${year}-${p2(mo)}-${p2(d)}`;
  let lastYear = false;
  if (y == null && date > todayKey) { year -= 1; date = `${year}-${p2(mo)}-${p2(d)}`; lastYear = true; }
  return { date, time, lastYear };
}

const NOISE_WORD = /^((승인|결제|사용|출금|입금|이체|송금|취소|환불)+(했어요|했습니다|완료|되었습니다|됐어요|됨)?|일시불|할부|\d+개월|체크|신용|체크카드|신용카드|카드|완료|되었습니다|됐어요|했어요|했습니다|본인|해외|국내|원|KRW|ATM|알림|안내|일시|금액|누적|잔액|총|님|이용|정상|처리|자동납부|자동이체|결제완료|승인완료|입금완료|출금완료|\||-|~)$/i;

/** 가맹점 이름 꺼내기 */
function merchantOf(raw: string, flat: string, issuer: { index: number; len: number } | null): string {
  const label = /(가맹점(?:명)?|사용처|상호|이용\s*가맹점|입금자|보낸\s*분|받는\s*분|내용)\s*[:：]\s*([^\n|,]+)/.exec(raw);
  if (label) return label[2].replace(/\s+/g, ' ').trim().slice(0, 30);
  let s = flat;
  // 카드사 이름 다음에 결제 동사가 바로 오면 그 사이(카드 상품명, 이름)는 버린다
  if (issuer) {
    const after = s.slice(issuer.index + issuer.len);
    const verb = /승인|결제|출금|입금|사용|이체/.exec(after);
    const between = verb ? after.slice(0, verb.index) : '';
    if (verb && !/\d[\d,]*\s*원/.test(between) && between.trim().split(/\s+/).length <= 4) {
      s = s.slice(0, issuer.index) + ' ' + after.slice(verb.index);
    } else {
      s = s.slice(0, issuer.index) + ' ' + after;
    }
  }
  s = s
    .replace(/\[[^\]]*\]/g, ' ')
    .replace(NOT_SPENT, ' ')
    .replace(/[\d,]+\s*원/g, ' ')
    .replace(/(20\d{2}\s*[./-]\s*)?\d{1,2}\s*[./-]\s*\d{1,2}(?![\d])(\s*\d{1,2}:\d{2}(:\d{2})?)?/g, ' ')
    .replace(/\d{1,2}\s*월\s*\d{1,2}\s*일(\s*\d{1,2}:\d{2})?/g, ' ')
    .replace(/\d{1,2}:\d{2}(:\d{2})?/g, ' ')
    .replace(/\d+-[\d*-]+/g, ' ')
    .replace(/\S*\*\S*/g, ' ')
    .replace(/\((?!주\)|유\))[^)]*\)/g, ' ')
    .replace(/\(주\)|㈜|\(유\)/g, ' ')
    .replace(/[A-Za-z가-힣]*(카드|은행|뱅크|페이)(?=[\s\d(]|$)/g, ' ')
    .replace(/\S+님(?=\s|$)/g, ' ')
    .replace(/[|:：,[\]]/g, ' ')
    .replace(/(에서|으로|로)(?=\s|$)/g, ' ');
  const tokens = s.split(/\s+/).filter((t) => t && !NOISE_WORD.test(t) && !/^[\d.,()]+$/.test(t));
  return tokens.join(' ').replace(/\s+/g, ' ').trim().slice(0, 30);
}

/** 알림 하나를 거래로. 결제 알림이 아니거나 금액을 못 찾으면 null */
export function parsePayment(text: string, ref = new Date()): PayTx | null {
  const raw = String(text || '').replace(/\r/g, '');
  if (!looksLikePayment(raw)) return null;
  const flat = raw.replace(/\s+/g, ' ').trim();
  const spent = flat.replace(NOT_SPENT, ' ');
  const am = /(\d[\d,]*)\s*원/.exec(spent) || /(?:금액|KRW)\s*[:：]?\s*(\d[\d,]*)/i.exec(spent);
  if (!am) return null;
  const amount = Number(am[1].replace(/,/g, ''));
  if (!Number.isFinite(amount) || amount <= 0 || amount > 1e10) return null;
  const cancel = CANCEL.test(flat);
  const income = !cancel && INCOME.test(flat) && !/출금|승인|결제/.test(flat);
  const issuer = findIssuer(flat);
  const { date, time, lastYear } = parseDate(spent.replace(/\d[\d,]*\s*원/g, ' '), ref);
  const merchant = merchantOf(raw, flat, issuer);
  return {
    date, time, amount,
    merchant,
    issuer: issuer?.name || '',
    type: cancel || income ? 'income' : 'expense',
    cancel,
    ...(lastYear ? { lastYear } : {}),
  };
}

/** 공유로 들어온 값(?share_title=&share_text=&share_url=)에서 글을 꺼낸다 */
export function sharedTextFrom(search: string): string | null {
  let q: URLSearchParams;
  try { q = new URLSearchParams(search); } catch { return null; }
  const title = (q.get('share_title') || '').trim();
  const body = (q.get('share_text') || '').trim();
  // 본문만으로 결제 알림이면 '메시지' 같은 앱 이름 제목은 뺀다 (가맹점 이름에 섞이지 않게)
  const dropTitle = !!body && looksLikePayment(body) && !looksLikePayment(title);
  const parts = [dropTitle ? '' : title, body, (q.get('share_url') || '').trim()].filter(Boolean);
  const uniq = parts.filter((p, i) => parts.indexOf(p) === i && !parts.some((o, j) => j !== i && o.length > p.length && o.includes(p)));
  const text = uniq.join('\n').slice(0, 4000);
  return text || null;
}
