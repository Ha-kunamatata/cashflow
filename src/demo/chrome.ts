// ════════════════════════════════════════════════════════
// demo/chrome.ts — 둘러보기 중에만 보이는 것들
//  - 맨 위 얇은 띠: "둘러보는 중이에요" + 로그인
//  - 설정의 프로필 카드와 로그아웃 시트를 '둘러보기 끝내기'로 바꾼다
//  - 계정이 있어야 하는 기능(가계 공유, 계정 삭제)은 감춘다 (CSS: html.is-demo)
// ════════════════════════════════════════════════════════
import '../styles/demo.css';
import { exitDemo } from './mode';

const set = (id: string, text: string) => {
  const el = document.getElementById(id);
  if (el) el.textContent = text;
};

export function mountDemoChrome(): void {
  if (document.getElementById('demo-bar')) return;
  const bar = document.createElement('div');
  bar.id = 'demo-bar';
  bar.className = 'demo-bar';
  bar.setAttribute('role', 'region');
  bar.setAttribute('aria-label', '둘러보기 안내');
  bar.innerHTML = `<p><b>둘러보는 중이에요.</b><span>내 기록을 시작하려면 로그인해요</span></p>
    <button type="button" class="demo-login" id="btn-demo-login">로그인</button>`;
  document.body.prepend(bar);
  bar.querySelector('button')?.addEventListener('click', () => exitDemo());

  // 프로필 (탑바 아바타, 설정 카드, 프로필 시트)
  window.currentUser = { displayName: '둘러보는 중', email: '예시 기록이에요. 끝내면 모두 지워져요' };
  set('user-avatar-text', '둘');
  set('settings-profile-avatar', '둘');
  set('settings-profile-name', '둘러보는 중');
  set('settings-profile-email', '예시 기록이에요. 끝내면 모두 지워져요');
  const signoutBtn = document.getElementById('btn-settings-signout');
  if (signoutBtn) {
    const label = [...signoutBtn.childNodes].reverse().find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
    if (label) label.textContent = ' 둘러보기 끝내기';
  }
  const profileSignout = document.querySelector('#btn-confirm-signout span');
  if (profileSignout) profileSignout.textContent = '둘러보기 끝내기';
  const sheet = document.getElementById('signout-sheet');
  if (sheet) {
    const title = sheet.querySelector('.sheet-title');
    const sub = sheet.querySelector('.sheet-sub');
    if (title) title.textContent = '둘러보기를 끝낼까요?';
    if (sub) sub.textContent = '여기서 바꾼 기록까지 모두 지워지고 처음 화면으로 돌아가요.';
    set('btn-signout-confirm', '끝내기');
  }
}
