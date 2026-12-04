// 설정 화면의 앱 잠금 카드
import { getLock, enableLock, disableLock, changePin, setBio, setLockAfter, bioAvailable } from './lock';
import { showBadge as showToast, confirmDialog } from './utils';

const $ = (id: string) => document.getElementById(id);

async function paint() {
  const c = getLock();
  const toggle = $('lock-toggle');
  if (!toggle) return;
  toggle.setAttribute('aria-checked', String(!!c));
  ($('lock-sub') as HTMLElement).hidden = !c;
  const bioOk = await bioAvailable();
  ($('lock-bio-row') as HTMLElement).hidden = !c || !bioOk;
  $('lock-bio')?.setAttribute('aria-checked', String(!!c?.bio));
  const after = $('lock-after') as HTMLSelectElement | null;
  if (after && c) after.value = String(c.after);
  const sub = $('lock-status-sub');
  if (sub) sub.textContent = c ? `켜져 있어요. ${c.bio ? 'PIN이나 지문, 얼굴로 열어요.' : 'PIN으로 열어요.'} 이 기기에만 적용돼요` : '앱을 열 때 4자리 PIN을 물어요. 이 기기에만 적용돼요';
}

export function initLockSettings() {
  $('lock-toggle')?.addEventListener('click', async () => {
    if (getLock()) {
      if (await disableLock()) showToast('앱 잠금을 껐어요');
    } else if (await enableLock()) {
      showToast('앱 잠금을 켰어요');
      if (await bioAvailable() && await confirmDialog({ title: '지문이나 얼굴로도 열 수 있게 할까요?', body: 'PIN은 그대로 쓸 수 있어요.', ok: '쓸게요', cancel: '나중에' })) {
        showToast((await setBio(true)) ? '지문, 얼굴 잠금 해제를 켰어요' : '생체 인증을 등록하지 못했어요. PIN으로 열 수 있어요');
      }
    }
    void paint();
  });
  $('lock-bio')?.addEventListener('click', async () => {
    const on = !getLock()?.bio;
    const ok = await setBio(on);
    showToast(on ? (ok ? '지문, 얼굴 잠금 해제를 켰어요' : '생체 인증을 등록하지 못했어요') : '지문, 얼굴 잠금 해제를 껐어요');
    void paint();
  });
  $('lock-after')?.addEventListener('change', (e) => {
    setLockAfter(Number((e.target as HTMLSelectElement).value));
    showToast('저장했어요');
  });
  $('lock-change')?.addEventListener('click', async () => {
    if (await changePin()) showToast('PIN을 바꿨어요');
  });
  document.addEventListener('lock:change', () => void paint());
  void paint();
}
