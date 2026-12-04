// ════════════════════════════════════════════════════════
// state.ts — 앱 상태 관리 / 저장 / 로드
// ════════════════════════════════════════════════════════
import { STORAGE_KEY } from './config';
import { uid, isPastOrToday, showBadge } from './utils';
import type { Entry, Card, LedgerData, LedgerItem, Goal, Asset, BudgetMap, WishItem, WatchlistItem, LedgerTemplate } from './types';
import { normalizeLoans, type Loan } from './loans';
import { normalizeNoSpendDays } from './rings';
import { migrateCategoryNames } from './categoryNames';

declare global {
  interface Window {
    firebaseReady?: boolean;
    saveToFirebase?: (data: unknown) => Promise<boolean> | void;
    currentUser?: unknown;
  }
}

/** 화면 테마: 클린 라이트 / 딥 다크 / 웜 내추럴 */
export type ThemeName = 'clean' | 'dark' | 'warm';
export const THEMES: { key: ThemeName; label: string; desc: string; meta: string }[] = [
  { key: 'warm', label: '웜 내추럴', desc: '따뜻한 베이지와 숲색', meta: '#F6F3EE' },
  { key: 'clean', label: '클린 라이트', desc: '하얗고 깔끔하게', meta: '#F2F4F6' },
  { key: 'dark', label: '딥 다크', desc: '검정 바탕에 라임 포인트', meta: '#0B0C0F' },
];
/** 예전 값('light' 등)이나 잘못된 값을 지금 테마 이름으로 맞춘다 */
export function normalizeTheme(t: unknown): ThemeName {
  if (t === 'clean' || t === 'dark' || t === 'warm') return t;
  if (t === 'light') return 'clean';
  return 'warm';
}

export interface StateShape {
  balance: number;
  dangerLine: number;
  entries: Entry[];
  cards: Card[] | null;
  cardData: Record<string, Record<string, number>>;
  checkData: Record<string, unknown>;
  ledgerData: LedgerData;
  appliedCheckData: Record<string, number>;
  goals: Goal[];
  theme: ThemeName;
  assets: Asset[];
  /** 대출 (예전 데이터엔 없을 수 있다) */
  loans: Loan[];
  budgets: BudgetMap;
  badges: string[];
  streak: { count: number; lastDate: string };
  wishlist: WishItem[];
  watchlist: WatchlistItem[];
  geminiKey: string;
  ledgerTemplates: LedgerTemplate[];
  /** 순자산 기록. assets, debt 가 있으면 total 은 대출을 뺀 순자산 (예전 기록엔 없다) */
  netWorthHistory: { ym: number; total: number; assets?: number; debt?: number }[];
  lastSeenMonth: number;
  budgetCarryover: Record<string, number>;
  dismissedRecurringMemos: string[];
  /** 내역 불러오기에서 사용자가 고친 분류: 'expense:가맹점키' → 카테고리 */
  catRules: Record<string, string>;
  subsIgnored: string[];
  /** 잔고 예측에 가계부 기반 생활비 추정을 넣을지 */
  forecastEstimate: boolean;
  /** 여윳돈 비교에 쓰는 세후 예금 금리 (연 %, 예전 데이터엔 없다) */
  depositRate: number;
  /** 오늘의 잘살자 링: "오늘 지출 없음"으로 표시한 날 (예전 데이터엔 없다, rings.ts) */
  noSpendDays: string[];
}

/** 세후 예금 금리 기본값 (연 %) */
export const DEFAULT_DEPOSIT_RATE = 3;
/** 세후 예금 금리: 0~20 사이 숫자만, 아니면 기본값 */
export function normalizeDepositRate(v: unknown): number {
  const n = typeof v === 'number' ? v : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
  return Number.isFinite(n) && n >= 0 && n <= 20 ? Math.round(n * 100) / 100 : DEFAULT_DEPOSIT_RATE;
}

export const DEFAULT_CARDS: Card[] = [];

export const state: StateShape = {
  balance: 0,
  dangerLine: 100000,
  entries: [],
  cards: null,
  cardData: {},
  checkData: {},
  ledgerData: {},
  appliedCheckData: {},
  goals: [],
  theme: 'warm',
  assets: [],
  loans: [],
  budgets: {},
  badges: [],
  streak: { count: 0, lastDate: '' },
  wishlist: [],
  watchlist: [],
  geminiKey: '',
  ledgerTemplates: [],
  netWorthHistory: [],
  lastSeenMonth: 0,
  budgetCarryover: {},
  dismissedRecurringMemos: [],
  catRules: {},
  subsIgnored: [],
  forecastEstimate: true,
  depositRate: DEFAULT_DEPOSIT_RATE,
  noSpendDays: [],
};

// ── 상태 완전 초기화 (계정 전환 시 메모리 상태 리셋) ──
export function resetState(): void {
  state.balance           = 0;
  state.dangerLine        = 100000;
  state.entries           = [];
  state.cards             = null;
  state.cardData          = {};
  state.checkData         = {};
  state.ledgerData        = {};
  state.appliedCheckData  = {};
  state.goals             = [];
  state.theme             = 'warm';
  state.assets            = [];
  state.loans             = [];
  state.budgets           = {};
  state.badges            = [];
  state.streak            = { count: 0, lastDate: '' };
  state.wishlist          = [];
  state.watchlist         = [];
  state.geminiKey         = '';
  state.ledgerTemplates   = [];
  state.netWorthHistory   = [];
  state.lastSeenMonth     = 0;
  state.budgetCarryover   = {};
  state.dismissedRecurringMemos = [];
  state.catRules = {};
  state.subsIgnored = [];
  state.forecastEstimate = true;
  state.depositRate = DEFAULT_DEPOSIT_RATE;
  state.noSpendDays = [];
}

// ── 저장 ──────────────────────────────────────────────
export function save(): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch (_) {}

  if (window.firebaseReady && window.saveToFirebase) {
    // API 키는 기기 로컬 전용 — 클라우드로 동기화하지 않음 (household/공유 코드
    // 노출 시 함께 새는 것을 방지)
    const cloudPayload = JSON.parse(JSON.stringify(state)) as Record<string, unknown>;
    delete cloudPayload.geminiKey;
    delete cloudPayload.alphaVantageKey; // 예전 버전이 남긴 값 정리

    const result = window.saveToFirebase(cloudPayload);
    if (result && typeof (result as Promise<boolean>).then === 'function') {
      (result as Promise<boolean>).then((ok) => {
        if (ok === false) showBadge('동기화하지 못했어요. 인터넷에 연결되면 다시 시도해요');
      });
    }
  }
}

// ── 상태 유효성 검사 ──────────────────────────────────
export function validateState(d: unknown): d is Partial<StateShape> {
  if (typeof d !== 'object' || d === null || Array.isArray(d)) return false;
  const o = d as Record<string, unknown>;
  if ('balance'          in o && typeof o.balance !== 'number') return false;
  if ('dangerLine'       in o && typeof o.dangerLine !== 'number') return false;
  if ('entries'          in o && !Array.isArray(o.entries)) return false;
  if ('goals'            in o && !Array.isArray(o.goals)) return false;
  if ('cardData'         in o && (typeof o.cardData !== 'object' || Array.isArray(o.cardData))) return false;
  if ('ledgerData'       in o && (typeof o.ledgerData !== 'object' || Array.isArray(o.ledgerData))) return false;
  if ('appliedCheckData' in o && (typeof o.appliedCheckData !== 'object' || Array.isArray(o.appliedCheckData))) return false;
  if ('assets'   in o && !Array.isArray(o.assets))   return false;
  if ('loans'    in o && !Array.isArray(o.loans))    return false;
  if ('badges'   in o && !Array.isArray(o.badges))   return false;
  if ('budgets'  in o && (typeof o.budgets  !== 'object' || Array.isArray(o.budgets)))  return false;
  if ('streak'   in o && (typeof o.streak   !== 'object' || Array.isArray(o.streak)))   return false;
  return true;
}

// ── 로드 ──────────────────────────────────────────────
export function load(): void {
  try {
    const d = localStorage.getItem(STORAGE_KEY);
    if (d) {
      const parsed: unknown = JSON.parse(d);
      if (validateState(parsed)) Object.assign(state, parsed);
    }
  } catch (_) {}
  if (!state.wishlist)        state.wishlist        = [];
  if (!state.watchlist)       state.watchlist       = [];
  state.loans = normalizeLoans(state.loans);
  state.depositRate = normalizeDepositRate(state.depositRate);
  if (!state.ledgerTemplates) state.ledgerTemplates = [];
  if (!state.netWorthHistory) state.netWorthHistory = [];
  if (!state.budgetCarryover) state.budgetCarryover = {};
  if (!state.lastSeenMonth)   state.lastSeenMonth   = 0;
  if (!state.dismissedRecurringMemos) state.dismissedRecurringMemos = [];
  if (!state.catRules || typeof state.catRules !== 'object') state.catRules = {};
  if (!Array.isArray(state.subsIgnored)) state.subsIgnored = [];
  if (typeof state.forecastEstimate !== 'boolean') state.forecastEstimate = true;
  state.noSpendDays = normalizeNoSpendDays(state.noSpendDays);
  // 예전 분류 이름(가운데 점)을 고쳤으면 이 기기 저장본도 바로 고친다
  if (migrateCategoryNames(state)) {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state)); } catch { /* 저장 불가 */ }
  }
}

// ── checkData → ledgerData 마이그레이션 ───────────────
export function migrateLedger(): void {
  if (!state.ledgerData) state.ledgerData = {};
  if (!state.checkData)  state.checkData  = {};

  const hasLedger = Object.keys(state.ledgerData).length > 0;
  if (hasLedger) return;

  for (const [dk, amount] of Object.entries(state.checkData)) {
    const amt = Number(amount);
    if (amt > 0) {
      state.ledgerData[dk] = [{
        id: uid(),
        type: 'expense',
        category: '기타',
        amount: amt,
        memo: '',
      } as LedgerItem];
    }
  }
}

// ── 가계부 → 잔고 반영 ────────────────────────────────
export function syncLedgerToBalance(): void {
  if (!state.appliedCheckData) state.appliedCheckData = {};
  if (!state.ledgerData)       state.ledgerData       = {};

  const allKeys = new Set([
    ...Object.keys(state.ledgerData),
    ...Object.keys(state.appliedCheckData),
  ]);

  for (const dk of allKeys) {
    const items   = state.ledgerData[dk] || [];
    const expense = items.filter(i => i.type === 'expense').reduce((s, i) => s + i.amount, 0);
    const income  = items.filter(i => i.type === 'income' ).reduce((s, i) => s + i.amount, 0);
    const raw     = expense - income;

    const applied = Number(state.appliedCheckData[dk] || 0);
    const target  = isPastOrToday(dk) ? raw : 0;
    const delta   = target - applied;

    if (delta !== 0) state.balance -= delta;

    if (target !== 0) state.appliedCheckData[dk] = target;
    else              delete state.appliedCheckData[dk];
  }
}

export { syncLedgerToBalance as syncCheckDataToBalance };

// ── state 필드 초기화 (누락 필드 보완) ────────────────
/** 예전 분류 이름을 고쳤으면 true (클라우드에도 다시 저장할지 정할 때 쓴다) */
export function ensureStateFields(): boolean {
  state.theme = normalizeTheme(state.theme);
  if (!state.goals)           state.goals           = [];
  if (!state.checkData)       state.checkData       = {};
  if (!state.ledgerData)      state.ledgerData      = {};
  if (!state.assets)          state.assets          = [];
  state.loans = normalizeLoans(state.loans);
  state.depositRate = normalizeDepositRate(state.depositRate);
  if (!state.budgets)         state.budgets         = {};
  if (!state.badges)          state.badges          = [];
  if (!state.streak)          state.streak          = { count: 0, lastDate: '' };
  if (!state.wishlist)        state.wishlist        = [];
  if (!state.watchlist)       state.watchlist       = [];
  if (!state.cards)           state.cards           = null;
  if (!state.netWorthHistory) state.netWorthHistory = [];
  if (!state.budgetCarryover) state.budgetCarryover = {};
  if (!state.dismissedRecurringMemos) state.dismissedRecurringMemos = [];
  if (!state.catRules || typeof state.catRules !== 'object') state.catRules = {};
  if (!Array.isArray(state.subsIgnored)) state.subsIgnored = [];
  if (typeof state.forecastEstimate !== 'boolean') state.forecastEstimate = true;
  state.noSpendDays = normalizeNoSpendDays(state.noSpendDays);
  return migrateCategoryNames(state);
}

export function initDefaultData(): void {
  ensureStateFields();
}
