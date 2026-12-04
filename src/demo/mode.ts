// ════════════════════════════════════════════════════════
// demo/mode.ts — 둘러보기(로그인 전 체험) 모드
//  - 켜져 있는지는 sessionStorage 한 칸으로만 안다 (앱을 닫으면 끝난다)
//  - 켜져 있으면 이 탭의 localStorage 읽기, 쓰기를 모두 'jalsalja_demo:' 아래로 돌린다.
//    그래서 앱 코드는 평소처럼 'cashflow_v21', 'lifemgr_health_demo' 등을 쓰지만
//    실제 계정의 저장 칸은 건드리지 못한다.
//  - 클라우드(Firebase)는 불러오지 않는다: cloud.ts가 isDemo()면 아무것도 하지 않는다.
//  - 나가면(로그인, 끝내기) 둘러보기 칸을 모두 지우고 새로 시작한다. 실제 계정과 섞이지 않는다.
//  이 파일은 app.ts에서 가장 먼저 불러와야 한다 (다른 모듈이 저장소를 읽기 전에).
// ════════════════════════════════════════════════════════
import { buildDemoLife } from './sample';

export const DEMO_FLAG = 'jalsalja_demo';
export const DEMO_PREFIX = 'jalsalja_demo:';
export const DEMO_UID = 'demo';
/** 로그인 화면 테마는 실제 칸에서 읽어 둘러보기에도 그대로 쓴다 */
const THEME_KEY = 'jalsalja_theme';

const proto = typeof Storage !== 'undefined' ? Storage.prototype : null;
const raw = proto
  ? {
    getItem: proto.getItem,
    setItem: proto.setItem,
    removeItem: proto.removeItem,
    key: proto.key,
    clear: proto.clear,
  }
  : null;

function realLocal(): Storage | null {
  try { return window.localStorage; } catch { return null; }
}

function flagOn(): boolean {
  try { return sessionStorage.getItem(DEMO_FLAG) === '1'; } catch { return false; }
}

let active = false;
export const isDemo = (): boolean => active;

/** 실제 저장소의 키 목록 (가로채기 전 원래 함수로) */
function realKeys(ls: Storage): string[] {
  const out: string[] = [];
  if (!raw) return out;
  try {
    const len = ls.length;
    for (let i = 0; i < len; i++) {
      const k = raw.key.call(ls, i);
      if (k != null) out.push(k);
    }
  } catch { /* 저장소 없음 */ }
  return out;
}

/** 둘러보기 칸을 모두 지운다 */
export function wipeDemoStorage(): void {
  const ls = realLocal();
  if (!ls || !raw) return;
  for (const k of realKeys(ls)) if (k.startsWith(DEMO_PREFIX)) raw.removeItem.call(ls, k);
}

/** localStorage를 둘러보기 칸으로 돌린다. sessionStorage는 그대로 */
function redirectStorage(ls: Storage) {
  if (!proto || !raw) return;
  const mine = (s: Storage) => s === ls;
  proto.getItem = function (this: Storage, k: string) { return raw.getItem.call(this, mine(this) ? DEMO_PREFIX + k : k); };
  proto.setItem = function (this: Storage, k: string, v: string) { raw.setItem.call(this, mine(this) ? DEMO_PREFIX + k : k, v); };
  proto.removeItem = function (this: Storage, k: string) { raw.removeItem.call(this, mine(this) ? DEMO_PREFIX + k : k); };
  proto.clear = function (this: Storage) { if (mine(this)) wipeDemoStorage(); else raw.clear.call(this); };
  proto.key = function (this: Storage, i: number) {
    if (!mine(this)) return raw.key.call(this, i);
    const k = realKeys(ls).filter((x) => x.startsWith(DEMO_PREFIX))[i];
    return k == null ? null : k.slice(DEMO_PREFIX.length);
  };
}

/** 예시 생활을 둘러보기 칸에 써 둔다 (가로채기 전, 원래 함수로) */
function seed(ls: Storage, now: Date) {
  if (!raw) return;
  const life = buildDemoLife(now);
  const put = (k: string, v: unknown) => raw.setItem.call(ls, DEMO_PREFIX + k, typeof v === 'string' ? v : JSON.stringify(v));
  let theme: string | null = null;
  try { theme = raw.getItem.call(ls, THEME_KEY); } catch { /* 없음 */ }
  put('cashflow_uid', DEMO_UID);
  put('cashflow_v21', { ...life.money, theme: theme || 'warm' });
  if (theme) put(THEME_KEY, theme);
  put(`lifemgr_health_${DEMO_UID}`, life.health);
  put(`jalsalja_growth_${DEMO_UID}`, life.growth);
  // 시작 안내와 처음 한 번 나오는 소개는 둘러보기에서는 건너뛴다
  put(`jalsalja_onboard_${DEMO_UID}`, 'off');
  put(`jalsalja_firstrun_${DEMO_UID}`, JSON.stringify({ done: true }));
  put('jalsalja_seen_jgc', '1');
  // 예시 숫자는 가릴 필요가 없다: 잔고를 처음부터 보이게
  put('balanceHidden', '0');
}

/**
 * 시작할 때 한 번: 둘러보기 중이면 저장소를 돌리고, 아니면 지난 둘러보기의 흔적을 지운다.
 * 둘러보기 칸이 비어 있으면(처음 들어온 순간) 예시 생활을 채운다.
 */
export function bootDemo(now = new Date()): boolean {
  const ls = realLocal();
  if (!flagOn() || !ls || !raw) {
    if (ls) wipeDemoStorage();
    active = false;
    return false;
  }
  let seeded = false;
  try { seeded = raw.getItem.call(ls, DEMO_PREFIX + 'cashflow_uid') === DEMO_UID; } catch { /* 없음 */ }
  if (!seeded) seed(ls, now);
  redirectStorage(ls);
  active = true;
  document.documentElement.classList.add('is-demo');
  return true;
}

/** 로그인 화면의 '먼저 둘러볼게요': 새 예시 생활로 다시 연다 */
export function enterDemo(): void {
  wipeDemoStorage();
  try { sessionStorage.setItem(DEMO_FLAG, '1'); } catch { /* 저장 불가면 둘러보기를 못 연다 */ return; }
  location.replace(location.pathname);
}

/** 둘러보기를 끝낸다: 바꾼 것까지 모두 지우고 로그인 화면으로 */
export function exitDemo(): void {
  try { sessionStorage.removeItem(DEMO_FLAG); } catch { /* 무시 */ }
  wipeDemoStorage();
  active = false;
  location.replace(location.pathname);
}

bootDemo();
