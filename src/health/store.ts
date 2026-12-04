// 건강 데이터 저장소: 계정별 localStorage + Firestore 실시간 동기화
import { emptyHealth, hasContent, normalizeHealth, type HealthData } from './model';
import { createDocStore } from '../docStore';

const store = createDocStore<HealthData>({
  name: 'health',
  localKey: (uid) => `lifemgr_health_${uid || 'local'}`,
  empty: emptyHealth,
  normalize: normalizeHealth,
  hasContent,
  event: 'health:sync',
});

export const getHealth = (): HealthData => store.get();
export const getSyncState = () => store.syncState();
/** 변경 확정: 로컬 저장 + 클라우드 업로드 예약 */
export const commitHealth = (): boolean => store.commit();
/** 통째로 교체 (실행 취소, 백업 불러오기) */
export const replaceHealth = (next: HealthData) => store.replace(next);
/** 로그인: 계정 데이터 불러오고 실시간 동기화 시작 */
export const startHealthSession = (uid: string, onChange: (reason: 'sync' | 'first') => void) => store.start(uid, onChange);
export const stopHealthSession = () => store.stop();
