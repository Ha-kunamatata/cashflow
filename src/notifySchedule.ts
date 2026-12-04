// 앱을 안 열어도 알림이 가게: 보낼 알림 목록을 캐시에 적어 두면 서비스 워커가
// 하루 한 번(주기적 백그라운드 동기화) 깨어나 그날 몫을 보낸다. 지원 안 하는 브라우저는
// 앱을 열 때 보내는 기존 방식만 쓴다.

export const NOTE_CACHE = 'jalsalja-notif';
const SCHEDULE_URL = '/__notif/schedule';
const SENT_URL = '/__notif/sent';
const SYNC_TAG = 'jalsalja-daily';

export interface ScheduledNote {
  key: string;
  /** 보낼 날 (YYYY-MM-DD, 기기 시간) */
  at: string;
  title: string;
  body: string;
  url?: string;
}

async function reg(): Promise<ServiceWorkerRegistration | null> {
  try { return (await navigator.serviceWorker?.getRegistration()) || null; } catch { return null; }
}

async function readJson<T>(url: string, fallback: T): Promise<T> {
  try {
    const r = await (await caches.open(NOTE_CACHE)).match(url);
    return r ? ((await r.json()) as T) : fallback;
  } catch { return fallback; }
}

async function writeJson(url: string, v: unknown): Promise<void> {
  try {
    await (await caches.open(NOTE_CACHE)).put(url, new Response(JSON.stringify(v), { headers: { 'Content-Type': 'application/json' } }));
  } catch { /* 저장소를 못 쓰면 앱을 열 때만 알린다 */ }
}

/** 알림 한 개 보내기. 안드로이드 크롬은 new Notification()을 막으므로 서비스 워커로 띄운다. */
export async function showNote(key: string, title: string, body: string, url = '/'): Promise<void> {
  const opts: NotificationOptions = { body, icon: '/icon-192.png', tag: key, data: { url } };
  const r = await reg();
  try {
    if (r) await r.showNotification(title, opts);
    else new Notification(title, opts);
  } catch { return; }
  const sent = await readJson<Record<string, string>>(SENT_URL, {});
  sent[key] = new Date().toISOString().slice(0, 10);
  await writeJson(SENT_URL, sent);
}

/** 앞으로 보낼 알림 목록을 통째로 바꾼다 */
export async function saveSchedule(items: ScheduledNote[]): Promise<void> {
  if (typeof caches === 'undefined') return;
  await writeJson(SCHEDULE_URL, items.slice(0, 60));
  const r = await reg();
  const ps = (r as unknown as { periodicSync?: { register(tag: string, o: { minInterval: number }): Promise<void> } } | null)?.periodicSync;
  if (!ps) return;
  try {
    const st = await navigator.permissions.query({ name: 'periodic-background-sync' as PermissionName });
    if (st.state !== 'granted') return;
    await ps.register(SYNC_TAG, { minInterval: 12 * 3600 * 1000 });
  } catch { /* 설치 안 한 웹 등은 지원 안 함 */ }
}

/** 알림을 끄거나 로그아웃할 때 */
export async function clearSchedule(): Promise<void> {
  if (typeof caches === 'undefined') return;
  try { await caches.delete(NOTE_CACHE); } catch { /* 무시 */ }
}
