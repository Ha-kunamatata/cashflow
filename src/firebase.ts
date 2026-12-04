// ════════════════════════════════════════════════════════
// firebase.ts — Firebase 인증 & Firestore (순환참조 없음)
// ════════════════════════════════════════════════════════
import { initializeApp } from 'firebase/app';
import { getFirestore, doc, setDoc, getDoc, deleteDoc, onSnapshot, collection, query, where, getDocs, type DocumentReference } from 'firebase/firestore';
import {
  getAuth,
  GoogleAuthProvider,
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut,
  onAuthStateChanged,
  deleteUser,
  reauthenticateWithPopup,
  type User,
} from 'firebase/auth';
import { FIREBASE_CONFIG } from './config';
import { toast, confirmDialog } from './utils';

const app = initializeApp(FIREBASE_CONFIG);
const db = getFirestore(app);
const auth = getAuth(app);
const provider = new GoogleAuthProvider();

let unsubscribeSnapshot: (() => void) | null = null;

function isInAppBrowser(): boolean {
  return /KAKAOTALK|NAVER|Instagram|FBAN|FBAV|Line|wv/i.test(navigator.userAgent);
}

function getRef(): DocumentReference | null {
  const user = auth.currentUser;
  if (!user) return null;
  const hCode = localStorage.getItem('cashflow_household');
  if (hCode) return doc(db, 'households', hCode, 'data', 'main');
  return doc(db, 'users', user.uid, 'data', 'main');
}

export async function signInWithGoogle(): Promise<void> {
  const btn = document.querySelector('.btn-google-login') as HTMLElement | null;
  const txt = document.getElementById('google-login-text');

  try {
    if (isInAppBrowser()) {
      void confirmDialog({ title: '기본 브라우저에서 열어 주세요', body: '앱 안의 브라우저에서는 로그인이 잘 되지 않아요. Safari나 기본 브라우저에서 열어 주세요.', cancel: null });
      return;
    }

    btn?.classList.add('is-loading');
    if (txt) txt.innerHTML = '<span class="btn-inline-spinner"></span>로그인 중...';

    try {
      await signInWithPopup(auth, provider);
    } catch (popupErr: unknown) {
      const code = (popupErr as { code?: string })?.code;
      const blocked =
        code === 'auth/popup-blocked' ||
        code === 'auth/operation-not-supported-in-this-environment';
      if (blocked) {
        await signInWithRedirect(auth, provider);
        return;
      }
      throw popupErr;
    }
  } catch (e: unknown) {
    const code = (e as { code?: string })?.code;
    const message = (e as { message?: string })?.message;
    const msgs: Record<string, string> = {
      'auth/popup-closed-by-user': '로그인 창이 닫혔어요',
      'auth/cancelled-popup-request': '로그인을 취소했어요',
      'auth/unauthorized-domain': '승인되지 않은 도메인이에요',
    };
    toast(msgs[code ?? ''] || `로그인하지 못했어요: ${code || message || '알 수 없는 오류'}`);
    console.error('Google login error:', e);
  } finally {
    btn?.classList.remove('is-loading');
    if (txt) txt.textContent = 'Google로 계속하기';
  }
}

export async function signOutUser(): Promise<void> {
  if (unsubscribeSnapshot) {
    unsubscribeSnapshot();
    unsubscribeSnapshot = null;
  }
  await signOut(auth);
}

export async function saveToFirebase(data: unknown): Promise<boolean> {
  const ref = getRef();
  if (!ref) return true;
  try {
    await setDoc(ref, data as Record<string, unknown>);
    return true;
  } catch (e) {
    console.warn('저장 실패:', e);
    return false;
  }
}

export async function loadFromFirebase(): Promise<unknown> {
  const ref = getRef();
  if (!ref) return null;
  try {
    const snap = await getDoc(ref);
    return snap.exists() ? snap.data() : null;
  } catch (e) {
    console.warn('불러오기 실패:', e);
    return null;
  }
}

export function startSync(callback: (data: unknown) => void): void {
  const ref = getRef();
  if (!ref) return;
  if (unsubscribeSnapshot) unsubscribeSnapshot();
  unsubscribeSnapshot = onSnapshot(ref, (snap) => {
    if (snap.exists()) callback(snap.data());
  });
}

// ── 개인 문서 (건강, 성장) ─────────────────────────────
// 가계 공유 중이어도 건강, 성장 기록은 공유하지 않는다: 항상 본인 문서(users/{uid}/data/{name})에 저장.
// 기존 규칙 match /users/{uid}/data/{doc} 로 본인만 읽고 쓸 수 있다.
export type PersonalDoc = 'health' | 'growth';
function personalRef(name: PersonalDoc): DocumentReference | null {
  const user = auth.currentUser;
  return user ? doc(db, 'users', user.uid, 'data', name) : null;
}

export async function savePersonalDoc(name: PersonalDoc, data: unknown): Promise<boolean> {
  const ref = personalRef(name);
  if (!ref) return true;
  try {
    // Firestore는 undefined 값을 거부하므로 JSON 왕복으로 제거
    await setDoc(ref, JSON.parse(JSON.stringify(data)) as Record<string, unknown>);
    return true;
  } catch (e) {
    console.warn(`${name} 데이터 저장 실패:`, e);
    return false;
  }
}

/** 개인 문서 실시간 구독. 콜백의 exists=false면 클라우드에 아직 문서가 없음 */
export function watchPersonalDoc(name: PersonalDoc, cb: (data: unknown, exists: boolean) => void): () => void {
  const ref = personalRef(name);
  if (!ref) return () => {};
  return onSnapshot(ref, (snap) => {
    if (snap.metadata.hasPendingWrites) return; // 내 기기에서 보낸 쓰기의 메아리
    cb(snap.exists() ? snap.data() : null, snap.exists());
  }, (e) => console.warn(`${name} 동기화 오류:`, e));
}

export async function publishSharedGoal(code: string, goalSnapshot: unknown): Promise<boolean> {
  try {
    const user = auth.currentUser;
    await setDoc(doc(db, 'sharedGoals', code.toUpperCase()), {
      ...(goalSnapshot as object),
      publisherUid: user?.uid || '',
      publisherName: user?.displayName || '알 수 없음',
      publishedAt: new Date().toISOString(),
    });
    return true;
  } catch (e) {
    console.warn('공유 목표 저장 실패:', e);
    return false;
  }
}

export async function fetchSharedGoalByCode(code: string): Promise<unknown> {
  try {
    const snap = await getDoc(doc(db, 'sharedGoals', code.toUpperCase()));
    return snap.exists() ? snap.data() : null;
  } catch (e) {
    console.warn('공유 목표 조회 실패:', e);
    return null;
  }
}

export function getCurrentHouseholdCode(): string | null {
  return localStorage.getItem('cashflow_household') || null;
}

export async function createHousehold(stateData: unknown): Promise<string | null> {
  const user = auth.currentUser;
  if (!user) return null;
  const code = Math.random().toString(36).substring(2, 8).toUpperCase();
  try {
    await setDoc(doc(db, 'households', code), {
      ownerId: user.uid,
      ownerName: user.displayName || user.email || '알 수 없음',
      members: [user.uid],
      memberNames: [user.displayName || user.email || '알 수 없음'],
      createdAt: new Date().toISOString(),
    });
    const dataRef = doc(db, 'households', code, 'data', 'main');
    await setDoc(dataRef, stateData as Record<string, unknown>);
    localStorage.setItem('cashflow_household', code);
    return code;
  } catch (e) {
    console.warn('가계 생성 실패:', e);
    return null;
  }
}

export async function joinHousehold(code: string): Promise<unknown> {
  const user = auth.currentUser;
  if (!user) return null;
  const upper = code.trim().toUpperCase();
  try {
    const metaRef = doc(db, 'households', upper);
    const metaSnap = await getDoc(metaRef);
    if (!metaSnap.exists()) return null;
    const meta = metaSnap.data();
    const members = [...new Set([...meta.members, user.uid])];
    const memberNames = [...new Set([...meta.memberNames, user.displayName || user.email || '알 수 없음'])];
    await setDoc(metaRef, { ...meta, members, memberNames });
    localStorage.setItem('cashflow_household', upper);
    const dataSnap = await getDoc(doc(db, 'households', upper, 'data', 'main'));
    return dataSnap.exists() ? dataSnap.data() : {};
  } catch (e) {
    console.warn('가계 참여 실패:', e);
    return null;
  }
}

export async function leaveHousehold(): Promise<void> {
  const code = getCurrentHouseholdCode();
  if (!code) return;
  const user = auth.currentUser;
  if (user) {
    try {
      const metaRef = doc(db, 'households', code);
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists()) {
        const meta = metaSnap.data();
        const members = meta.members.filter((uid: string) => uid !== user.uid);
        const memberNames = meta.memberNames
          ? meta.memberNames.filter((_: string, i: number) => meta.members[i] !== user.uid)
          : [];
        await setDoc(metaRef, { ...meta, members, memberNames });
      }
    } catch (e) {
      console.warn('가계 나가기 실패:', e);
    }
  }
  localStorage.removeItem('cashflow_household');
}

export async function getHouseholdMeta(): Promise<unknown> {
  const code = getCurrentHouseholdCode();
  if (!code) return null;
  try {
    const snap = await getDoc(doc(db, 'households', code));
    return snap.exists() ? { ...snap.data(), code } : null;
  } catch (_) {
    return null;
  }
}

export async function initAuth(
  onLogin: (user: User) => void,
  onLogout: () => void,
): Promise<void> {
  try {
    const result = await getRedirectResult(auth);
  } catch (e) {
    console.error('redirect 결과 처리 실패:', e);
  }

  onAuthStateChanged(auth, (user) => {
    window.currentUser = user;
    window.firebaseReady = !!user;
    window.saveToFirebase = saveToFirebase;

    if (user) onLogin(user);
    else onLogout();
  });
}

// ── 계정 삭제 (Play 정책: 앱 안에서 계정과 데이터를 지울 수 있어야 함) ──
// 1) 실시간 동기화 중단  2) 가계 공유 정리(마지막 멤버면 공유 데이터까지 삭제)
// 3) 내가 게시한 공유 목표 삭제  4) 개인 문서(가계부, 건강) 삭제  5) 인증 계정 삭제
export type DeleteAccountResult = 'deleted' | 'cancelled' | 'failed';

export async function deleteAccount(): Promise<DeleteAccountResult> {
  const user = auth.currentUser;
  if (!user) return 'failed';
  if (unsubscribeSnapshot) { unsubscribeSnapshot(); unsubscribeSnapshot = null; }

  try {
    // 최근 로그인 확인을 먼저 받아 두면, 데이터만 지워지고 계정은 남는 상황을 피할 수 있다
    try {
      await reauthenticateWithPopup(user, provider);
    } catch (e) {
      const code = (e as { code?: string })?.code || '';
      if (code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request') return 'cancelled';
      // 팝업을 못 띄우는 환경이면 그대로 진행하고, 아래 deleteUser에서 재로그인 요구 시 실패 처리
    }

    const hCode = getCurrentHouseholdCode();
    if (hCode) {
      const metaRef = doc(db, 'households', hCode);
      const metaSnap = await getDoc(metaRef);
      if (metaSnap.exists()) {
        const members: string[] = metaSnap.data().members || [];
        if (members.length <= 1 && members.includes(user.uid)) {
          await deleteDoc(doc(db, 'households', hCode, 'data', 'main'));
          await deleteDoc(metaRef);
        } else {
          await leaveHousehold();
        }
      }
    }

    const goals = await getDocs(query(collection(db, 'sharedGoals'), where('publisherUid', '==', user.uid)));
    await Promise.all(goals.docs.map((d) => deleteDoc(d.ref)));

    await deleteDoc(doc(db, 'users', user.uid, 'data', 'main'));
    await deleteDoc(doc(db, 'users', user.uid, 'data', 'health'));
    await deleteDoc(doc(db, 'users', user.uid, 'data', 'growth'));

    await deleteUser(user);
    try { localStorage.clear(); } catch { /* 저장소 접근 불가 */ }
    return 'deleted';
  } catch (e) {
    console.warn('계정 삭제 실패:', e);
    return 'failed';
  }
}
