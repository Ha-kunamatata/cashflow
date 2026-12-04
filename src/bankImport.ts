// ════════════════════════════════════════════════════════
// bankImport.ts — 은행, 카드 거래내역 파일과 결제 문자를 읽어 가계부 항목으로 바꾼다
//  1) 파일 읽기: CSV(UTF-8, EUC-KR), 은행이 주는 HTML 형식 .xls, .xlsx
//  2) 머리줄 찾기: 날짜, 입금, 출금, 금액, 잔액, 내용 열을 자동으로 찾는다
//  3) 분류: 사용자가 고친 규칙 → 예전 기록 → 가맹점 키워드 순서로 정한다
//  4) 중복 표시, 고정 지출 후보 찾기
// 브라우저와 Node(테스트) 양쪽에서 돌도록 DOM 없이 작성했다.
// ════════════════════════════════════════════════════════
import type { EntryType, LedgerData, Entry } from './types';
import { normalizeCategoryName } from './categoryNames';

export interface BankTx {
  date: string; // YYYY-MM-DD
  time: string; // HH:MM 또는 ''
  type: EntryType;
  amount: number;
  desc: string;
  balance: number | null;
  order: number; // 파일 안에서의 순서 (같은 날 정렬용)
}

export interface ImportRow extends BankTx {
  key: string; // 분류 학습용 가맹점 키
  category: string;
  catSource: 'rule' | 'history' | 'keyword' | 'default';
  duplicate: boolean;
  include: boolean;
  note: string; // 사용자에게 보여 줄 짧은 설명 (예: 카드 대금)
}

export interface RecurringSuggestion {
  key: string;
  name: string;
  type: EntryType;
  category: string;
  amount: number;
  day: number;
  months: number;
}

export interface ImportPlan {
  rows: ImportRow[];
  from: string;
  to: string;
  latestBalance: number | null;
  recurring: RecurringSuggestion[];
}

// ── 1. 파일 읽기 ─────────────────────────────────────

export class ImportError extends Error {}

/** 파일 바이트를 표(행 배열)로 바꾼다 */
export async function bytesToRows(bytes: Uint8Array, fileName = '', password?: string): Promise<string[][]> {
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04) {
    return xlsxToRows(bytes);
  }
  if (bytes.length >= 4 && bytes[0] === 0xd0 && bytes[1] === 0xcf && bytes[2] === 0x11 && bytes[3] === 0xe0) {
    throw new ImportError('예전 엑셀 형식(.xls)이에요. 엑셀에서 "다른 이름으로 저장"으로 .xlsx 또는 .csv로 바꿔 올려 주세요.');
  }
  if (/\.pdf$/i.test(fileName) || (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46)) {
    // pdf.js는 무거워서 PDF를 고를 때만 불러온다
    const { pdfToRows } = await import('./pdfRows');
    return pdfToRows(bytes, password);
  }
  const text = decodeText(bytes);
  if (/<table[\s>]/i.test(text)) return htmlToRows(text);
  return csvToRows(text);
}

/** UTF-8로 읽어 보고 깨지면 EUC-KR로 읽는다 */
export function decodeText(bytes: Uint8Array): string {
  let start = 0;
  if (bytes[0] === 0xef && bytes[1] === 0xbb && bytes[2] === 0xbf) start = 3;
  const body = bytes.subarray(start);
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(body);
  } catch {
    try {
      return new TextDecoder('euc-kr').decode(body);
    } catch {
      return new TextDecoder('utf-8').decode(body);
    }
  }
}

export function csvToRows(text: string): string[][] {
  const firstLines = text.split(/\r?\n/).slice(0, 20).join('\n');
  const count = (ch: string) => firstLines.split(ch).length;
  const delim = count('\t') > count(',') && count('\t') > count(';') ? '\t' : count(';') > count(',') ? ';' : ',';
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
      } else cell += ch;
      continue;
    }
    if (ch === '"' && cell === '') quoted = true;
    else if (ch === delim) { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.map((r) => r.map((c) => c.trim())).filter((r) => r.some((c) => c !== ''));
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
function decodeEntities(s: string): string {
  return s.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) => {
    if (e[0] === '#') {
      const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return Number.isFinite(n) ? String.fromCodePoint(n) : m;
    }
    return ENTITIES[e.toLowerCase()] ?? m;
  });
}

export function htmlToRows(html: string): string[][] {
  const rows: string[][] = [];
  const trRe = /<tr[\s>][\s\S]*?<\/tr>/gi;
  for (const tr of html.match(trRe) || []) {
    const cells: string[] = [];
    const tdRe = /<t[dh]([^>]*)>([\s\S]*?)<\/t[dh]>/gi;
    let m: RegExpExecArray | null;
    while ((m = tdRe.exec(tr))) {
      const text = decodeEntities(m[2].replace(/<br\s*\/?>/gi, ' ').replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      cells.push(text);
      const span = /colspan\s*=\s*["']?(\d+)/i.exec(m[1]);
      for (let k = 1; span && k < Math.min(+span[1], 30); k++) cells.push('');
    }
    if (cells.some((c) => c !== '')) rows.push(cells);
  }
  return rows;
}

// ── xlsx (zip 안의 XML) ──

async function inflateRaw(data: Uint8Array): Promise<Uint8Array> {
  const DS = (globalThis as unknown as { DecompressionStream?: new (f: string) => TransformStream }).DecompressionStream;
  if (!DS) throw new ImportError('이 브라우저에서는 엑셀 파일을 읽을 수 없어요. CSV로 올려 주세요.');
  const stream = new Blob([data as BlobPart]).stream().pipeThrough(new DS('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function unzip(bytes: Uint8Array): Promise<Map<string, Uint8Array>> {
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for (let i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (dv.getUint32(i, true) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw new ImportError('엑셀 파일을 열 수 없어요. 파일이 손상됐을 수 있어요.');
  const count = dv.getUint16(eocd + 10, true);
  let p = dv.getUint32(eocd + 16, true);
  const out = new Map<string, Uint8Array>();
  const dec = new TextDecoder();
  for (let n = 0; n < count; n++) {
    if (dv.getUint32(p, true) !== 0x02014b50) break;
    const method = dv.getUint16(p + 10, true);
    const csize = dv.getUint32(p + 20, true);
    const nameLen = dv.getUint16(p + 28, true);
    const extraLen = dv.getUint16(p + 30, true);
    const commentLen = dv.getUint16(p + 32, true);
    const local = dv.getUint32(p + 42, true);
    const name = dec.decode(bytes.subarray(p + 46, p + 46 + nameLen));
    p += 46 + nameLen + extraLen + commentLen;
    if (!/\.(xml|rels)$/i.test(name)) continue;
    const lNameLen = dv.getUint16(local + 26, true);
    const lExtraLen = dv.getUint16(local + 28, true);
    const start = local + 30 + lNameLen + lExtraLen;
    const raw = bytes.subarray(start, start + csize);
    if (method === 0) out.set(name, raw);
    else if (method === 8) out.set(name, await inflateRaw(raw));
  }
  return out;
}

function xmlText(s: string): string {
  return decodeEntities(s.replace(/<rPh[\s\S]*?<\/rPh>/g, '').replace(/<[^>]+>/g, ''));
}

function colIndex(ref: string): number {
  const letters = /^[A-Z]+/i.exec(ref)?.[0].toUpperCase() || 'A';
  let n = 0;
  for (const ch of letters) n = n * 26 + (ch.charCodeAt(0) - 64);
  return n - 1;
}

export async function xlsxToRows(bytes: Uint8Array): Promise<string[][]> {
  const files = await unzip(bytes);
  const dec = new TextDecoder();
  const get = (name: string) => { const f = files.get(name); return f ? dec.decode(f) : ''; };

  const shared: string[] = [];
  for (const si of get('xl/sharedStrings.xml').match(/<si>[\s\S]*?<\/si>/g) || []) shared.push(xmlText(si));

  // 첫 번째 시트 파일 찾기
  let sheetPath = '';
  const wb = get('xl/workbook.xml');
  const firstRid = /<sheet\b[^>]*r:id="([^"]+)"/.exec(wb)?.[1];
  if (firstRid) {
    const rels = get('xl/_rels/workbook.xml.rels');
    const relRe = new RegExp(`<Relationship\\b[^>]*Id="${firstRid}"[^>]*>`);
    const target = /Target="([^"]+)"/.exec(relRe.exec(rels)?.[0] || '')?.[1];
    if (target) sheetPath = target.startsWith('/') ? target.slice(1) : `xl/${target.replace(/^\.\//, '')}`;
  }
  if (!files.has(sheetPath)) sheetPath = [...files.keys()].filter((k) => /^xl\/worksheets\/sheet\d*\.xml$/.test(k)).sort()[0] || '';
  const sheet = get(sheetPath);
  if (!sheet) throw new ImportError('엑셀 시트를 찾지 못했어요.');

  const rows: string[][] = [];
  for (const rowXml of sheet.match(/<row\b[\s\S]*?<\/row>/g) || []) {
    const row: string[] = [];
    const cRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
    let m: RegExpExecArray | null;
    let auto = 0;
    while ((m = cRe.exec(rowXml))) {
      const attrs = m[1];
      const inner = m[2] || '';
      const ref = /\br="([A-Z]+\d+)"/.exec(attrs)?.[1];
      const idx = ref ? colIndex(ref) : auto;
      auto = idx + 1;
      const t = /\bt="([^"]+)"/.exec(attrs)?.[1];
      let v = '';
      if (t === 'inlineStr') v = xmlText(/<is>([\s\S]*?)<\/is>/.exec(inner)?.[1] || '');
      else {
        const raw = /<v>([\s\S]*?)<\/v>/.exec(inner)?.[1] ?? '';
        v = t === 's' ? shared[+raw] ?? '' : decodeEntities(raw);
      }
      while (row.length < idx) row.push('');
      row[idx] = v.trim();
    }
    if (row.some((c) => c !== '')) rows.push(row);
  }
  return rows;
}

// ── 2. 열 찾기와 값 읽기 ─────────────────────────────

interface ColumnMap {
  header: number;
  date: number;
  time: number;
  out: number;
  in: number;
  amount: number;
  kind: number;
  balance: number;
  desc: number[];
}

const H = (s: string) => s.replace(/[\s_()[\]]/g, '');

const RE_DATE = /^(거래일시|거래일자|거래일|일자|날짜|일시|이용일시|이용일자|이용일|승인일시|승인일자|승인일|사용일시|사용일자|사용일|매출일|거래날짜|date)$/i;
const RE_TIME = /^(시간|거래시간|이용시간|승인시간|사용시간|time)$/i;
const RE_BAL = /(잔액|잔고|balance)/i;
const RE_OUT = /(출금|찾으신|지급|인출|이용금액|승인금액|사용금액|결제금액|매출금액|청구금액|withdraw)/i;
const RE_IN = /(입금|맡기신|받은금액|deposit)/i;
const RE_AMT = /(금액|amount)/i;
const RE_KIND = /^(구분|거래구분|입출금구분|입출구분|입출금|거래유형|유형|type)$/i;
const GENERIC_DESC = /^(카드대금|카드결제|체크카드|체크|신용카드|카드|자동이체|이체|타행이체|당행이체|인터넷뱅킹|인터넷|모바일|모바일뱅킹|스마트폰|스마트뱅킹|폰뱅킹|오픈뱅킹|펌뱅킹|CMS|FBS|대체|입금|출금|송금|전자금융|타행|당행|지급|ATM|CD)$/i;
const DESC_PRIORITY = [
  /(가맹점|이용처|사용처|이용가맹점|상호)/, /(거래처|상대|받는분|보낸분|입금자|예금주|의뢰인|수취인)/,
  /(내용|거래내용|기재내용|통장표시|표시내용|적요|description|memo)/i, /(메모|비고)/,
];

export function detectColumns(rows: string[][]): ColumnMap | null {
  for (let r = 0; r < Math.min(rows.length, 40); r++) {
    const hs = rows[r].map(H);
    const date = hs.findIndex((h) => RE_DATE.test(h));
    if (date < 0) continue;
    const used = new Set([date]);
    const find = (re: RegExp, skip?: RegExp) => {
      const i = hs.findIndex((h, k) => !used.has(k) && re.test(h) && !(skip && skip.test(h)));
      if (i >= 0) used.add(i);
      return i;
    };
    const balance = find(RE_BAL);
    const out = find(RE_OUT, /(취소|수수료|할인|포인트)/);
    const inn = find(RE_IN, /(입금자|은행)/);
    const amount = out < 0 && inn < 0 ? find(RE_AMT, /(수수료|할인|포인트|외화)/) : -1;
    if (out < 0 && inn < 0 && amount < 0) continue;
    const time = find(RE_TIME);
    const kind = find(RE_KIND);
    const desc: number[] = [];
    for (const re of DESC_PRIORITY) {
      hs.forEach((h, k) => { if (!used.has(k) && re.test(h)) { desc.push(k); used.add(k); } });
    }
    return { header: r, date, time, out, in: inn, amount, kind, balance, desc };
  }
  return null;
}

/** '12,500원', '(3,000)', '-5,000', '₩ 1,000' 같은 값을 숫자로 */
export function parseAmount(v: string | undefined): number {
  if (!v) return 0;
  let s = String(v).replace(/[,\s원₩￦]|KRW/gi, '');
  let neg = false;
  if (/^\(.*\)$/.test(s)) { neg = true; s = s.slice(1, -1); }
  if (s.startsWith('-')) { neg = true; s = s.slice(1); } else if (s.startsWith('+')) s = s.slice(1);
  const n = Number(s);
  if (!Number.isFinite(n)) return 0;
  return Math.round(neg ? -n : n);
}

const p2 = (n: number) => String(n).padStart(2, '0');

/** 여러 날짜 표기를 YYYY-MM-DD와 HH:MM으로 */
export function parseDateTime(v: string, refYear = new Date().getFullYear()): { date: string; time: string; noYear?: boolean } | null {
  const s = String(v || '').trim();
  if (!s) return null;
  // 엑셀 일련번호 (예: 46000.5)
  if (/^\d{5}(\.\d+)?$/.test(s)) {
    const serial = Number(s);
    if (serial > 30000 && serial < 80000) {
      const ms = Math.round((serial - 25569) * 86400 * 1000);
      const d = new Date(ms);
      const time = serial % 1 ? `${p2(d.getUTCHours())}:${p2(d.getUTCMinutes())}` : '';
      return { date: `${d.getUTCFullYear()}-${p2(d.getUTCMonth() + 1)}-${p2(d.getUTCDate())}`, time };
    }
  }
  let y: number, mo: number, d: number;
  let rest = '';
  let noYear = false;
  let m = /^(\d{4})\s*[-./년]\s*(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?(.*)$/.exec(s);
  if (m) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4]; }
  else if ((m = /^(\d{4})(\d{2})(\d{2})(.*)$/.exec(s))) { y = +m[1]; mo = +m[2]; d = +m[3]; rest = m[4]; }
  else if ((m = /^(\d{2})[-./](\d{1,2})[-./](\d{1,2})(.*)$/.exec(s))) { y = 2000 + +m[1]; mo = +m[2]; d = +m[3]; rest = m[4]; }
  else if ((m = /^(\d{1,2})\s*[-./월]\s*(\d{1,2})\s*일?(.*)$/.exec(s))) { y = refYear; mo = +m[1]; d = +m[2]; rest = m[3]; noYear = true; }
  else return null;
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || y < 1990 || y > 2100) return null;
  const tm = /(\d{1,2}):(\d{2})/.exec(rest);
  return { date: `${y}-${p2(mo)}-${p2(d)}`, time: tm ? `${p2(+tm[1])}:${tm[2]}` : '', ...(noYear ? { noYear } : {}) };
}

/** 표 → 거래 목록 */
export function rowsToTransactions(rows: string[][], refDate = new Date()): BankTx[] {
  const cols = detectColumns(rows);
  if (!cols) throw new ImportError('거래내역 표를 찾지 못했어요. 날짜와 금액 열이 있는 파일인지 확인해 주세요.');
  const txs: BankTx[] = [];
  const refYear = refDate.getFullYear();
  const todayKey = `${refYear}-${p2(refDate.getMonth() + 1)}-${p2(refDate.getDate())}`;
  for (let r = cols.header + 1; r < rows.length; r++) {
    const row = rows[r];
    const dt = parseDateTime(row[cols.date] || '', refYear);
    if (!dt) continue;
    if (cols.time >= 0 && !dt.time) {
      const tm = /(\d{1,2}):(\d{2})/.exec(row[cols.time] || '');
      if (tm) dt.time = `${p2(+tm[1])}:${tm[2]}`;
    }
    let type: EntryType;
    let amount: number;
    const kind = cols.kind >= 0 ? row[cols.kind] || '' : '';
    if (cols.out >= 0 || cols.in >= 0) {
      const o = cols.out >= 0 ? parseAmount(row[cols.out]) : 0;
      const i = cols.in >= 0 ? parseAmount(row[cols.in]) : 0;
      if (o && !i) { type = o > 0 ? 'expense' : 'income'; amount = Math.abs(o); }
      else if (i && !o) { type = i > 0 ? 'income' : 'expense'; amount = Math.abs(i); }
      else continue;
    } else {
      const a = parseAmount(row[cols.amount]);
      if (!a) continue;
      if (/입금|수입|받|환불|취소/.test(kind)) type = 'income';
      else if (/출금|지출|결제|승인|지급|이체|사용/.test(kind)) type = 'expense';
      else type = a < 0 ? 'expense' : 'income';
      amount = Math.abs(a);
      // 카드 명세서처럼 금액만 있고 구분이 없으면 양수도 지출이다
      if (!kind && a > 0 && cols.in < 0 && /이용|승인|사용|결제|매출/.test(H(rows[cols.header][cols.amount] || ''))) type = 'expense';
    }
    const descParts: string[] = [];
    for (const k of cols.desc) {
      const t = (row[k] || '').trim();
      if (t && t !== '-' && !descParts.includes(t) && !/^\d[\d\s-]*$/.test(t)) descParts.push(t);
    }
    // '체크카드', '자동이체' 같은 거래 방식 단어는 다른 설명이 있으면 뺀다
    const meaningful = descParts.filter((t) => !GENERIC_DESC.test(t.replace(/\s/g, '')));
    const parts = meaningful.length ? meaningful : descParts;
    const desc = parts.slice(0, 2).join(' ') || kind || (type === 'income' ? '입금' : '출금');
    const balance = cols.balance >= 0 && row[cols.balance] ? parseAmount(row[cols.balance]) : null;
    // 연도가 없는 날짜(카드 명세서 'MM.DD')가 미래로 가면 작년 것이다
    let date = dt.date;
    if (dt.noYear && date > todayKey) date = `${+date.slice(0, 4) - 1}${date.slice(4)}`;
    txs.push({ date, time: dt.time, type, amount, desc, balance, order: r });
  }
  if (!txs.length) throw new ImportError('읽을 수 있는 거래가 없어요. 기간을 넓혀 다시 내려받아 보세요.');
  return txs;
}

// ── 3. 결제 문자, 알림 붙여넣기 ──────────────────────

/** 카드 승인 문자, 은행 입출금 알림, '스타벅스 5600' 같은 줄을 거래로 */
export function parseMessages(text: string, refDate = new Date()): BankTx[] {
  const refYear = refDate.getFullYear();
  const todayKey = `${refYear}-${p2(refDate.getMonth() + 1)}-${p2(refDate.getDate())}`;
  const chunks = text
    .replace(/\r/g, '')
    .split(/\n\s*\n|(?=\[Web발신\])|(?=\[국외발신\])/)
    .flatMap((c) => {
      // 한 덩어리에 금액이 여러 개 있고 줄마다 금액이 있으면 줄 단위로 나눈다
      const lines = c.split('\n').filter((l) => l.trim());
      const withAmt = lines.filter((l) => /\d[\d,]*\s*원|\s[\d,]{3,}\s*$/.test(l));
      return withAmt.length > 1 && withAmt.length === lines.length ? lines : [c];
    })
    .map((c) => c.trim())
    .filter(Boolean);

  const out: BankTx[] = [];
  chunks.forEach((c, order) => {
    const flat = c.replace(/\[(Web|국외)발신\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (/누적\s*[\d,]+원?$/.test(flat) && !/승인|결제|사용|출금|입금/.test(flat)) return;
    // 금액: '원'이 붙은 첫 숫자 (잔액, 누적은 건너뜀)
    let amount = 0;
    const amtRe = /(잔액|누적|한도|잔여)?\s*([\d,]{1,15})\s*원/g;
    let m: RegExpExecArray | null;
    while ((m = amtRe.exec(flat))) {
      if (m[1]) continue;
      amount = parseAmount(m[2]);
      if (amount) break;
    }
    let simple = false;
    if (!amount) {
      const sm = /^(.+?)\s+([\d,]{3,})$/.exec(flat);
      if (!sm) return;
      amount = parseAmount(sm[2]);
      simple = true;
    }
    if (!amount) return;
    const cancel = /취소|환불/.test(flat);
    const income = /입금|받으|들어|급여|이자/.test(flat) && !/출금|승인|결제/.test(flat);
    const type: EntryType = cancel || income ? 'income' : 'expense';

    let date = todayKey;
    let time = '';
    const dm = /(?:(\d{4})[./-])?(\d{1,2})[./-](\d{1,2})(?!\d)(?:\s*(\d{1,2}):(\d{2}))?/.exec(flat.replace(/[\d,]+\s*원/g, ' '));
    if (dm && +dm[2] >= 1 && +dm[2] <= 12 && +dm[3] >= 1 && +dm[3] <= 31) {
      const y = dm[1] ? +dm[1] : refYear;
      date = `${y}-${p2(+dm[2])}-${p2(+dm[3])}`;
      if (!dm[1] && date > todayKey) date = `${y - 1}-${p2(+dm[2])}-${p2(+dm[3])}`;
      if (dm[4]) time = `${p2(+dm[4])}:${dm[5]}`;
    }

    let desc = '';
    if (simple) desc = flat.replace(/\s+[\d,]{3,}$/, '');
    else {
      const cleaned = flat
        .replace(/(잔액|누적|한도|잔여)\s*[\d,]+\s*원?/g, ' ')
        .replace(/[\d,]+\s*원/g, ' ')
        .replace(/(\d{4}[./-])?\d{1,2}[./-]\d{1,2}(\s*\d{1,2}:\d{2})?/g, ' ')
        .replace(/\S*\*\S*/g, ' ')
        .replace(/\([^)]*\)/g, ' ')
        .replace(/[A-Za-z가-힣]*(카드|은행|뱅크|페이)(?=[\s\d*(]|$)/g, ' ')
        .replace(/(체크|신용)?\s*(승인|결제|사용|출금|입금|취소|일시불|할부|\d+개월)/g, ' ')
        .replace(/[[\]|:,]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
      const tokens = cleaned.split(' ').filter((t) => t.length > 1 && !/^\d+$/.test(t));
      desc = tokens.slice(-2).join(' ') || (type === 'income' ? '입금' : '결제');
    }
    out.push({ date, time, type, amount, desc: desc.slice(0, 40), balance: null, order });
  });
  return out;
}

// ── 4. 분류 ─────────────────────────────────────────

/** 가맹점 이름을 비교용 키로 ('스타벅스 강남역점' → '스타벅스') */
export function merchantKey(desc: string): string {
  let s = String(desc || '').toUpperCase();
  s = s.replace(/\(주\)|㈜|주식회사|\(유\)|유한회사/g, '');
  s = s.replace(/[^0-9A-Z가-힣]+/g, ' ').trim();
  const parts = s.split(' ').filter(Boolean);
  // 지점명 떼기: 마지막 단어가 '점', '지점', '역점' 으로 끝나면 제외
  if (parts.length > 1 && /(점|지점|센터|역)$/.test(parts[parts.length - 1])) parts.pop();
  let key = parts.join('');
  if (parts.length === 1) key = key.replace(/([가-힣]{2,})(본점|지점|[가-힣]{1,4}점)$/, '$1');
  return key.replace(/\d{3,}$/, '').slice(0, 24);
}

const KEYWORDS: [RegExp, string][] = [
  [/배달의민족|배민|요기요|쿠팡이츠|땡겨요|위메프오/, '배달'],
  [/스타벅스|STARBUCKS|투썸|이디야|메가MGC|메가커피|컴포즈|빽다방|할리스|폴바셋|커피|카페|CAFE|COFFEE|블루보틀|파스쿠찌|공차|파리바게|뚜레쥬르|베이커리|던킨|배스킨|설빙/, '카페'],
  [/이마트24|GS25|지에스25|CU|씨유|세븐일레븐|미니스톱|편의점/, '식료품'],
  [/이마트|홈플러스|롯데마트|코스트코|트레이더스|하나로|더프레시|노브랜드|마트|정육|컬리|쿠팡프레시|오아시스|농협|축협|청과|반찬/, '식료품'],
  [/주점|호프|포차|이자카야|와인|맥주|BAR|펍|PUB/, '술'],
  [/맥도날드|버거킹|롯데리아|KFC|맘스터치|서브웨이|김밥|치킨|피자|국밥|분식|도미노|BHC|BBQ|교촌|굽네|아웃백|빕스|식당|한식|중식|일식|양식|고기|횟집|족발|보쌈|떡볶이|본죽|냉면|칼국수|짬뽕|반점|스시|초밥|라멘|쌀국수|샐러드|버거|돈까스|갈비|삼겹|푸드|FOOD|레스토랑|뷔페|도시락|한솥/, '외식'],
  [/택시|카카오T|카카오모빌리티|우티|UTAXI|타다|아이엠택시/, '택시'],
  [/대한항공|아시아나|제주항공|진에어|티웨이|에어부산|에어서울|코레일|KTX|SRT|에스알|고속버스|시외버스|항공/, '항공, 기차'],
  [/교통|티머니|T-MONEY|캐시비|지하철|버스|따릉이|킥보드|씽씽|지쿠/, '대중교통'],
  [/주유|SK에너지|GS칼텍스|S-OIL|에쓰오일|오일뱅크|알뜰주유|충전소|OIL/, '주유'],
  [/주차|파킹|PARKING|하이패스|도로공사|통행료/, '주차'],
  [/넷플릭스|NETFLIX|유튜브|YOUTUBE|웨이브|티빙|TVING|디즈니|쿠팡플레이|왓챠|멜론|지니뮤직|스포티파이|SPOTIFY|애플뮤직|APPLE\.COM|ICLOUD|CHATGPT|OPENAI|NOTION|네이버플러스|와우멤버십|구독|멤버십/, '구독'],
  [/교보문고|영풍문고|알라딘|YES24|예스24|리디|밀리의서재|서점|문고/, '도서'],
  [/하이마트|전자랜드|삼성전자|LG전자|애플스토어|APPLE STORE|이케아|IKEA|한샘|오늘의집|가구/, '가전, 가구'],
  [/다이소|생활용품|모던하우스|자주|JAJU/, '생활용품'],
  [/유니클로|UNIQLO|자라|ZARA|H&M|탑텐|스파오|나이키|NIKE|아디다스|ADIDAS|무신사|29CM|에이블리|지그재그|신발|의류/, '의류, 잡화'],
  [/올리브영|아리따움|시코르|미용실|헤어|HAIR|네일|바버|왁싱|피부관리/, '미용, 뷰티'],
  [/동물병원|펫|PET|애견|고양이|반려/, '반려동물'],
  [/약국/, '약국'],
  [/병원|의원|치과|한의원|클리닉|정형외과|내과|피부과|안과|소아과|이비인후과|산부인과|의료|검진/, '병원'],
  [/헬스|피트니스|FITNESS|필라테스|요가|크로스핏|클라이밍|수영|GYM|체육관|골프/, '운동, 헬스'],
  [/한국전력|한전|전기요금|도시가스|가스공사|가스요금|수도|상하수도|지역난방|난방공사/, '공과금'],
  [/관리비|아파트/, '관리비'],
  [/SKT|SK텔레콤|KT\b|케이티|LGU|LG유플러스|유플러스|알뜰폰|헬로모바일|통신|인터넷|SK브로드밴드|브로드밴드|모바일/, '인터넷, 통신'],
  [/국세|지방세|세무서|자동차세|재산세|과태료|범칙금|홈택스|위택스|세금/, '세금'],
  [/보험|생명|화재|손해|메리츠|라이나|AIA|처브/, '보험'],
  [/적금|예금|증권|투자|청약|ISA|연금|펀드|키움|미래에셋|토스증권|저축/, '저축, 투자'],
  [/호텔|HOTEL|모텔|숙박|에어비앤비|AIRBNB|야놀자|여기어때|아고다|AGODA|부킹닷컴|BOOKING|트립닷컴|리조트|펜션|면세/, '여행'],
  [/CGV|메가박스|롯데시네마|영화|인터파크|티켓|공연|전시|미술관|박물관|노래방|코인노래|볼링|PC방|피씨방/, '문화, 공연'],
  [/스팀|STEAM|넥슨|넷마블|엔씨|NCSOFT|GOOGLE ?PLAY|구글플레이|앱스토어|APP ?STORE|닌텐도|NINTENDO|PLAYSTATION|게임/, '게임, 앱'],
  [/축의|조의|부의|경조/, '경조사'],
  [/선물하기|기프티콘|기프트|GIFT|꽃집|플라워/, '선물'],
  [/쿠팡|COUPANG|네이버페이|NAVERPAY|11번가|G마켓|지마켓|옥션|SSG|위메프|티몬|알리익스프레스|ALIEXPRESS|테무|TEMU|롯데온|AMAZON|아마존|백화점|아울렛|쇼핑|SHOP|스토어/, '쇼핑'],
];

const CARD_PAYMENT = /(신한|삼성|현대|국민|KB|롯데|하나|우리|BC|비씨|NH|농협|씨티)\s*카드|카드\s*(대금|결제)/i;
const TRANSFER = /이체|송금|토스|TOSS|카카오페이|오픈뱅킹|타행|당행|자동이체/i;

const INCOME_KEYWORDS: [RegExp, string][] = [
  [/급여|월급|상여|보너스|SALARY|PAYROLL|성과급/i, '월급'],
  [/이자|결산/, '이자'],
  [/환급|환불|취소|캐시백|CASHBACK/i, '환급'],
  [/배당|매도|투자/, '투자수익'],
  [/용돈/, '용돈'],
];

export interface ClassifyContext {
  rules: Record<string, string>; // merchantKey → category (type 접두: 'expense:키')
  history: Map<string, string>; // 'type:key' → 가장 많이 쓴 카테고리
}

/** 이미 있는 가계부 기록에서 '가맹점 → 카테고리' 습관을 배운다 */
export function learnHistory(ledger: LedgerData): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const items of Object.values(ledger || {})) {
    for (const it of items || []) {
      const key = merchantKey(it.memo || '');
      if (key.length < 2 || !it.category) continue;
      const k = `${it.type}:${key}`;
      if (!counts.has(k)) counts.set(k, new Map());
      const m = counts.get(k)!;
      const cat = normalizeCategoryName(it.category);
      m.set(cat, (m.get(cat) || 0) + 1);
    }
  }
  const out = new Map<string, string>();
  for (const [k, m] of counts) out.set(k, [...m.entries()].sort((a, b) => b[1] - a[1])[0][0]);
  return out;
}

export function classify(
  desc: string,
  type: EntryType,
  ctx: ClassifyContext,
): { category: string; source: ImportRow['catSource']; note: string } {
  const key = merchantKey(desc);
  const ruleKey = `${type}:${key}`;
  if (ctx.rules[ruleKey]) return { category: normalizeCategoryName(ctx.rules[ruleKey]), source: 'rule', note: '' };
  // 가맹점 키가 규칙 키를 포함하는 경우 (스타벅스 → 스타벅스강남)
  let best = '';
  for (const k of Object.keys(ctx.rules)) {
    if (!k.startsWith(`${type}:`)) continue;
    const rk = k.slice(type.length + 1);
    if (rk.length >= 2 && key.includes(rk) && rk.length > best.length) best = rk;
  }
  if (best) return { category: normalizeCategoryName(ctx.rules[`${type}:${best}`]), source: 'rule', note: '' };
  const hist = ctx.history.get(ruleKey);
  if (hist) return { category: normalizeCategoryName(hist), source: 'history', note: '' };

  const upper = String(desc || '').toUpperCase();
  if (type === 'income') {
    for (const [re, cat] of INCOME_KEYWORDS) if (re.test(upper)) return { category: cat, source: 'keyword', note: '' };
    return { category: '기타수입', source: 'default', note: '' };
  }
  if (CARD_PAYMENT.test(upper)) return { category: '이체', source: 'keyword', note: '카드 대금' };
  if (/ATM|CD출금|현금/.test(upper)) return { category: '기타', source: 'keyword', note: '현금 인출' };
  for (const [re, cat] of KEYWORDS) if (re.test(upper)) return { category: cat, source: 'keyword', note: '' };
  if (TRANSFER.test(upper)) return { category: '이체', source: 'keyword', note: '' };
  // 사람 이름처럼 보이는 2~4글자 한글이면 이체로 본다
  if (/^[가-힣]{2,4}$/.test(String(desc).trim())) return { category: '이체', source: 'keyword', note: '' };
  return { category: '기타', source: 'default', note: '' };
}

// ── 5. 계획 만들기 (중복, 고정 지출 후보, 잔액) ──────

export function buildImportPlan(
  txs: BankTx[],
  opts: { ledger: LedgerData; rules: Record<string, string>; entries: Entry[] },
): ImportPlan {
  const ctx: ClassifyContext = { rules: opts.rules || {}, history: learnHistory(opts.ledger) };

  // 이미 있는 기록과 겹치는지: 날짜, 종류, 금액이 같은 기록 수만큼 중복으로 본다
  const existing = new Map<string, number>();
  for (const [dk, items] of Object.entries(opts.ledger || {})) {
    for (const it of items || []) {
      const k = `${dk}|${it.type}|${it.amount}`;
      existing.set(k, (existing.get(k) || 0) + 1);
    }
  }

  const sorted = [...txs].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || 0);
  // 같은 시각이면 파일 순서: 최신순 파일이면 뒤쪽이 먼저
  const descending = txs.length > 1 && txs[0].date > txs[txs.length - 1].date;
  sorted.sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time) || (descending ? b.order - a.order : a.order - b.order));

  const rows: ImportRow[] = sorted.map((t) => {
    const c = classify(t.desc, t.type, ctx);
    const k = `${t.date}|${t.type}|${t.amount}`;
    const left = existing.get(k) || 0;
    const duplicate = left > 0;
    if (duplicate) existing.set(k, left - 1);
    return {
      ...t,
      key: merchantKey(t.desc),
      category: c.category,
      catSource: c.source,
      duplicate,
      include: !duplicate,
      note: duplicate ? '이미 기록됨' : c.note,
    };
  });

  const withBal = sorted.filter((t) => t.balance != null);
  const latestBalance = withBal.length ? withBal[withBal.length - 1].balance : null;

  return {
    rows,
    from: rows[0]?.date || '',
    to: rows[rows.length - 1]?.date || '',
    latestBalance,
    recurring: findRecurring(rows, opts.entries || []),
  };
}

/** 두 달 이상, 비슷한 날짜에, 비슷한 금액으로 나간(들어온) 항목 */
export function findRecurring(rows: ImportRow[], entries: Entry[]): RecurringSuggestion[] {
  const groups = new Map<string, ImportRow[]>();
  for (const r of rows) {
    if (r.key.length < 2 || r.note === '현금 인출') continue;
    const k = `${r.type}:${r.key}`;
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(r);
  }
  const out: RecurringSuggestion[] = [];
  for (const [k, list] of groups) {
    const months = new Set(list.map((r) => r.date.slice(0, 7)));
    if (months.size < 2) continue;
    // 한 달에 여러 번이면 고정 항목이 아니다 (카페 등)
    if (list.length > months.size * 1.5) continue;
    const amounts = list.map((r) => r.amount).sort((a, b) => a - b);
    const median = amounts[Math.floor(amounts.length / 2)];
    if (amounts.some((a) => Math.abs(a - median) > Math.max(median * 0.15, 1000))) continue;
    const days = list.map((r) => +r.date.slice(8, 10));
    const minD = Math.min(...days);
    const maxD = Math.max(...days);
    if (maxD - minD > 5 && !(minD <= 3 && maxD >= 27)) continue;
    const latest = list[list.length - 1];
    const type = latest.type;
    const already = entries.some((e) =>
      e.type === type && e.repeat === '매월' &&
      (merchantKey(e.name) === latest.key || (Math.abs(e.amount - latest.amount) <= latest.amount * 0.05 && Math.abs((e.day || 0) - +latest.date.slice(8, 10)) <= 3)),
    );
    if (already) continue;
    const dayCount = new Map<number, number>();
    days.forEach((d) => dayCount.set(d, (dayCount.get(d) || 0) + 1));
    const day = [...dayCount.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0][0];
    out.push({
      key: k,
      name: latest.desc.slice(0, 20),
      type,
      category: latest.category,
      amount: latest.amount,
      day,
      months: months.size,
    });
  }
  return out.sort((a, b) => b.amount - a.amount).slice(0, 8);
}

/** 고정 항목 카테고리 (가계부 세부 카테고리 → 고정 수입, 지출 카테고리) */
export function entryCategoryFor(ledgerCat: string, type: EntryType): string {
  if (type === 'income') return ledgerCat === '월급' ? '월급' : '기타수입';
  if (ledgerCat === '보험') return '보험';
  if (ledgerCat === '공과금' || ledgerCat === '관리비' || ledgerCat === '인터넷, 통신') return '공과금';
  if (ledgerCat === '이체') return '카드';
  return '기타지출';
}
