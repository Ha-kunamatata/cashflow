// ════════════════════════════════════════════════
// sw.js — Cash Flow PWA Service Worker (Vite build)
// ════════════════════════════════════════════════
// Vite가 매 빌드마다 hashed 파일명을 생성하므로 precache 리스트는 사용하지 않고
// 런타임 캐싱만 합니다. HTML은 항상 네트워크 우선, 나머지는 stale-while-revalidate.
const CACHE = 'cashflow-runtime-v37';
// 알림 예약 목록 (앱이 적고 여기서 읽는다). 버전이 바뀌어도 지우지 않는다.
const NOTE_CACHE = 'jalsalja-notif';

// 앱 껍데기(첫 화면)를 미리 캐시해, 한 번 설치한 뒤에는 오프라인에서도 열리게 한다
const SHELL = ['/', '/manifest.json', '/icon-192.png'];

self.addEventListener('install', e => {
  self.skipWaiting();
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(SHELL)).catch(() => {}));
});

self.addEventListener('activate', e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k !== CACHE && k !== NOTE_CACHE).map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);

  // 같은 출처의 GET 요청만 캐시한다 (Firebase, Gemini 등 외부 요청은 그대로 통과)
  if (e.request.method !== 'GET') return;
  if (url.origin !== self.location.origin) return;

  // HTML: 네트워크 우선 → 실패 시 캐시 (최신 HTML 보장)
  const isDoc = e.request.mode === 'navigate' || url.pathname === '/' || url.pathname.endsWith('.html');
  if (isDoc) {
    e.respondWith(
      fetch(e.request)
        .then(res => {
          if (res.ok) {
            const clone = res.clone();
            caches.open(CACHE).then(c => c.put(e.request, clone));
          }
          return res;
        })
        .catch(() => caches.match(e.request).then(c => c || caches.match('/')))
    );
    return;
  }

  // 정적 에셋: stale-while-revalidate (캐시 즉시 반환 + 백그라운드 갱신)
  e.respondWith(
    caches.open(CACHE).then(c =>
      c.match(e.request).then(cached => {
        const fetched = fetch(e.request).then(res => {
          if (res.ok) c.put(e.request, res.clone());
          return res;
        }).catch(() => cached);
        return cached || fetched;
      })
    )
  );
});

// ── 예약 알림: 하루 한 번 깨어나 오늘 보낼 몫을 보낸다 ──
function localDay(d) {
  const p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

function localTime(d) {
  const p = n => String(n).padStart(2, '0');
  return `${p(d.getHours())}:${p(d.getMinutes())}`;
}

// src/notifySchedule.ts의 isDue와 같은 규칙 (바꾸면 둘 다).
// 시각(time)이 있으면 그날 그 시각부터, 약속한 날이 지났으면 until까지 낮(08:00~21:59)에만
function isDue(it, now, sent) {
  if (!it || sent[it.key]) return false;
  const today = localDay(now), hm = localTime(now);
  if (today === it.at) return !it.time || hm >= it.time;
  if (today < it.at || !it.until || today > it.until) return false;
  return hm >= '08:00' && hm < '22:00';
}

async function fireDueNotes() {
  const c = await caches.open(NOTE_CACHE);
  const r = await c.match('/__notif/schedule');
  if (!r) return;
  const items = await r.json().catch(() => []);
  const sentRes = await c.match('/__notif/sent');
  const sent = sentRes ? await sentRes.json().catch(() => ({})) : {};
  const now = new Date();
  const today = localDay(now);
  let changed = false;
  for (const it of items) {
    if (!isDue(it, now, sent)) continue;
    try {
      await self.registration.showNotification(it.title, {
        body: it.body, icon: '/icon-192.png', tag: it.key, data: { url: it.url || '/' },
      });
      sent[it.key] = today;
      changed = true;
    } catch { /* 권한이 없으면 조용히 넘어간다 */ }
  }
  if (!changed) return;
  // 오래된 기록은 정리
  const cutoff = localDay(new Date(Date.now() - 60 * 86400000));
  for (const k of Object.keys(sent)) if (sent[k] < cutoff) delete sent[k];
  await c.put('/__notif/sent', new Response(JSON.stringify(sent), { headers: { 'Content-Type': 'application/json' } }));
}

self.addEventListener('periodicsync', e => {
  if (e.tag === 'jalsalja-daily') e.waitUntil(fireDueNotes());
});

self.addEventListener('notificationclick', e => {
  e.notification.close();
  const url = (e.notification.data && e.notification.data.url) || '/';
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const open = wins.find(w => new URL(w.url).origin === self.location.origin);
    if (open) {
      await open.focus();
      open.postMessage({ type: 'notif-open', url });
      return;
    }
    await self.clients.openWindow(url);
  })());
});
