// ════════════════════════════════════════════════════════
// cloud.ts — firebase.ts를 나중에 불러오는 얇은 창구
//  Firebase SDK는 450KB가 넘는다. 앱이 처음 그려지기 전에 이걸 읽고 실행하면
//  저장된 화면을 바로 보여줄 수 없으니, 화면을 먼저 그리고 바로 뒤에 불러온다.
// ════════════════════════════════════════════════════════
type FB = typeof import('./firebase');

let pending: Promise<FB> | null = null;
let ready: FB | null = null;

export function loadCloud(): Promise<FB> {
  if (!pending) {
    pending = import('./firebase').then((m) => (ready = m));
    pending.catch(() => { pending = null; });
  }
  return pending;
}

const call = <K extends keyof FB>(k: K) =>
  ((...args: unknown[]) => (ready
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
  if (ready) return ready.signInWithGoogle();
  return loadCloud().then((m) => m.signInWithGoogle());
}

export function startSync(cb: (data: unknown) => void): void {
  if (ready) ready.startSync(cb);
  else void loadCloud().then((m) => m.startSync(cb));
}

export function watchPersonalDoc(name: 'health' | 'growth', cb: (data: unknown, exists: boolean) => void): () => void {
  if (ready) return ready.watchPersonalDoc(name, cb);
  let stop: (() => void) | null = null;
  let cancelled = false;
  void loadCloud().then((m) => { if (!cancelled) stop = m.watchPersonalDoc(name, cb); });
  return () => { cancelled = true; stop?.(); };
}

export function getCurrentHouseholdCode(): string | null {
  try { return localStorage.getItem('cashflow_household') || null; } catch { return null; }
}
