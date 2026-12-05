// ════════════════════════════════════════════════════════
// oneLine/parse.ts — 한 줄 기록: "점심 김밥 4500, 커피 3800, 체중 68.2, 영어 40분"
//  한 줄을 세 공간(智 성장, 金 자금, 體 건강)의 기록 여러 개로 나눈다.
//  AI도 네트워크도 쓰지 않는 순수 함수다 (DOM 없음, 테스트 대상).
//  원칙: 넓게 맞히기보다 틀리지 않기. 모르는 말은 버리지도 아무 데나 넣지도 않고
//  '확인 필요'로 돌려준다.
// ════════════════════════════════════════════════════════
import { looksLikePayment, parsePayment, splitMessages } from './payment';
import { normalizeCategoryName } from '../categoryNames';

export type SpaceKey = 'growth' | 'money' | 'health';

interface Base {
  /** 같은 줄을 다시 읽어도 같은 항목이면 같은 키 (칩 고침, 지움을 기억하는 데 쓴다) */
  key: string;
  /** 이 항목이 된 원래 글 */
  src: string;
  date: string;
  /** 저장은 하지만 한 번 봐 달라는 이유 (칩을 눈에 띄게) */
  check?: string;
}
export interface MoneyItem extends Base {
  kind: 'money';
  type: 'expense' | 'income';
  amount: number;
  memo: string;
  category: string;
  cardId?: string;
  /** 결제 알림에서 온 항목 */
  fromMessage?: boolean;
}
export interface StudyItem extends Base { kind: 'study'; minutes: number; subjectId: string | null; subjectName: string; note: string }
export interface WeightItem extends Base { kind: 'weight'; kg: number }
export interface WaterItem extends Base { kind: 'water'; cups: number }
export interface SleepItem extends Base { kind: 'sleep'; hours: number }
export interface LiftItem extends Base { kind: 'lift'; move: string; kg: number; reps: number; sets: number }
export interface ExerciseItem extends Base { kind: 'exercise'; exId: string; name: string; value: number; unit: string }
export interface UnknownItem extends Base { kind: 'unknown'; reason: string }
export type Item = MoneyItem | StudyItem | WeightItem | WaterItem | SleepItem | LiftItem | ExerciseItem | UnknownItem;

export interface ParseContext {
  /** 오늘 YYYY-MM-DD */
  today: string;
  subjects?: { id: string; name: string }[];
  /** 건강의 체크 운동 (보관하지 않은 것) */
  exercises?: { id: string; name: string; unit: string }[];
  /** 근력 운동 종목 (기록, 루틴, 자주 하는 종목) */
  moves?: string[];
  /** 가계부 자동 분류 (사용자 규칙 → 예전 기록 → 가맹점 키워드) */
  classify?: (desc: string, type: 'expense' | 'income') => { category: string; source: string };
  /** 결제 알림의 카드사를 내 카드와 잇는다 */
  cards?: { id: string; name: string }[];
  /** 같은 날 같은 금액 기록이 이미 있는지 (결제 알림 중복 표시) */
  hasLedger?: (date: string, type: 'expense' | 'income', amount: number) => boolean;
}

export const spaceOf = (it: Item): SpaceKey | null =>
  it.kind === 'money' ? 'money' : it.kind === 'study' ? 'growth' : it.kind === 'unknown' ? null : 'health';

// ───────── 날짜 ─────────

const p2 = (n: number) => String(n).padStart(2, '0');
function ymd(d: Date): string { return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`; }
function toDate(s: string): Date { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s: string, n: number): string { const d = toDate(s); d.setDate(d.getDate() + n); return ymd(d); }

const REL_DAYS: Record<string, number> = { 오늘: 0, 금일: 0, 오늘밤: 0, 어제: 1, 어저께: 1, 어젯밤: 1, 어제밤: 1, 내일: -1, 모레: -2, 그저께: 2, 그제: 2, 엊그제: 2, 엊그저께: 2 };
const WEEKDAYS = '일월화수목금토';

interface DateTok { date: string; rel: number | null; note?: string }

/** 날짜 낱말 하나를 읽는다. 날짜가 아니면 null */
export function parseDateWord(word: string, today: string): DateTok | null {
  const w = stripParticle(word);
  if (w in REL_DAYS) return { date: addDays(today, -REL_DAYS[w]), rel: REL_DAYS[w] };
  let m = /^(지난주?|저번주?)?([일월화수목금토])(?:요일|욜)$/.exec(w);
  if (m) {
    const target = WEEKDAYS.indexOf(m[2]);
    const cur = toDate(today).getDay();
    let back = (cur - target + 7) % 7;
    if (m[1]) back += back === 0 ? 7 : (/주$/.test(m[1]) ? 7 : 0);
    return { date: addDays(today, -back), rel: back };
  }
  m = /^(?:(20\d{2})[./-])?(\d{1,2})[/](\d{1,2})$/.exec(w) || /^(?:(20\d{2})년)?(\d{1,2})월(\d{1,2})일$/.exec(w);
  if (m) {
    const mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    let y = m[1] ? +m[1] : +today.slice(0, 4);
    let date = `${y}-${p2(mo)}-${p2(d)}`;
    if (ymd(toDate(date)) !== date) return null; // 2월 30일 같은 날
    let note: string | undefined;
    if (date > today) {
      if (m[1]) return { date, rel: null };
      y -= 1; date = `${y}-${p2(mo)}-${p2(d)}`; note = '작년 날짜로 봤어요';
    }
    return { date, rel: null, ...(note ? { note } : {}) };
  }
  return null;
}

// ───────── 숫자 ─────────

const KO_DIGIT: Record<string, number> = { 영: 0, 공: 0, 일: 1, 이: 2, 삼: 3, 사: 4, 오: 5, 육: 6, 칠: 7, 팔: 8, 구: 9 };
const KO_SMALL: Record<string, number> = { 십: 10, 백: 100, 천: 1000 };
const KO_BIG: Record<string, number> = { 만: 1e4, 억: 1e8 };

/** '4500', '4,500', '4천5백', '1.2만', '3만5천', '오천', '만' 같은 수. 못 읽으면 null */
export function parseKoNumber(raw: string): number | null {
  const s = String(raw || '').replace(/[,\s]/g, '');
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Number(s);
  if (!/^[\d.영공일이삼사오육칠팔구십백천만억]+$/.test(s)) return null;
  let total = 0, section = 0;
  let num: number | null = null;
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/[\d.]/.test(c)) {
      const m = /^\d+(\.\d+)?/.exec(s.slice(i));
      if (!m || num != null) return null;
      num = Number(m[0]);
      i += m[0].length;
      continue;
    }
    if (c in KO_DIGIT) { if (num != null) return null; num = KO_DIGIT[c]; }
    else if (c in KO_SMALL) { section += (num ?? 1) * KO_SMALL[c]; num = null; }
    else if (c in KO_BIG) { total += (section + (num ?? 0) || 1) * KO_BIG[c]; section = 0; num = null; }
    else return null;
    i++;
  }
  const v = total + section + (num ?? 0);
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : null;
}

// ───────── 낱말 나누기 ─────────

type Val =
  | { t: 'money'; v: number; raw: string }
  | { t: 'kg'; v: number; raw: string }
  | { t: 'liftx'; kg: number; reps: number; raw: string }
  | { t: 'min'; v: number; raw: string }
  | { t: 'cups'; v: number; ml: boolean; raw: string }
  | { t: 'reps'; v: number; raw: string }
  | { t: 'sets'; v: number; raw: string }
  | { t: 'km'; v: number; raw: string }
  | { t: 'steps'; v: number; raw: string }
  | { t: 'sec'; v: number; raw: string }
  | { t: 'bare'; v: number; dec: boolean; raw: string };

type Tok = { k: 'val'; val: Val } | { k: 'date'; d: DateTok; raw: string } | { k: 'word'; w: string };

const NATIVE: Record<string, number> = { 한: 1, 두: 2, 세: 3, 네: 4, 다섯: 5, 여섯: 6, 일곱: 7, 여덟: 8, 아홉: 9, 열: 10, 열한: 11, 열두: 12 };

/** 받아쓰기, 띄어쓰기 차이를 한 모양으로 */
export function normalize(text: string): string {
  let s = ` ${String(text || '')} `;
  s = s.replace(/[\u00a0\u3000]/g, ' ').replace(/[，、]/g, ',').replace(/[．]/g, '.').replace(/[～]/g, '~');
  // 한 잔, 두 시간, 세 세트 → 1잔, 2시간, 3세트
  s = s.replace(/(\s)(열한|열두|다섯|여섯|일곱|여덟|아홉|한|두|세|네|열)\s?(잔|시간|세트|번|회|개|컵|병)/g, (_, sp, n, u) => `${sp}${NATIVE[n]}${u}`);
  // 글자 바로 뒤에 붙은 숫자 띄우기: 김밥4500 → 김밥 4500 (단, 3만5천의 '만' 뒤는 그대로)
  s = s.replace(/([가-힣A-WYZa-wyz])(?=\d)/g, (m, c) => (/[만천백억십]/.test(c) ? c : `${c} `));
  // 숫자와 단위 사이 띄어쓰기 붙이기
  s = s.replace(/(\d)\s+(원|만원|천원|kg|㎏|키로|킬로|분|시간|잔|컵|ml|㎖|리터|l|L|회|번|개|세트|km|걸음|초)(?=[\s,.]|$)/g, '$1$2');
  s = s.replace(/(\d)\s+(만|천|백)(?=\s|원|\d|$)/g, '$1$2');
  s = s.replace(/(만|천)\s+원/g, '$1원');
  s = s.replace(/(\d[\d.]*(?:만|억))\s+(\d[\d,]*(?:천|백)?[\d]*원)/g, '$1$2');
  s = s.replace(/(\d)시간\s+(반|\d+분)/g, '$1시간$2');
  s = s.replace(/(\d{1,2})월\s*(\d{1,2})일/g, '$1월$2일');
  s = s.replace(/(\d)\s*(kg|㎏)?\s*[x×*]\s*(\d)/gi, (_, a, k, b) => `${a}${k || ''}x${b}`);
  return s.replace(/\s+/g, ' ').trim();
}

const MONEY_RE = /^([\d.,영공일이삼사오육칠팔구십백천만억]+)원$/;
function lexValue(tok: string): Val | null {
  const t = tok.replace(/[.,~]+$/, '');
  let m: RegExpExecArray | null;
  if ((m = MONEY_RE.exec(t))) {
    const v = parseKoNumber(m[1]);
    return v != null && v > 0 ? { t: 'money', v: Math.round(v), raw: tok } : null;
  }
  if (/^\d[\d.]*(?:만|억)[\d천백십만]*$|^\d+천(\d+백)?$/.test(t)) {
    const v = parseKoNumber(t);
    return v != null && v > 0 ? { t: 'money', v: Math.round(v), raw: tok } : null;
  }
  if (/^\d{1,3}(,\d{3})+$/.test(t)) return { t: 'money', v: Number(t.replace(/,/g, '')), raw: tok };
  if ((m = /^(\d+(?:\.\d+)?)(?:kg|㎏|키로|킬로|킬로그램)$/i.exec(t))) return { t: 'kg', v: Number(m[1]), raw: tok };
  if ((m = /^(\d+(?:\.\d+)?)(?:kg)?x(\d+)$/i.exec(t))) return { t: 'liftx', kg: Number(m[1]), reps: Number(m[2]), raw: tok };
  if ((m = /^(\d+(?:\.\d+)?)시간(?:(반)|(\d+)분)?$/.exec(t))) return { t: 'min', v: Number(m[1]) * 60 + (m[2] ? 30 : 0) + (m[3] ? Number(m[3]) : 0), raw: tok };
  if ((m = /^(\d+)분$/.exec(t))) return { t: 'min', v: Number(m[1]), raw: tok };
  if ((m = /^(\d+(?:\.\d+)?)(?:잔|컵)$/.exec(t))) return { t: 'cups', v: Number(m[1]), ml: false, raw: tok };
  if ((m = /^(\d+(?:\.\d+)?)(?:ml|㎖|미리|밀리)$/i.exec(t))) return { t: 'cups', v: Number(m[1]) / 250, ml: true, raw: tok };
  if ((m = /^(\d+(?:\.\d+)?)(?:l|ℓ|리터)$/i.exec(t))) return { t: 'cups', v: (Number(m[1]) * 1000) / 250, ml: true, raw: tok };
  if ((m = /^(\d+)(?:회|번|개|reps?)$/i.exec(t))) return { t: 'reps', v: Number(m[1]), raw: tok };
  if ((m = /^(\d+)(?:세트|sets?)$/i.exec(t))) return { t: 'sets', v: Number(m[1]), raw: tok };
  if ((m = /^(\d+(?:\.\d+)?)km$/i.exec(t))) return { t: 'km', v: Number(m[1]), raw: tok };
  if ((m = /^(\d+)걸음$/.exec(t))) return { t: 'steps', v: Number(m[1]), raw: tok };
  if ((m = /^(\d+)초$/.exec(t))) return { t: 'sec', v: Number(m[1]), raw: tok };
  if (/^\d+(\.\d+)?$/.test(t)) return { t: 'bare', v: Number(t), dec: t.includes('.'), raw: tok };
  return null;
}

/** 조사 떼기: 체중은 → 체중, 물을 → 물 (낱말 맞추기에만 쓴다) */
export function stripParticle(w: string): string {
  const s = w.replace(/[.,!?~]+$/, '');
  const m = /^(.{1,}?)(은|는|이|가|을|를|에|에서|으로|로|도|만|이랑|랑|하고|과|와)$/.exec(s);
  return m && m[1].length >= 1 && !/^(물|잠)$/.test(s) ? m[1] : s;
}

function lex(seg: string, today: string): Tok[] {
  const out: Tok[] = [];
  for (const raw of seg.split(' ').filter(Boolean)) {
    const val = lexValue(raw);
    if (val) { out.push({ k: 'val', val }); continue; }
    const d = parseDateWord(raw, today);
    if (d) { out.push({ k: 'date', d, raw }); continue; }
    out.push({ k: 'word', w: raw });
  }
  return out;
}

// ───────── 묶기 ─────────

interface Group { words: string[]; vals: Val[]; date: DateTok | null; raw: string[]; trailing: boolean }

/** 값 뒤에 와도 같은 기록에 붙는 말 (잤어, 마심, 결제, 공부 …) */
const TRAIL = /^(잤|잠잤|잠|먹|마셨|마심|마셔|씀|썼|샀|삼|결제|지출|받|했|함|해|공부|운동|들어|입금|나감|나갔|줌|줬|드림|드렸|보냄|보냈|완료|정도|쯤|가량|함께|채움|채웠|뛰|달렸|걸었|들|함께)/;
/** 결제 수단 (금액 뒤에 붙어도 따로 떼지 않고, 메모에는 남기지 않는다) */
const PAY_KW = /^(카드|현금|체크|체크카드|신용카드|계좌이체|이체|페이|카카오페이|네이버페이|토스|토스페이|삼성페이|애플페이)$/;
const FILLER = /^(그리고|및|또|그다음|다음|그리고요|하고|랑|이랑|아|음|어|좀|약)$/;

function compatible(prev: Val, next: Val): boolean {
  const lift = ['kg', 'liftx', 'reps', 'sets'];
  if (lift.includes(prev.t) && lift.includes(next.t)) return prev.t !== next.t;
  if (prev.t === 'money') return ['cups', 'reps'].includes(next.t);
  if (next.t === 'money') return ['cups', 'reps'].includes(prev.t);
  if (prev.t === 'km' && next.t === 'min') return true;
  if (prev.t === 'min' && next.t === 'km') return true;
  return false;
}

function groupTokens(toks: Tok[], lineStart: boolean): { groups: Group[]; sticky: DateTok | null } {
  const groups: Group[] = [];
  let sticky: DateTok | null = null;
  let cur: Group = { words: [], vals: [], date: null, raw: [], trailing: false };
  const close = () => {
    if (cur.words.length || cur.vals.length) groups.push(cur);
    else if (cur.date && groups.length) {
      // '김밥 4500 어제'처럼 끝에 붙은 날짜는 바로 앞 기록의 날짜
      const prev = groups[groups.length - 1];
      if (!prev.date) prev.date = cur.date;
      prev.raw.push(...cur.raw);
    }
    cur = { words: [], vals: [], date: null, raw: [], trailing: false };
  };
  toks.forEach((tok, i) => {
    const next = toks[i + 1];
    if (tok.k === 'date') {
      if (lineStart && !groups.length && !cur.words.length && !cur.vals.length && !sticky) { sticky = tok.d; return; }
      if (cur.vals.length) close();
      cur.date = tok.d;
      cur.raw.push(tok.raw);
      return;
    }
    if (tok.k === 'word') {
      if (cur.vals.length) {
        const bare = stripParticle(tok.w);
        const trail = (TRAIL.test(bare) || PAY_KW.test(bare) || /카드$/.test(bare)) && !(next && next.k === 'val');
        if (!trail) close();
        else cur.trailing = true;
      }
      cur.words.push(tok.w);
      cur.raw.push(tok.w);
      return;
    }
    const last = cur.vals[cur.vals.length - 1];
    if (cur.trailing || (last && !compatible(last, tok.val))) close();
    cur.vals.push(tok.val);
    cur.raw.push(tok.val.raw);
  });
  close();
  return { groups, sticky };
}

/** 쉼표, 줄바꿈, 가운데 점 같은 구분으로 나눈다 (4,500의 쉼표는 그대로) */
export function splitSegments(text: string): string[] {
  return String(text || '')
    .split(/\s*(?:\n|;|·|ㆍ|•|\/(?!\d)|,(?!\d{3}(?:\D|$)))\s*|\s+그리고\s+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

// ───────── 맞추기 ─────────

const keyOf = (s: string) => String(s || '').toLowerCase().replace(/[\s\-_.·()]/g, '');

/** a의 글자가 b 안에 순서대로 들어 있는지 */
function isSubseq(a: string, b: string): boolean {
  let i = 0;
  for (const ch of b) if (ch === a[i]) i++;
  return i === a.length;
}

function editDistance1(a: string, b: string): boolean {
  if (Math.abs(a.length - b.length) > 1) return false;
  let i = 0, j = 0, diff = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { i++; j++; continue; }
    if (++diff > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else { i++; j++; }
  }
  return diff + (a.length - i) + (b.length - j) <= 1;
}

/**
 * 낱말을 이름 목록에 맞춘다. 하나로 정해질 때만 돌려준다.
 * 정확히 같음 > 한쪽이 다른 쪽을 품음(두 글자 이상) > 한 글자 차이(세 글자 이상)
 */
export function fuzzyPick<T extends { name: string }>(words: string[], list: T[]): { hit: T | null; ambiguous: T[] } {
  const cands = new Set<string>();
  const ws = words.map((w) => keyOf(stripParticle(w))).filter(Boolean);
  ws.forEach((w) => cands.add(w));
  words.forEach((w) => { const k = keyOf(w.replace(/[.,!?~]+$/, '')); if (k) cands.add(k); });
  for (let i = 0; i < ws.length - 1; i++) cands.add(ws[i] + ws[i + 1]);
  if (ws.length > 2) cands.add(ws.join(''));
  let best = 0;
  let hits: T[] = [];
  for (const item of list) {
    const k = keyOf(item.name);
    if (!k) continue;
    let score = 0;
    for (const c of cands) {
      if (c === k) score = Math.max(score, 3);
      else if (c.length >= 2 && k.length >= 2 && (k.startsWith(c) || c.startsWith(k))) score = Math.max(score, 2.5);
      else if (c.length >= 2 && k.length >= 2 && (k.includes(c) || c.includes(k))) score = Math.max(score, 2);
      else if (c.length >= 3 && k.length >= 3 && editDistance1(c, k)) score = Math.max(score, 1);
      // 줄임말: '정처기' → 정보처리기사 (첫 글자가 같고, 글자가 순서대로 들어 있다)
      else if (c.length >= 3 && k.length > c.length && c[0] === k[0] && isSubseq(c, k)) score = Math.max(score, 1.5);
    }
    if (!score) continue;
    if (score > best) { best = score; hits = [item]; }
    else if (score === best && !hits.some((h) => keyOf(h.name) === k)) hits.push(item);
  }
  return hits.length === 1 ? { hit: hits[0], ambiguous: [] } : { hit: null, ambiguous: hits };
}

const has = (words: string[], re: RegExp) => words.some((w) => re.test(stripParticle(w)) || re.test(w));

const WEIGHT_KW = /^(체중|몸무게|공복체중|아침체중|저녁체중|체중계)$/;
const SLEEP_KW = /^(잠|수면|잤|잠잤|잤어|잤음|잤다|잤어요|숙면|취침|잠잠|자고|어젯밤|어제밤|밤잠)/;
/** 흔한 운동 이름: 내 운동 목록에 없으면 무엇을 하면 되는지 알려 준다 */
const EXERCISE_KW = /^(러닝|런닝|달리기|조깅|헬스|웨이트|요가|필라테스|수영|자전거|사이클|실내자전거|등산|산책|줄넘기|크로스핏|클라이밍|테니스|배드민턴|탁구|축구|농구|골프|홈트|스트레칭|복싱|에어로빅|줌바|스피닝|계단|걷기|걸음)/;
const WATER_KW = /^(물|생수|식수)$/;
const STUDY_KW = /^(공부|독서|강의|인강|복습|예습|과제|숙제|코딩|프로그래밍|문제풀이|기출|단어|암기|필사|스터디|영어|수학|국어|과학|한국사|토익|토플|오픽|텝스|일본어|중국어|자격증|회계)/;
const INCOME_STRONG = /^(월급|급여|상여|상여금|보너스|성과급|환불|캐시백|이자|환급|알바비|부수입|용돈받|입금|정산받|수입|연말정산|배당)/;
const INCOME_VERB = /^(받|받음|받았|들어옴|들어왔|입금됨)/;
const EXPENSE_VERB = /^(줌|줬|드림|드렸|보냄|보냈|씀|썼|결제|샀|삼|지출|나감|나갔)/;
/** 말에서 뺄 동사, 조사 (메모에 남기지 않는다) */
const MEMO_DROP = /^(받음|받았어|받았음|받았다|받았어요|받|씀|썼어|썼음|썼다|결제|결제함|샀어|샀음|삼|지출|나감|먹음|먹었어|먹었음|마심|마셨어|함|했어|했음|들어옴|입금됨|정도|쯤|가량)$/;

/** 아침, 점심처럼 분류 키워드에 없는 흔한 말 */
const EXTRA_CATS: [RegExp, string][] = [
  [/점심|저녁|아침|브런치|야식|식사|밥값|회식|백반|한식|라면|국수|김밥|떡볶이|순대|햄버거/, '외식'],
  [/커피|라떼|아메리카노|음료|빙수|디저트|케이크|빵/, '카페'],
  [/소주|맥주|술값|막걸리|와인|하이볼/, '술'],
  [/담배|전자담배/, '담배'],
  [/장보기|장 본|과일|채소|우유|계란|달걀|생수|간식|과자|아이스크림/, '식료품'],
  [/버스|지하철|교통비|기차표|전철/, '대중교통'],
  [/택시/, '택시'],
  [/기름|주유/, '주유'],
  [/주차/, '주차'],
  [/영화|공연|전시|콘서트|뮤지컬/, '문화, 공연'],
  [/책|교재|문제집/, '도서'],
  [/약값|약$|감기약|영양제/, '약국'],
  [/병원|진료|치과/, '병원'],
  [/헬스|피티|PT|필라테스|요가|수영장|운동복/i, '운동, 헬스'],
  [/미용실|머리|네일/, '미용, 뷰티'],
  [/선물/, '선물'],
  [/축의금|조의금|부조/, '경조사'],
  [/월세|관리비/, '관리비'],
  [/통신비|폰요금|핸드폰|휴대폰/, '인터넷, 통신'],
  [/전기세|가스비|수도세|공과금/, '공과금'],
  [/구독|넷플릭스|유튜브프리미엄/, '구독'],
  [/데이트/, '데이트'],
  [/모임|회비/, '모임'],
  [/세탁|생활용품|휴지|세제/, '생활용품'],
  [/옷|신발|가방/, '의류, 잡화'],
];
const EXTRA_INCOME: [RegExp, string][] = [
  [/월급|급여|상여|보너스|성과급/, '월급'],
  [/알바|부수입|프리랜|외주|강의료|원고료/, '부수입'],
  [/용돈/, '용돈'],
  [/환불|환급|캐시백|연말정산/, '환급'],
  [/이자/, '이자'],
  [/배당|수익/, '투자수익'],
];

function moneyCategory(memo: string, type: 'expense' | 'income', ctx: ParseContext): { category: string; sure: boolean } {
  const c = ctx.classify?.(memo, type);
  // 은행 내역의 '두세 글자 한글 = 사람 이름 = 이체' 짐작은 한 줄 기록에는 맞지 않는다
  const nameGuess = c && c.source === 'keyword' && c.category === '이체' && !/이체|송금|계좌|토스|카카오페이/.test(memo);
  if (c && c.source !== 'default' && !nameGuess) return { category: normalizeCategoryName(c.category), sure: true };
  for (const [re, cat] of type === 'income' ? EXTRA_INCOME : EXTRA_CATS) if (re.test(memo)) return { category: cat, sure: true };
  return { category: type === 'income' ? '기타수입' : '기타', sure: false };
}

const COMMON_MOVES_FALLBACK = ['벤치프레스', '스쿼트', '데드리프트', '오버헤드프레스', '바벨로우', '랫풀다운', '레그프레스', '덤벨컬', '풀업', '런지', '푸시업', '팔굽혀펴기', '턱걸이', '딥스', '힙쓰러스트', '레그컬', '레그익스텐션', '숄더프레스', '사이드레터럴레이즈', '케이블로우', '시티드로우', '인클라인벤치프레스', '덤벨프레스', '카프레이즈', '크런치', '싯업', '버피'];

function unknown(base: Base, reason: string): UnknownItem { return { ...base, kind: 'unknown', reason }; }

const round1 = (v: number) => Math.round(v * 10) / 10;
const roundHalf = (v: number) => Math.round(v * 2) / 2;

/** 체크 운동 단위로 값 바꾸기 (못 바꾸면 null) */
function valueInUnit(vals: Val[], unit: string): number | null {
  const by = <T extends Val['t']>(t: T) => vals.find((v) => v.t === t) as Extract<Val, { t: T }> | undefined;
  const reps = by('reps'), sets = by('sets'), min = by('min'), km = by('km'), steps = by('steps'), sec = by('sec'), bare = by('bare');
  switch (unit) {
    case '회': case '개': case '번': return reps ? reps.v * (sets?.v || 1) : null;
    case '세트': return sets ? sets.v : null;
    case '분': return min ? min.v : sec ? Math.round(sec.v / 60) : null;
    case '시간': return min ? round1(min.v / 60) : null;
    case '초': return sec ? sec.v : min ? min.v * 60 : null;
    case 'km': return km ? km.v : null;
    case '걸음': return steps ? steps.v : bare && !bare.dec && bare.v >= 100 ? bare.v : null;
    default: return null;
  }
}

function resolve(g: Group, date: DateTok, ctx: ParseContext, key: string): Item {
  const src = g.raw.join(' ');
  const base: Base = { key, src, date: date.date, ...(date.note ? { check: date.note } : {}) };
  const words = g.words.filter((w) => !FILLER.test(w));
  const vals = g.vals;
  const by = <T extends Val['t']>(t: T) => vals.filter((v) => v.t === t) as Extract<Val, { t: T }>[];
  const money = by('money');
  // 결제 수단: '신한카드'처럼 내 카드 이름이면 그 카드로, 아니면 메모에서만 뺀다
  let cardId: string | undefined;
  const payWords = words.filter((w) => PAY_KW.test(stripParticle(w)) || /카드$/.test(stripParticle(w)));
  for (const w of payWords) {
    if (cardId || !ctx.cards?.length || PAY_KW.test(stripParticle(w))) continue;
    const hit = fuzzyPick([w], ctx.cards).hit;
    if (hit) cardId = hit.id;
  }
  const memoWords = words.filter((w) => !MEMO_DROP.test(w) && !payWords.includes(w));
  const moneyMemo = memoWords.join(' ');

  if (!vals.length) {
    if (!words.length) return unknown(base, '빈 기록이에요');
    return unknown(base, '숫자가 없어요');
  }
  if (date.date > ctx.today) return unknown(base, '아직 오지 않은 날이에요');

  // ── 金: 원이 붙은 금액이 있으면 돈 ──
  const bareMoney = !money.length && vals.length === 1 && vals[0].t === 'bare' && !vals[0].dec && vals[0].v >= 100
    && !has(words, WEIGHT_KW) && !has(words, SLEEP_KW) && !has(words, WATER_KW);
  if (money.length || bareMoney) {
    if (money.length > 1) return unknown(base, '금액이 두 개예요');
    const amount = money.length ? money[0].v : (vals[0] as { v: number }).v;
    if (amount > 1e10) return unknown(base, '금액이 너무 커요');
    if (!memoWords.length && !words.length) return { ...base, kind: 'money', type: 'expense', amount, memo: '', category: '기타', check: base.check || '어디에 쓴 돈인지 적어 주세요' };
    const income = (has(words, INCOME_STRONG) || has(words, INCOME_VERB)) && !has(words, EXPENSE_VERB);
    const softIncome = !income && has(words, /^용돈/) && !has(words, EXPENSE_VERB);
    const type: 'expense' | 'income' = income || softIncome ? 'income' : 'expense';
    const memo = moneyMemo.slice(0, 40);
    const cat = moneyCategory(memo || words.join(' '), type, ctx);
    let check = base.check;
    if (softIncome) check ||= '받은 돈으로 봤어요';
    else if (!cat.sure) check ||= '분류를 골라 주세요';
    return { ...base, kind: 'money', type, amount, memo, category: cat.category, ...(cardId && type === 'expense' ? { cardId } : {}), ...(check ? { check } : {}) };
  }

  // ── 體: 근력 운동 (무게나 횟수 + 종목) ──
  const kg = by('kg')[0], liftx = by('liftx')[0], reps = by('reps')[0], sets = by('sets')[0];
  const moveList = [...new Set([...(ctx.moves || []), ...COMMON_MOVES_FALLBACK])].map((name) => ({ name }));
  const exList = ctx.exercises || [];
  const exPick = words.length ? fuzzyPick(words, exList) : { hit: null, ambiguous: [] };
  if (kg || liftx || reps || sets) {
    const movePick = words.length ? fuzzyPick(words, moveList) : { hit: null, ambiguous: [] };
    const weight = liftx ? liftx.kg : kg ? kg.v : null;
    const repN = liftx ? liftx.reps : reps ? reps.v : null;
    // 무게가 없고 체크 운동과 단위가 맞으면 체크 운동으로
    if (weight == null && exPick.hit) {
      const v = valueInUnit(vals, exPick.hit.unit);
      if (v != null && v > 0) return { ...base, kind: 'exercise', exId: exPick.hit.id, name: exPick.hit.name, value: v, unit: exPick.hit.unit };
    }
    if (movePick.hit || (exPick.hit && weight != null)) {
      const move = movePick.hit ? movePick.hit.name : exPick.hit!.name;
      if (repN == null) return unknown(base, '몇 회 했는지 적어 주세요');
      if (repN < 1 || repN > 100) return unknown(base, '횟수는 1~100회로 적어 주세요');
      const w = weight ?? 0;
      if (w < 0 || w > 1000) return unknown(base, '무게가 너무 커요');
      const n = sets ? sets.v : 1;
      if (n < 1 || n > 20) return unknown(base, '세트는 1~20세트로 적어 주세요');
      return { ...base, kind: 'lift', move, kg: Math.round(w * 100) / 100, reps: repN, sets: n };
    }
    if (movePick.ambiguous.length > 1) return unknown(base, `종목을 정해 주세요 (${movePick.ambiguous.slice(0, 3).map((m) => m.name).join(', ')})`);
    // 종목 없이 kg만: 몸무게
    if (kg && vals.length === 1 && (!words.length || has(words, WEIGHT_KW))) {
      if (kg.v < 20 || kg.v > 400) return unknown(base, '체중은 20~400kg로 적어 주세요');
      return { ...base, kind: 'weight', kg: round1(kg.v) };
    }
    if (words.length) return unknown(base, '어떤 운동인지 모르겠어요');
    return unknown(base, '무엇을 적은 건지 모르겠어요');
  }

  // ── 體: 체중 ──
  const bare = by('bare')[0];
  if (has(words, WEIGHT_KW)) {
    const v = bare ? bare.v : null;
    if (v == null || vals.length !== 1) return unknown(base, '체중 숫자를 적어 주세요');
    if (v < 20 || v > 400) return unknown(base, '체중은 20~400kg로 적어 주세요');
    return { ...base, kind: 'weight', kg: round1(v) };
  }

  // ── 體: 물 ──
  const cups = by('cups')[0];
  if (has(words, WATER_KW) || (cups && cups.ml && !words.length)) {
    if (!cups || vals.length !== 1) return unknown(base, '몇 잔인지 적어 주세요');
    const n = cups.ml ? Math.round(cups.v) : cups.v;
    if (n < 1 || n > 40 || Math.round(n) !== n) return unknown(base, '물은 1~40잔으로 적어 주세요');
    return { ...base, kind: 'water', cups: n, ...(cups.ml ? { check: base.check || `250ml를 한 잔으로 셌어요` } : {}) };
  }
  if (cups) return unknown(base, '무엇을 마셨는지 모르겠어요');

  const min = by('min')[0];
  // ── 體: 수면 ──
  if (has(words, SLEEP_KW)) {
    if (!min || vals.length !== 1) return unknown(base, '몇 시간 잤는지 적어 주세요');
    const hours = roundHalf(min.v / 60);
    if (hours < 0.5 || hours > 16) return unknown(base, '잠은 30분~16시간으로 적어 주세요');
    // '어제 잠'은 어젯밤 잠: 깨어난 날(다음 날)에 적는다. 건강 탭의 수면 카드와 같은 기준
    const sleepDate = date.rel != null && date.rel >= 1 ? addDays(date.date, 1) : date.date;
    return { ...base, date: sleepDate, kind: 'sleep', hours, ...(hours * 60 !== min.v ? { check: base.check || '30분 단위로 맞췄어요' } : {}) };
  }

  // ── 體: 체크 운동 (러닝 30분, 플랭크 3분, 걷기 5km) ──
  if (exPick.hit) {
    const v = valueInUnit(vals, exPick.hit.unit);
    if (v != null && v > 0) return { ...base, kind: 'exercise', exId: exPick.hit.id, name: exPick.hit.name, value: v, unit: exPick.hit.unit };
  }

  // 운동 이름인데 내 운동 목록에 없으면: 공부로 잘못 적지 않고 추가하라고 알려 준다
  const exWord = words.find((w) => EXERCISE_KW.test(stripParticle(w)));
  if (exWord && !has(words, STUDY_KW) && (min || by('km').length || by('steps').length)) {
    const name = stripParticle(exWord);
    const last = name.charCodeAt(name.length - 1) - 0xac00;
    const eul = last >= 0 && last < 11172 && last % 28 ? '을' : '를';
    return unknown(base, `건강의 운동 목록에 ${name}${eul} 먼저 넣어 주세요`);
  }

  // ── 智: 공부 ──
  if (min) {
    if (vals.length !== 1 && !by('km').length) return unknown(base, '시간이 두 개예요');
    if (min.v < 1 || min.v > 1440) return unknown(base, '공부 시간은 1분~24시간으로 적어 주세요');
    const pick = words.length ? fuzzyPick(words, ctx.subjects || []) : { hit: null, ambiguous: [] };
    if (pick.hit) {
      const rest = memoWords.filter((w) => keyOf(stripParticle(w)) !== keyOf(pick.hit!.name) && !/^공부/.test(w));
      return { ...base, kind: 'study', minutes: min.v, subjectId: pick.hit.id, subjectName: pick.hit.name, note: rest.join(' ').slice(0, 60) };
    }
    if (pick.ambiguous.length > 1) {
      return { ...base, kind: 'study', minutes: min.v, subjectId: null, subjectName: '', note: memoWords.join(' ').slice(0, 60), check: `과목을 골라 주세요 (${pick.ambiguous.slice(0, 3).map((s) => s.name).join(', ')})` };
    }
    if (has(words, STUDY_KW)) {
      const note = memoWords.filter((w) => !/^공부(함|했어|했음)?$/.test(w)).join(' ').slice(0, 60);
      return { ...base, kind: 'study', minutes: min.v, subjectId: null, subjectName: '', note, check: base.check || '과목 없이 적어요' };
    }
    if (exPick.ambiguous.length > 1) return unknown(base, '어떤 운동인지 정해 주세요');
    if (words.length) return unknown(base, '공부인지 운동인지 모르겠어요');
    return unknown(base, '무엇을 한 시간인지 적어 주세요');
  }

  if (bare) return unknown(base, words.length ? '단위를 적어 주세요 (원, kg, 분)' : '무엇의 숫자인지 모르겠어요');
  return unknown(base, '무엇을 적은 건지 모르겠어요');
}

// ───────── 결제 알림 ─────────

function paymentItem(text: string, ctx: ParseContext, key: string): Item | null {
  const ref = toDate(ctx.today);
  const tx = parsePayment(text, ref);
  if (!tx) return null;
  const memo = (tx.cancel ? `${tx.merchant} 취소` : tx.merchant).trim().slice(0, 40);
  let category: string;
  let sure = true;
  if (tx.cancel) category = '환급';
  else {
    const c = moneyCategory(tx.merchant || memo, tx.type, ctx);
    category = c.category; sure = c.sure;
  }
  let cardId: string | undefined;
  if (tx.type === 'expense' && tx.issuer && ctx.cards?.length) {
    const brand = tx.issuer.replace(/^KB/, '').replace(/^NH/, '');
    const hits = ctx.cards.filter((c) => c.name.includes(brand) || (tx.issuer === 'KB국민' && /KB|국민/i.test(c.name)));
    if (hits.length === 1) cardId = hits[0].id;
  }
  let check: string | undefined;
  if (ctx.hasLedger?.(tx.date, tx.type, tx.amount)) check = '이미 같은 금액이 있어요';
  else if (tx.lastYear) check = '작년 날짜로 봤어요';
  else if (!tx.merchant) check = '가맹점을 적어 주세요';
  else if (!sure) check = '분류를 골라 주세요';
  return {
    key, src: text.replace(/\s+/g, ' ').trim(), date: tx.date,
    kind: 'money', type: tx.type, amount: tx.amount, memo, category, fromMessage: true,
    ...(cardId ? { cardId } : {}),
    ...(check ? { check } : {}),
  };
}

// ───────── 한 줄 전체 ─────────

/** 한 줄(또는 붙여넣은 글)을 기록 목록으로 */
export function parseLine(text: string, ctx: ParseContext): Item[] {
  const input = String(text || '').trim();
  if (!input) return [];
  const seen = new Map<string, number>();
  const keyFor = (src: string) => {
    const n = seen.get(src) || 0;
    seen.set(src, n + 1);
    return `${src}#${n}`;
  };

  // 결제 알림이 섞여 있으면 알림은 알림대로, 나머지는 한 줄로
  if (looksLikePayment(input)) {
    const out: Item[] = [];
    for (const chunk of splitMessages(input)) {
      const pay = looksLikePayment(chunk) ? paymentItem(chunk, ctx, keyFor(chunk.replace(/\s+/g, ' ').trim())) : null;
      if (pay) out.push(pay);
      else out.push(...parsePlain(chunk, ctx, keyFor));
    }
    return out;
  }
  return parsePlain(input, ctx, keyFor);
}

function parsePlain(text: string, ctx: ParseContext, keyFor: (src: string) => string): Item[] {
  const out: Item[] = [];
  const todayTok: DateTok = { date: ctx.today, rel: 0 };
  let sticky: DateTok | null = null;
  splitSegments(text).forEach((seg, si) => {
    const norm = normalize(seg);
    const toks = lex(norm, ctx.today);
    const r = groupTokens(toks, si === 0);
    if (si === 0 && r.sticky) sticky = r.sticky;
    for (const g of r.groups) {
      const d = g.date || sticky || todayTok;
      out.push(resolve(g, d, ctx, keyFor(g.raw.join(' '))));
    }
    // 날짜만 적은 조각 ('어제,')도 버리지 않는다
    if (!r.groups.length && r.sticky && si > 0) out.push(unknown({ key: keyFor(norm), src: norm, date: ctx.today }, '날짜만 있어요'));
  });
  return out;
}

// ───────── 보여 주기 ─────────

const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
const fmtMin = (m: number) => {
  const r = Math.round(m);
  if (r < 60) return `${r}분`;
  const h = Math.floor(r / 60), mm = r % 60;
  return mm ? `${h}시간 ${mm}분` : `${h}시간`;
};
const fmtNum = (v: number) => String(+v.toFixed(2));

/** 칩에 보일 큰 글씨와 작은 글씨 */
export function describe(it: Item): { title: string; sub: string } {
  switch (it.kind) {
    case 'money': return { title: `${it.memo || it.category} ${it.type === 'income' ? '+' : ''}${won(it.amount)}`, sub: it.type === 'income' ? `수입, ${it.category}` : it.category };
    case 'study': return { title: `${it.subjectName || it.note || '공부'} ${fmtMin(it.minutes)}`, sub: it.subjectName ? (it.note ? `공부, ${it.note}` : '공부') : '공부, 과목 없음' };
    case 'weight': return { title: `체중 ${fmtNum(it.kg)}kg`, sub: '몸무게' };
    case 'water': return { title: `물 ${it.cups}잔`, sub: '더하기' };
    case 'sleep': return { title: `잠 ${fmtMin(it.hours * 60)}`, sub: '수면' };
    case 'lift': return { title: `${it.move} ${it.kg ? `${fmtNum(it.kg)}kg ` : ''}${it.reps}회${it.sets > 1 ? ` ${it.sets}세트` : ''}`, sub: it.kg ? '근력 운동' : '근력 운동, 맨몸' };
    case 'exercise': return { title: `${it.name} ${fmtNum(it.value)}${it.unit}`, sub: '오늘 운동' };
    default: return { title: it.src, sub: it.reason };
  }
}
