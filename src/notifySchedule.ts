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
  /** 보낼 시각 (HH:MM, 기기 시간). 없으면 그날 서비스 워커가 깨어날 때 */
  time?: string;
  /** 늦게라도 보낼 마지막 날 (YYYY-MM-DD). 없으면 at 하루만 */
  until?: string;
  /** 같은 묶음만 바꿀 때 쓰는 이름. 없으면 'money' (카드값, 대출) */
  group?: string;
}

/** 늦게 보낼 때(약속한 날이 지났을 때)는 이 시각 사이에만 보낸다. 새벽에 울리지 않게 */
export const LATE_FROM = '08:00';
export const LATE_UNTIL = '22:00';

const pad2 = (n: number) => String(n).padStart(2, '0');
export const localDay = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
export const localTime = (d: Date) => `${pad2(d.getHours())}:${pad2(d.getMinutes())}`;

/**
 * 지금 보내야 하나. public/sw.js의 isDue와 같은 규칙이다 (바꾸면 둘 다).
 *  시각이 없으면 그날 아무 때나. 시각이 있으면 그날 그 시각부터.
 *  약속한 날이 지났으면 until까지, 낮(08:00~21:59)에만.
 */
export function isDue(n: Pick<ScheduledNote, 'key' | 'at' | 'time' | 'until'>, now: Date, sent: Record<string, string> = {}): boolean {
  if (!n || sent[n.key]) return false;
  const today = localDay(now), hm = localTime(now);
  if (today === n.at) return !n.time || hm >= n.time;
  if (today < n.at || !n.until || today > n.until) return false;
  return hm >= LATE_FROM && hm < LATE_UNTIL;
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

/** 이미 보낸 알림인지 (서비스 워커가 보낸 것 포함) */
export async function wasSent(key: string): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  return !!(await readJson<Record<string, string>>(SENT_URL, {}))[key];
}

/** 지금 적혀 있는 예약 목록 */
export async function readSchedule(): Promise<ScheduledNote[]> {
  if (typeof caches === 'undefined') return [];
  const v = await readJson<unknown>(SCHEDULE_URL, []);
  return Array.isArray(v) ? (v as ScheduledNote[]) : [];
}

/** 묶음 하나만 바꾼 새 목록 (다른 묶음은 그대로). 날짜순, 60개까지 */
export function mergeGroup(current: ScheduledNote[], group: string, items: ScheduledNote[]): ScheduledNote[] {
  const keep = current.filter((it) => it && (it.group || 'money') !== group);
  const add = items.map((it) => (group === 'money' && !it.group ? it : { ...it, group }));
  return [...keep, ...add].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).slice(0, 60);
}

// 앱 안에서 두 곳(카드값, 주간 한 문장)이 거의 동시에 적어도 서로 지우지 않게 줄을 세운다
let queue: Promise<void> = Promise.resolve();

/** 앞으로 보낼 알림 중 group 묶음을 바꾼다 (기본은 카드값과 대출) */
export function saveSchedule(items: ScheduledNote[], group = 'money'): Promise<void> {
  if (typeof caches === 'undefined') return Promise.resolve();
  queue = queue.then(() => writeGroup(items, group), () => writeGroup(items, group));
  return queue;
}

async function writeGroup(items: ScheduledNote[], group: string): Promise<void> {
  await writeJson(SCHEDULE_URL, mergeGroup(await readSchedule(), group, items));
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
