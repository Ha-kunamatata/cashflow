// ════════════════════════════════════════════════════════
// cloud.ts — firebase.ts를 나중에 불러오는 얇은 창구
//  Firebase SDK는 450KB가 넘는다. 앱이 처음 그려지기 전에 이걸 읽고 실행하면
//  저장된 화면을 바로 보여줄 수 없으니, 화면을 먼저 그리고 바로 뒤에 불러온다.
// ════════════════════════════════════════════════════════
import { isDemo } from './demo/mode';

type FB = typeof import('./firebase');

/**
 * 둘러보기 중에는 Firebase를 불러오지도, 부르지도 않는다. 대신 이 값을 돌려준다.
 * (저장은 성공한 것으로, 불러오기는 빈 것으로, 계정 일은 실패로)
 */
const DEMO_RESULT: Partial<Record<keyof FB, unknown>> = {
  savePersonalDoc: true,
  saveToFirebase: true,
  deleteAccount: 'failed',
};

let pending: Promise<FB> | null = null;
let ready: FB | null = null;

export function loadCloud(): Promise<FB> {
  if (isDemo()) return Promise.reject(new Error('둘러보기 중에는 클라우드를 쓰지 않아요'));
  if (!pending) {
    pending = import('./firebase').then((m) => (ready = m));
    pending.catch(() => { pending = null; });
  }
  return pending;
}

const call = <K extends keyof FB>(k: K) =>
  ((...args: unknown[]) => (isDemo()
    ? Promise.resolve(DEMO_RESULT[k] ?? null)
    : ready
    ? Promise.resolve((ready[k] as (...a: unknown[]) => unknown)(...args))
    : loadCloud().then((m) => (m[k] as (...a: unknown[]) => unknown)(...args)))) as unknown as FB[K] extends (...a: infer A) => infer R ? (...a: A) => Promise<Awaited<R>> : never;

export const initAuth = call('initAuth');
export const signOutUser = call('signOutUser');
export const loadFromFirebase = call('loadFromFirebase');
export const deleteAccount = call('deleteAccount');
export const savePersonalDoc = call('savePersonalDoc');
export const publishSharedGoal = call('publishSharedGoal');
export const fetchSharedGoalByCode = call('fetchSharedGoalByCode');
export const createHousehold = call('createHousehold');
export const joinHousehold = call('joinHousehold');
export const leaveHousehold = call('leaveHousehold');
export const getHouseholdMeta = call('getHouseholdMeta');

/** 로그인 팝업은 사용자가 누른 그 순간에 열어야 막히지 않는다. 이미 불러왔으면 바로 부른다. */
export function signInWithGoogle(): Promise<void> {
  if (isDemo()) return Promise.resolve();
  if (ready) return ready.signInWithGoogle();
  return loadCloud().then((m) => m.signInWithGoogle());
}

export function startSync(cb: (data: unknown) => void): void {
  if (isDemo()) return;
  if (ready) ready.startSync(cb);
  else loadCloud().then((m) => m.startSync(cb), (e) => console.warn('동기화를 시작하지 못했어요:', e));
}

export function watchPersonalDoc(name: 'health' | 'growth', cb: (data: unknown, exists: boolean) => void): () => void {
  if (isDemo()) {
    // 클라우드에 문서가 없는 것처럼 한 번 알려 '동기화 중'에 머물지 않게 한다
    let live = true;
    queueMicrotask(() => { if (live) cb(null, false); });
    return () => { live = false; };
  }
  if (ready) return ready.watchPersonalDoc(name, cb);
  let stop: (() => void) | null = null;
  let cancelled = false;
  loadCloud().then((m) => { if (!cancelled) stop = m.watchPersonalDoc(name, cb); }, (e) => console.warn(`${name} 동기화를 시작하지 못했어요:`, e));
  return () => { cancelled = true; stop?.(); };
}

export function getCurrentHouseholdCode(): string | null {
  try { return localStorage.getItem('cashflow_household') || null; } catch { return null; }
}
