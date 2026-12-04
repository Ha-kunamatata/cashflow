// ════════════════════════════════════════════════════════
// categoryNames.ts — 가계부 분류 이름 바꾸기
//  예전 이름은 가운데 점으로 두 낱말을 이었다. 지금은 쉼표로 잇는다 (예: 운동, 헬스).
//  저장된 데이터, 클라우드에서 받은 데이터, 예전 버전이 나중에 쓴 데이터 모두
//  불러올 때 이 함수로 맞춘다. 몇 번을 돌려도 결과가 같다.
// ════════════════════════════════════════════════════════

const DOT = '·';

/** 예전 기본 분류 이름 → 지금 이름 */
export const OLD_CATEGORY_NAMES: Readonly<Record<string, string>> = {
  ['항공' + DOT + '기차']: '항공, 기차',
  ['의류' + DOT + '잡화']: '의류, 잡화',
  ['가전' + DOT + '가구']: '가전, 가구',
  ['운동' + DOT + '헬스']: '운동, 헬스',
  ['미용' + DOT + '뷰티']: '미용, 뷰티',
  ['인터넷' + DOT + '통신']: '인터넷, 통신',
  ['수리' + DOT + '인테리어']: '수리, 인테리어',
  ['저축' + DOT + '투자']: '저축, 투자',
  ['문화' + DOT + '공연']: '문화, 공연',
  ['게임' + DOT + '앱']: '게임, 앱',
  ['음료' + DOT + '카페']: '음료, 카페',
};

const DOT_RE = /\s*·\s*/g;

/** 분류 이름 하나를 지금 이름으로. 사용자가 만든 이름의 가운데 점도 쉼표로 바꾼다 */
export function normalizeCategoryName<T>(c: T): T | string {
  if (typeof c !== 'string' || !c.includes(DOT)) return c;
  return OLD_CATEGORY_NAMES[c] ?? c.replace(DOT_RE, ', ').replace(/^,\s*|,\s*$/g, '').trim();
}

/** 글(예: 저장해 둔 분석 문장) 속 예전 분류 이름을 지금 이름으로 */
export function replaceOldCategoryNames(text: string): string {
  let out = String(text ?? '');
  if (!out.includes(DOT)) return out;
  for (const [o, n] of Object.entries(OLD_CATEGORY_NAMES)) out = out.split(o).join(n);
  return out;
}

type WithCategory = { category?: unknown };
type MigratableState = {
  ledgerData?: unknown;
  entries?: unknown;
  ledgerTemplates?: unknown;
  budgets?: unknown;
  catRules?: unknown;
};

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

function fixItems(list: unknown): boolean {
  if (!Array.isArray(list)) return false;
  let changed = false;
  for (const it of list as WithCategory[]) {
    if (!it || typeof it !== 'object') continue;
    const n = normalizeCategoryName(it.category);
    if (n !== it.category) { it.category = n; changed = true; }
  }
  return changed;
}

/**
 * 분류 이름이 들어 있는 곳을 모두 지금 이름으로 바꾼다 (제자리에서 고친다).
 *  ledgerData 항목, 고정 수입/지출(entries), 가계부 템플릿, 달별 예산의 분류 키,
 *  내역 불러오기에서 배운 가맹점 → 분류 규칙(catRules)의 값.
 * 예산에서 예전 이름과 새 이름이 함께 있으면(예전 버전이 나중에 고친 경우) 예전 이름 쪽 금액을 남긴다.
 * 무언가 바뀌었으면 true.
 */
export function migrateCategoryNames(s: MigratableState | null | undefined): boolean {
  if (!s || typeof s !== 'object') return false;
  let changed = false;
  if (isObj(s.ledgerData)) {
    for (const items of Object.values(s.ledgerData)) if (fixItems(items)) changed = true;
  }
  if (fixItems(s.entries)) changed = true;
  if (fixItems(s.ledgerTemplates)) changed = true;
  if (isObj(s.budgets)) {
    for (const [ym, month] of Object.entries(s.budgets)) {
      if (!isObj(month) || !Object.keys(month).some((k) => k.includes(DOT))) continue;
      const next: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(month)) if (!k.includes(DOT)) next[k] = v;
      for (const [k, v] of Object.entries(month)) if (k.includes(DOT)) next[normalizeCategoryName(k)] = v;
      s.budgets[ym] = next;
      changed = true;
    }
  }
  if (isObj(s.catRules)) {
    for (const [k, v] of Object.entries(s.catRules)) {
      const n = normalizeCategoryName(v);
      if (n !== v) { s.catRules[k] = n; changed = true; }
    }
  }
  return changed;
}

/** 최근 고른 분류 목록 같은 이름 배열: 바꾸고 겹치면 하나만 */
export function migrateCategoryList(list: unknown): string[] {
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((c): c is string => typeof c === 'string').map((c) => normalizeCategoryName(c) as string))];
}
