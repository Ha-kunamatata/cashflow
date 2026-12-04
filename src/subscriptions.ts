// ════════════════════════════════════════════════════════
// subscriptions.ts — 구독과 정기결제 찾기 (순수 함수)
//  1) 고정 항목에 등록된 구독
//  2) 가계부에서 매달 비슷한 금액으로 나가는데 아직 등록 안 된 결제
//  3) 지난번보다 금액이 오른 구독
// ════════════════════════════════════════════════════════
import type { Entry, LedgerData } from './types';
import { merchantKey } from './bankImport';

/** 이름만 보고 구독으로 알아볼 수 있는 서비스 */
const SERVICE_RE = /넷플릭스|NETFLIX|유튜브|YOUTUBE|디즈니|DISNEY|티빙|TVING|웨이브|WAVVE|왓챠|WATCHA|쿠팡플레이|쿠팡\s*와우|와우\s*멤버십|멜론|MELON|지니뮤직|GENIE|플로|FLO|바이브|VIBE|스포티파이|SPOTIFY|애플\s*(뮤직|원|TV|아케이드)|APPLE\.COM|ITUNES|ICLOUD|아이클라우드|구글\s*원|GOOGLE\s*ONE|GOOGLE\s*PLAY|구글플레이|네이버\s*플러스|NAVER\s*PLUS|배민\s*클럽|요기패스|컬리\s*멤버스|챗\s*GPT|CHATGPT|OPENAI|CLAUDE|ANTHROPIC|노션|NOTION|어도비|ADOBE|마이크로소프트|MICROSOFT|밀리의\s*서재|리디|RIDI|윌라|DROPBOX|드롭박스|닌텐도|NINTENDO|플레이스테이션|PLAYSTATION|XBOX|라프텔|LAFTEL/i;
/** 구독으로 보는 카테고리 */
const SUB_CATS = new Set(['구독', '게임, 앱']);

export function looksLikeSubscription(name: string, category?: string) {
  return SUB_CATS.has(category || '') || SERVICE_RE.test(name || '');
}

export interface SubItem {
  key: string;            // merchantKey
  name: string;
  category: string;
  amount: number;         // 월 금액 (가장 최근)
  day: number | null;     // 결제일
  entryId: string | null; // 고정 항목 ID (등록돼 있으면)
  lastPaid: string | null;// 가계부에서 마지막으로 결제된 날
  months: number;         // 가계부에서 결제가 보인 달 수 (최근 6개월)
  prevAmount: number | null; // 금액이 바뀌었으면 이전 금액
  paidThisMonth: boolean;
}

export interface SubSummary {
  registered: SubItem[];   // 고정 항목에 있는 구독
  detected: SubItem[];     // 가계부에서 찾았지만 등록 안 된 것
  monthly: number;         // 등록된 구독 월 합계
  yearly: number;
  increased: SubItem[];    // 금액이 오른 구독 (등록, 발견 모두)
}

const pad = (n: number) => String(n).padStart(2, '0');

/** 최근 n개월 가계부 지출을 가게별로 묶는다 */
function ledgerGroups(ledger: LedgerData, today: Date, months = 6) {
  const start = new Date(today.getFullYear(), today.getMonth() - (months - 1), 1);
  const startKey = `${start.getFullYear()}-${pad(start.getMonth() + 1)}-01`;
  const endKey = `${today.getFullYear()}-${pad(today.getMonth() + 1)}-${pad(today.getDate())}`;
  const groups = new Map<string, { date: string; amount: number; name: string; category: string }[]>();
  for (const [dk, items] of Object.entries(ledger || {})) {
    if (dk < startKey || dk > endKey) continue;
    for (const it of items || []) {
      if (it.type !== 'expense') continue;
      const name = (it.memo || '').trim();
      if (!name) continue;
      const k = merchantKey(name);
      if (k.length < 2) continue;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push({ date: dk, amount: Number(it.amount) || 0, name, category: it.category });
    }
  }
  for (const list of groups.values()) list.sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}

/** 매달 한 번, 비슷한 금액, 비슷한 날짜면 정기결제로 본다 */
function isMonthlyPattern(list: { date: string; amount: number }[]) {
  const months = new Set(list.map((r) => r.date.slice(0, 7)));
  if (months.size < 2) return false;
  if (list.length > months.size * 1.5) return false;
  const amounts = list.map((r) => r.amount).sort((a, b) => a - b);
  const median = amounts[Math.floor(amounts.length / 2)];
  // 가격 인상이 있어도 잡히도록 최근 금액 기준 30%까지 허용
  if (amounts.some((a) => Math.abs(a - median) > Math.max(median * 0.3, 1000))) return false;
  const days = list.map((r) => +r.date.slice(8, 10));
  const span = Math.max(...days) - Math.min(...days);
  return span <= 5 || (Math.min(...days) <= 3 && Math.max(...days) >= 27);
}

function priceChange(list: { amount: number }[]) {
  if (list.length < 2) return null;
  const last = list[list.length - 1].amount;
  const prev = list[list.length - 2].amount;
  return last > prev * 1.02 && last - prev >= 300 ? prev : null;
}

export function analyzeSubscriptions(entries: Entry[], ledger: LedgerData, today = new Date()): SubSummary {
  const groups = ledgerGroups(ledger, today);
  const thisMonth = `${today.getFullYear()}-${pad(today.getMonth() + 1)}`;
  const used = new Set<string>();

  const registered: SubItem[] = [];
  for (const e of entries || []) {
    if (e.type !== 'expense' || e.repeat !== '매월') continue;
    if (!looksLikeSubscription(e.name, e.category)) continue;
    const key = merchantKey(e.name);
    // 같은 가게 이름, 아니면 같은 금액과 결제일로 가계부 기록을 찾는다
    let list = groups.get(key);
    if (!list) {
      for (const [k, l] of groups) {
        const last = l[l.length - 1];
        if (Math.abs(last.amount - e.amount) <= e.amount * 0.05 && Math.abs(+last.date.slice(8, 10) - (e.day || 0)) <= 3 && isMonthlyPattern(l)) { list = l; used.add(k); break; }
      }
    } else used.add(key);
    const last = list?.[list.length - 1];
    registered.push({
      key, name: e.name, category: e.category, amount: e.amount, day: e.day ?? null, entryId: e.id,
      lastPaid: last?.date ?? null,
      months: list ? new Set(list.map((r) => r.date.slice(0, 7))).size : 0,
      prevAmount: list ? priceChange(list) : null,
      paidThisMonth: !!list?.some((r) => r.date.startsWith(thisMonth)),
    });
  }

  const detected: SubItem[] = [];
  for (const [k, list] of groups) {
    if (used.has(k)) continue;
    const last = list[list.length - 1];
    const named = looksLikeSubscription(last.name, last.category);
    if (!isMonthlyPattern(list)) continue;
    // 구독 서비스만 (헬스장, 학원 같은 다른 고정 지출은 '반복되는 지출' 카드가 맡는다)
    if (!named) continue;
    const months = new Set(list.map((r) => r.date.slice(0, 7))).size;
    // 이미 다른 이름으로 등록된 고정 항목과 겹치면 제외
    const dup = (entries || []).some((e) => e.type === 'expense' && e.repeat === '매월' &&
      Math.abs(e.amount - last.amount) <= last.amount * 0.05 && Math.abs((e.day || 0) - +last.date.slice(8, 10)) <= 3);
    if (dup) continue;
    detected.push({
      key: k, name: last.name.slice(0, 20), category: last.category, amount: last.amount,
      day: +last.date.slice(8, 10), entryId: null, lastPaid: last.date, months,
      prevAmount: priceChange(list), paidThisMonth: last.date.startsWith(thisMonth),
    });
  }

  registered.sort((a, b) => b.amount - a.amount);
  detected.sort((a, b) => b.amount - a.amount);
  const monthly = registered.reduce((s, x) => s + x.amount, 0);
  return {
    registered, detected, monthly, yearly: monthly * 12,
    increased: [...registered, ...detected].filter((x) => x.prevAmount != null),
  };
}
