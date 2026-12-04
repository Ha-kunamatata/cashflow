// ════════════════════════════════════════════════════════
// lock.ts — 앱 잠금 (PIN 4자리 + 지문, 얼굴)
//  이 기기에만 저장된다. PIN은 PBKDF2(SHA-256)로 늘려 해시만 저장하고,
//  지문, 얼굴은 기기의 생체 인증(WebAuthn 플랫폼 인증기)으로 확인한다.
//  잠금은 화면을 가리는 장치이고, 데이터는 계정 로그인으로 보호된다.
// ════════════════════════════════════════════════════════
import './styles/lock.css';
import { confirmDialog } from './utils';

const KEY = 'jalsalja_lock';
const FAIL_KEY = 'jalsalja_lock_fail';
const PIN_LEN = 4;
const ITER = 150000;

export interface LockConfig {
  v: 1;
  salt: string;
  hash: string;
  iter: number;
  /** 생체 인증 자격 증명 ID (base64url) */
  bio: string | null;
  /** 백그라운드에서 이만큼(초) 지나면 다시 잠근다 */
  after: number;
}

// ───────── 저장 ─────────
export function getLock(): LockConfig | null {
  try {
    const raw = localStorage.getItem(KEY);
    const c = raw ? (JSON.parse(raw) as LockConfig) : null;
    return c && c.hash && c.salt ? c : null;
  } catch { return null; }
}
function saveLock(c: LockConfig | null) {
  try {
    if (c) localStorage.setItem(KEY, JSON.stringify(c));
    else localStorage.removeItem(KEY);
  } catch { /* 저장 불가 */ }
  document.dispatchEvent(new CustomEvent('lock:change'));
}
export const lockEnabled = () => !!getLock();

// ───────── 암호 ─────────
const b64 = (buf: ArrayBuffer | Uint8Array) => {
  const bytes = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  let s = '';
  for (const x of bytes) s += String.fromCharCode(x);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
};
const unb64 = (s: string) => {
  const t = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(t, (c) => c.charCodeAt(0));
};

export async function hashPin(pin: string, salt: Uint8Array, iter = ITER): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pin), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: salt as BufferSource, iterations: iter }, key, 256);
  return b64(bits);
}

/** 길이를 드러내지 않는 비교 */
function same(a: string, b: string) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

async function checkPin(pin: string): Promise<boolean> {
  const c = getLock();
  if (!c) return true;
  return same(await hashPin(pin, unb64(c.salt), c.iter), c.hash);
}

async function makeConfig(pin: string, prev: LockConfig | null): Promise<LockConfig> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  return { v: 1, salt: b64(salt), hash: await hashPin(pin, salt), iter: ITER, bio: prev?.bio ?? null, after: prev?.after ?? 0 };
}

/** 쉽게 맞힐 수 있는 PIN (같은 숫자, 연속 숫자, 흔한 조합) */
export function weakPin(pin: string): boolean {
  if (/^(\d)\1+$/.test(pin)) return true;
  const up = '01234567890', down = '09876543210';
  if (up.includes(pin) || down.includes(pin)) return true;
  return ['1212', '1004', '2580', '0852', '1122', '6969', '4321'].includes(pin);
}

// ───────── 실패 제한 ─────────
interface Fail { n: number; until: number }
function getFail(): Fail {
  try { return JSON.parse(localStorage.getItem(FAIL_KEY) || '') as Fail; } catch { return { n: 0, until: 0 }; }
}
function setFail(f: Fail | null) {
  try { if (f) localStorage.setItem(FAIL_KEY, JSON.stringify(f)); else localStorage.removeItem(FAIL_KEY); } catch { /* 저장 불가 */ }
}
/** 5번 틀리면 30초, 그 뒤로 한 번 틀릴 때마다 두 배 (최대 15분) */
export function lockoutMs(n: number): number {
  if (n < 5) return 0;
  return Math.min(15 * 60_000, 30_000 * 2 ** (n - 5));
}

// ───────── 생체 인증 ─────────
export async function bioAvailable(): Promise<boolean> {
  try {
    return !!window.PublicKeyCredential && await PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable();
  } catch { return false; }
}

async function bioRegister(): Promise<string | null> {
  try {
    const cred = await navigator.credentials.create({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        rp: { name: '잘살자', id: location.hostname },
        user: { id: crypto.getRandomValues(new Uint8Array(16)), name: '잘살자 잠금', displayName: '잘살자 잠금' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
        authenticatorSelection: { authenticatorAttachment: 'platform', userVerification: 'required', residentKey: 'discouraged' },
        timeout: 60000,
        attestation: 'none',
      },
    }) as PublicKeyCredential | null;
    return cred ? b64(cred.rawId) : null;
  } catch { return null; }
}

async function bioVerify(id: string): Promise<boolean> {
  try {
    const r = await navigator.credentials.get({
      publicKey: {
        challenge: crypto.getRandomValues(new Uint8Array(32)),
        allowCredentials: [{ type: 'public-key', id: unb64(id) as BufferSource, transports: ['internal'] }],
        userVerification: 'required',
        timeout: 60000,
        rpId: location.hostname,
      },
    }) as PublicKeyCredential | null;
    // 생체 인증을 거친 응답인지 (authenticatorData의 UV 비트)
    const data = r && new Uint8Array((r.response as AuthenticatorAssertionResponse).authenticatorData);
    return !!data && data.length > 32 && (data[32] & 0x04) !== 0;
  } catch { return false; }
}

// ───────── 화면 ─────────
type Mode = 'unlock' | 'setup' | 'confirm' | 'verify';
let el: HTMLDivElement | null = null;
let mode: Mode = 'unlock';
let entry = '';
let firstPin = '';
let busy = false;
let resolver: ((ok: boolean) => void) | null = null;
let countdown: ReturnType<typeof setInterval> | null = null;

const MARK = '<svg viewBox="-14 -6 372 126" aria-hidden="true"><path d="M6 10H94M50 10Q48 70 6 104M50 10Q52 70 94 104M172 8Q170 68 128 104M172 8Q174 68 216 104M250 10H338M294 10Q292 70 250 104M294 10Q296 70 338 104" fill="none" stroke="currentColor" stroke-width="26" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const FP = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 11v3M8.5 8.5A5 5 0 0117 12v1.5M7 12a5 5 0 01.4-2M7 15.5c.3 2 1.3 3.5 2.5 4.5M17 16.5c-.4 1.5-1 2.7-1.8 3.5M12 17.5c0 1.3-.4 2.5-1 3.5M14.5 14c0 3-.5 5-1.5 6.5M3.5 9a9 9 0 0117 0M5 18c-.6-1.4-1-3-1-5"/></svg>';
const BACK = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M21 5H9l-6 7 6 7h12a1 1 0 001-1V6a1 1 0 00-1-1zM17 9l-6 6M11 9l6 6"/></svg>';

const TITLE: Record<Mode, string> = {
  unlock: 'PIN을 입력해 주세요',
  setup: '새 PIN 4자리를 정해 주세요',
  confirm: '한 번 더 입력해 주세요',
  verify: '지금 PIN을 입력해 주세요',
};

function build() {
  el = document.createElement('div');
  el.id = 'app-lock';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-modal', 'true');
  el.setAttribute('aria-label', '앱 잠금');
  el.innerHTML = `
    <div class="lk-box">
      <div class="lk-mark">${MARK}</div>
      <div class="lk-title" id="lk-title" aria-live="polite"></div>
      <div class="lk-dots" aria-hidden="true">${'<i></i>'.repeat(PIN_LEN)}</div>
      <div class="lk-msg" id="lk-msg" aria-live="assertive"></div>
      <div class="lk-pad">
        ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button type="button" data-lk="${n}">${n}</button>`).join('')}
        <button type="button" class="lk-fn" data-lk="bio" aria-label="지문이나 얼굴로 열기">${FP}</button>
        <button type="button" data-lk="0">0</button>
        <button type="button" class="lk-fn" data-lk="del" aria-label="지우기">${BACK}</button>
      </div>
      <div class="lk-foot"><button type="button" class="lk-link" data-lk="forgot">PIN을 잊었어요</button><button type="button" class="lk-link" data-lk="cancel">취소</button></div>
    </div>`;
  el.addEventListener('click', onPad);
  document.addEventListener('keydown', onKey);
  document.body.appendChild(el);
}

function paint(msg = '') {
  if (!el) return;
  el.dataset.mode = mode;
  (el.querySelector('#lk-title') as HTMLElement).textContent = TITLE[mode];
  el.querySelectorAll('.lk-dots i').forEach((d, i) => d.classList.toggle('on', i < entry.length));
  (el.querySelector('#lk-msg') as HTMLElement).textContent = msg;
  const c = getLock();
  (el.querySelector('[data-lk="bio"]') as HTMLElement).style.visibility = mode === 'unlock' && c?.bio ? 'visible' : 'hidden';
  (el.querySelector('[data-lk="forgot"]') as HTMLElement).hidden = mode !== 'unlock';
  (el.querySelector('[data-lk="cancel"]') as HTMLElement).hidden = mode === 'unlock';
}

function shake(msg: string) {
  entry = '';
  paint(msg);
  el?.querySelector('.lk-dots')?.classList.remove('shake');
  void (el?.querySelector('.lk-dots') as HTMLElement | null)?.offsetWidth;
  el?.querySelector('.lk-dots')?.classList.add('shake');
  try { navigator.vibrate?.([30, 40, 30]); } catch { /* 미지원 */ }
}

function cooldownLeft() {
  const f = getFail();
  return Math.max(0, f.until - Date.now());
}

function startCountdown() {
  if (countdown) clearInterval(countdown);
  const tick = () => {
    const left = cooldownLeft();
    if (left <= 0) { if (countdown) clearInterval(countdown); countdown = null; el?.classList.remove('cooling'); paint(''); return; }
    el?.classList.add('cooling');
    paint(`여러 번 틀렸어요. ${Math.ceil(left / 1000)}초 뒤에 다시 해 주세요`);
  };
  tick();
  countdown = setInterval(tick, 1000);
}

function close(ok: boolean) {
  if (!el) return;
  el.classList.add('out');
  document.body.classList.remove('app-locked');
  const node = el;
  setTimeout(() => node.remove(), 220);
  el = null;
  entry = '';
  firstPin = '';
  document.removeEventListener('keydown', onKey);
  if (countdown) { clearInterval(countdown); countdown = null; }
  const r = resolver;
  resolver = null;
  r?.(ok);
}

async function submit() {
  if (busy) return;
  const pin = entry;
  if (mode === 'setup') {
    if (weakPin(pin)) return shake('너무 쉬운 PIN이에요. 다른 숫자로 해 주세요');
    firstPin = pin; entry = ''; mode = 'confirm'; paint(); return;
  }
  if (mode === 'confirm') {
    if (pin !== firstPin) { mode = 'setup'; firstPin = ''; return shake('두 번 입력한 PIN이 달라요. 처음부터 다시 해 주세요'); }
    busy = true;
    saveLock(await makeConfig(pin, getLock()));
    busy = false;
    close(true);
    return;
  }
  if (cooldownLeft() > 0) { entry = ''; startCountdown(); return; }
  busy = true;
  const ok = await checkPin(pin);
  busy = false;
  if (ok) { setFail(null); close(true); return; }
  const f = getFail();
  const n = f.n + 1;
  setFail({ n, until: Date.now() + lockoutMs(n) });
  if (lockoutMs(n)) { shake(''); startCountdown(); }
  else shake(n >= 3 ? `PIN이 맞지 않아요 (${5 - n}번 더 틀리면 잠시 막혀요)` : 'PIN이 맞지 않아요');
}

function press(k: string) {
  if (busy || el?.classList.contains('cooling')) return;
  if (k === 'del') { entry = entry.slice(0, -1); paint(); return; }
  if (!/^\d$/.test(k) || entry.length >= PIN_LEN) return;
  entry += k;
  paint();
  if (entry.length === PIN_LEN) setTimeout(() => void submit(), 90);
}

async function tryBio() {
  const c = getLock();
  if (!c?.bio || mode !== 'unlock' || busy) return;
  busy = true;
  const ok = await bioVerify(c.bio);
  busy = false;
  if (ok) { setFail(null); close(true); }
}

function onPad(e: Event) {
  const b = (e.target as HTMLElement).closest<HTMLElement>('[data-lk]');
  if (!b) return;
  const k = b.dataset.lk!;
  if (k === 'bio') { void tryBio(); return; }
  if (k === 'cancel') { close(false); return; }
  if (k === 'forgot') { void forgot(); return; }
  press(k);
}

function onKey(e: KeyboardEvent) {
  if (!el) return;
  // 확인 창이 떠 있으면 숫자와 Esc는 그 창 몫이다
  if (document.getElementById('app-dialog')?.classList.contains('show')) return;
  if (/^\d$/.test(e.key)) { press(e.key); e.preventDefault(); }
  else if (e.key === 'Backspace') { press('del'); e.preventDefault(); }
  else if (e.key === 'Escape' && mode !== 'unlock') close(false);
}

let onForgot: (() => Promise<void>) | null = null;
/** PIN을 잊었을 때: 로그아웃하면 잠금이 풀린다 (기록은 계정에 남아 있다) */
async function forgot() {
  const ok = await confirmDialog({
    title: '로그아웃할까요?',
    body: '로그아웃하면 잠금이 풀려요. 기록은 계정에 저장돼 있어서 다시 로그인하면 그대로예요.',
    ok: '로그아웃',
  });
  if (!ok) return;
  saveLock(null);
  setFail(null);
  close(true);
  await onForgot?.();
}

function open(m: Mode): Promise<boolean> {
  if (el) { mode = m; entry = ''; paint(); return new Promise((r) => { resolver = r; }); }
  mode = m;
  entry = '';
  build();
  document.body.classList.add('app-locked');
  paint();
  if (m === 'unlock' && cooldownLeft() > 0) startCountdown();
  return new Promise((r) => { resolver = r; });
}

// ───────── 공개 동작 ─────────
let hiddenAt = 0;

/** 잠그기 (이미 잠겨 있으면 그대로) */
export function lockNow() {
  if (!lockEnabled() || (el && mode === 'unlock')) return;
  if (el) close(false);
  void open('unlock');
  // 안드로이드 크롬은 사용자 동작 없이도 생체 인증 창을 띄울 수 있다
  if (getLock()?.bio && document.visibilityState === 'visible') setTimeout(() => void tryBio(), 250);
}

export const isLocked = () => !!el && mode === 'unlock';

/** 앱 시작 직후 한 번: 잠금이 켜져 있으면 바로 가리고, 백그라운드 복귀를 지켜본다 */
export function initLock(opts: { onForgot: () => Promise<void> }) {
  onForgot = opts.onForgot;
  if (lockEnabled()) lockNow();
  document.addEventListener('visibilitychange', () => {
    const c = getLock();
    if (!c) return;
    if (document.visibilityState === 'hidden') {
      hiddenAt = Date.now();
      // 바로 잠그는 설정이면 최근 앱 화면 미리보기에도 내용이 안 보이게 지금 가린다
      if (c.after === 0) lockNow();
    } else if (hiddenAt && Date.now() - hiddenAt >= c.after * 1000) {
      lockNow();
    } else if (isLocked() && c.bio) {
      setTimeout(() => void tryBio(), 250);
    }
  });
}

/** 잠금 켜기: PIN 두 번 입력 */
export async function enableLock(): Promise<boolean> {
  return open('setup');
}

/** PIN 바꾸기: 지금 PIN 확인 후 새 PIN */
export async function changePin(): Promise<boolean> {
  if (!(await open('verify'))) return false;
  return open('setup');
}

/** 잠금 끄기: 지금 PIN 확인 */
export async function disableLock(): Promise<boolean> {
  if (!(await open('verify'))) return false;
  saveLock(null);
  setFail(null);
  return true;
}

export async function setBio(on: boolean): Promise<boolean> {
  const c = getLock();
  if (!c) return false;
  if (!on) { saveLock({ ...c, bio: null }); return true; }
  const id = await bioRegister();
  if (!id) return false;
  saveLock({ ...getLock()!, bio: id });
  return true;
}

export function setLockAfter(sec: number) {
  const c = getLock();
  if (c) saveLock({ ...c, after: sec });
}
