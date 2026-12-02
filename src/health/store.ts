// 건강 데이터 저장소: 계정별 localStorage + Firestore 실시간 동기화
import { emptyHealth, hasContent, normalizeHealth, type HealthData } from './model';
import { saveHealthToFirebase, watchHealth } from '../firebase';

const keyFor = (uid: string | null) => `lifemgr_health_${uid || 'local'}`;

let data: HealthData = emptyHealth();
let currentUid: string | null = null;
let unwatch: (() => void) | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let onRemote: ((reason: 'sync' | 'first') => void) | null = null;
let syncState: 'offline' | 'syncing' | 'synced' | 'error' = 'offline';

export const getHealth = (): HealthData => data;
export const getSyncState = () => syncState;

function readLocal(uid: string | null): HealthData {
  try {
    const raw = localStorage.getItem(keyFor(uid));
    return raw ? normalizeHealth(JSON.parse(raw)) : emptyHealth();
  } catch {
    return emptyHealth();
  }
}

function writeLocal(): boolean {
  try {
    localStorage.setItem(keyFor(currentUid), JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
}

function pushCloud(delay = 700) {
  if (!currentUid) return;
  if (saveTimer) clearTimeout(saveTimer);
  syncState = 'syncing';
  saveTimer = setTimeout(async () => {
    saveTimer = null;
    const ok = await saveHealthToFirebase(data);
    syncState = ok ? 'synced' : 'error';
    document.dispatchEvent(new CustomEvent('health:sync'));
  }, delay);
}

/** 변경 확정: 로컬 저장 + 클라우드 업로드 예약 */
export function commitHealth(): boolean {
  data.updatedAt = Date.now();
  const ok = writeLocal();
  pushCloud();
  return ok;
}

/** 통째로 교체 (실행 취소·백업 불러오기) */
export function replaceHealth(next: HealthData) {
  data = next;
  commitHealth();
}

/** 로그인: 계정 데이터 불러오고 실시간 동기화 시작 */
export function startHealthSession(uid: string, onChange: (reason: 'sync' | 'first') => void) {
  stopHealthSession();
  currentUid = uid;
  onRemote = onChange;
  data = readLocal(uid);
  syncState = 'syncing';
  let first = true;
  unwatch = watchHealth((remote, exists) => {
    if (currentUid !== uid) return;
    const isFirst = first;
    first = false;
    if (!exists) {
      // 클라우드에 아직 없음 → 이 기기 데이터를 올린다
      if (hasContent(data)) pushCloud(0);
      else syncState = 'synced';
      onRemote?.('first');
      return;
    }
    const r = normalizeHealth(remote);
    if (r.updatedAt > data.updatedAt) {
      data = r;
      writeLocal();
      syncState = 'synced';
      onRemote?.(isFirst ? 'first' : 'sync');
    } else if (r.updatedAt < data.updatedAt) {
      pushCloud(0); // 오프라인 중 바꾼 내용이 더 최신
    } else {
      syncState = 'synced';
      if (isFirst) onRemote?.('first');
    }
    document.dispatchEvent(new CustomEvent('health:sync'));
  });
}

export function stopHealthSession() {
  if (saveTimer) {
    clearTimeout(saveTimer);
    saveTimer = null;
    if (currentUid) void saveHealthToFirebase(data); // 마지막 변경 유실 방지
  }
  unwatch?.();
  unwatch = null;
  currentUid = null;
  onRemote = null;
  syncState = 'offline';
  data = emptyHealth();
}
