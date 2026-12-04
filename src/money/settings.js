// ════════════════════════════════════════════════════════
// money/settings.js — 설정(가계 공유)
// ════════════════════════════════════════════════════════
import { getCurrentHouseholdCode, getHouseholdMeta } from '../cloud';
import { escapeHtml } from '../utils';

// 가계 공유 섹션
// ════════════════════════════════════════════════════════
export async function renderHouseholdSection() {
  const el = document.getElementById('household-section');
  if (!el) return;
  const code = getCurrentHouseholdCode();
  if (!code) {
    el.innerHTML = `
      <div style="font-size:var(--fs-caption);color:var(--text2);margin-bottom:12px;line-height:1.7">
        커플이나 가족과 같은 가계부를 공유하세요.<br>한 명이 코드를 생성하면 다른 사람이 참여할 수 있어요.
      </div>
      <div style="display:flex;flex-direction:column;gap:8px">
        <button class="btn btn-primary" id="btn-create-household" style="min-height:44px;padding:12px;font-size:var(--fs-body-sm);font-family:var(--font);display:flex;align-items:center;gap:8px;justify-content:center"><div class="ripple-container"></div>공유 코드 만들기</button>
        <div style="display:flex;gap:8px">
          <input class="form-input" id="household-join-code" placeholder="코드 입력 (6자리)" maxlength="6" style="flex:1;text-transform:uppercase;font-family:var(--mono);font-size:var(--fs-body-sm);text-align:center;letter-spacing:3px">
          <button class="btn btn-ghost" id="btn-join-household" style="padding:12px 16px;font-size:var(--fs-label);white-space:nowrap">참여</button>
        </div>
      </div>`;
    return;
  }
  const meta = await getHouseholdMeta() || {};
  const isOwner = meta.ownerId === window.currentUser?.uid;
  const memberStr = (meta.memberNames || []).join(', ') || '-';
  el.innerHTML = `
    <div style="display:flex;align-items:center;gap:10px;padding:10px 12px;background:color-mix(in srgb, var(--accent) 12%, transparent);border:1px solid color-mix(in srgb, var(--accent) 30%, transparent);border-radius:12px;margin-bottom:12px">
      <span style="font-size:20px"></span>
      <div>
        <div style="font-size:var(--fs-caption);font-weight:700;color:var(--accent2)">공유 모드 활성 ${isOwner ? '(방장)' : '(멤버)'}</div>
        <div style="font-size:var(--fs-micro);color:var(--text3);margin-top:2px">코드: <span style="font-family:var(--mono);font-weight:700;color:var(--text);letter-spacing:2px">${code}</span></div>
      </div>
      <button id="btn-copy-household-code" style="margin-left:auto;padding:4px 10px;background:color-mix(in srgb, var(--accent) 20%, transparent);border:1px solid color-mix(in srgb, var(--accent) 30%, transparent);border-radius:8px;color:var(--accent2);font-size:var(--fs-micro);cursor:pointer">복사</button>
    </div>
    <div style="font-size:var(--fs-micro);color:var(--text3);margin-bottom:12px">멤버: ${escapeHtml(memberStr)}</div>
    <button class="btn" id="btn-leave-household" style="padding:10px;background:color-mix(in srgb, var(--red2) 10%, transparent);border:1px solid color-mix(in srgb, var(--red2) 20%, transparent);color:var(--red2);border-radius:12px;font-size:var(--fs-label);font-family:var(--font);width:100%;display:flex;align-items:center;gap:8px;justify-content:center">${isOwner ? '공유 모드 종료' : '가계에서 나가기'}</button>`;
}
