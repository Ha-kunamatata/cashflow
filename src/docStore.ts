// ════════════════════════════════════════════════════════
// docStore.ts — 계정별 개인 문서 저장소 (건강, 성장 공용)
//  localStorage에 바로 쓰고, Firestore(users/{uid}/data/{name})와 실시간 동기화한다.
//  두 기기에서 고치면 updatedAt이 더 큰 쪽이 이긴다.
// ════════════════════════════════════════════════════════
import { savePersonalDoc, watchPersonalDoc } from './cloud';

export type SyncState = 'offline' | 'syncing' | 'synced' | 'error';

export interface DocStore<T extends { updatedAt: number }> {
  get(): T;
  syncState(): SyncState;
  commit(): boolean;
  replace(next: T): void;
  start(uid: string, onChange: (reason: 'sync' | 'first') => void): void;
  stop(): void;
}

export function createDocStore<T extends { updatedAt: number }>(opts: {
  name: 'health' | 'growth';
  localKey: (uid: string | null) => string;
  empty: () => T;
  normalize: (raw: unknown) => T;
  hasContent: (d: T) => boolean;
  /** 동기화 상태가 바뀔 때 알릴 이벤트 이름 */
  event: string;
}): DocStore<T> {
  let data: T = opts.empty();
  let currentUid: string | null = null;
  let unwatch: (() => void) | null = null;
  let saveTimer: ReturnType<typeof setTimeout> | null = null;
  let onRemote: ((reason: 'sync' | 'first') => void) | null = null;
  let state: SyncState = 'offline';

  const notify = () => document.dispatchEvent(new CustomEvent(opts.event));

  function readLocal(uid: string | null): T {
    try {
      const raw = localStorage.getItem(opts.localKey(uid));
      return raw ? opts.normalize(JSON.parse(raw)) : opts.empty();
    } catch {
      return opts.empty();
    }
  }

  function writeLocal(): boolean {
    try {
      localStorage.setItem(opts.localKey(currentUid), JSON.stringify(data));
      return true;
    } catch {
      return false;
    }
  }

  function pushCloud(delay = 700) {
    if (!currentUid) return;
    if (saveTimer) clearTimeout(saveTimer);
    state = 'syncing';
    saveTimer = setTimeout(async () => {
      saveTimer = null;
      const ok = await savePersonalDoc(opts.name, data);
      state = ok ? 'synced' : 'error';
      notify();
    }, delay);
  }

  function commit(): boolean {
    data.updatedAt = Date.now();
    const ok = writeLocal();
    pushCloud();
    return ok;
  }

  function stop() {
    if (saveTimer) {
      clearTimeout(saveTimer);
      saveTimer = null;
      if (currentUid) void savePersonalDoc(opts.name, data); // 마지막 변경 유실 방지
    }
    unwatch?.();
    unwatch = null;
    currentUid = null;
    onRemote = null;
    state = 'offline';
    data = opts.empty();
  }

  function start(uid: string, onChange: (reason: 'sync' | 'first') => void) {
    stop();
    currentUid = uid;
    onRemote = onChange;
    data = readLocal(uid);
    state = 'syncing';
    let first = true;
    unwatch = watchPersonalDoc(opts.name, (remote, exists) => {
      if (currentUid !== uid) return;
      const isFirst = first;
      first = false;
      if (!exists) {
        // 클라우드에 아직 없음 → 이 기기 데이터를 올린다
        if (opts.hasContent(data)) pushCloud(0);
        else state = 'synced';
        onRemote?.('first');
        return;
      }
      const r = opts.normalize(remote);
      if (r.updatedAt > data.updatedAt) {
        data = r;
        writeLocal();
        state = 'synced';
        onRemote?.(isFirst ? 'first' : 'sync');
      } else if (r.updatedAt < data.updatedAt) {
        pushCloud(0); // 오프라인 중 바꾼 내용이 더 최신
      } else {
        state = 'synced';
        if (isFirst) onRemote?.('first');
      }
      notify();
    });
  }

  return {
    get: () => data,
    syncState: () => state,
    commit,
    replace(next: T) { data = next; commit(); },
    start,
    stop,
  };
}
