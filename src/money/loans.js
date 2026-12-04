// ════════════════════════════════════════════════════════
// money/loans.js — 대출 목록, 상세, 중도상환 시뮬레이터, 상환 순서 비교
// 계산은 src/loans.ts (순수 함수). 이 파일은 화면과 입력만 다룬다.
// ════════════════════════════════════════════════════════
import { removeWhere, restoreRemoved } from '../listUndo';
import { showUndo } from './undoToast';
import { icon } from './icons';
import { renderEntries } from './entries';
import { renderHome } from './home';
import { today, yyyymm, fmtShort, fmtFull, escapeHtml, uid, showBadge, toast, openSheet, closeSheet, closeSheetOutside } from '../utils';
import { state, save } from '../state';
import {
  LOAN_METHODS, loanStatus, loanTimeline, totalMonths, parseDate, simulatePrepay, fmtMonths,
  compareStrategies, toPayoffLoan, monthlyFixedIncome, debtRatio, similarFixedEntries, feeFactor,
  currentRate, upcomingRates, rateSensitivity, normalizeRateChanges, spareCashAdvice,
} from '../loans';
import { normalizeDepositRate } from '../state';

let _detailId = null;
let _editId = null;
const _sim = { lump: '', monthly: '', mode: 'shorten' };
let _stratExtra = 300000;
let _spareLump = '';

const METHOD_HINT = {
  '원리금균등': '매달 같은 금액을 내요. 처음엔 이자 비중이 커요.',
  '원금균등': '원금을 똑같이 나눠 갚아요. 처음 부담이 크고 갈수록 줄어요.',
  '만기일시': '매달 이자만 내고 끝날 때 원금을 한 번에 갚아요.',
};

const ymLabel = (d) => `${d.getFullYear()}년 ${d.getMonth() + 1}월`;
const man = (v) => (v >= 10000 ? `${Math.round(v / 10000).toLocaleString('ko-KR')}만원` : fmtShort(v));
const ymDot = (d) => `${d.getFullYear()}.${d.getMonth() + 1}`;
const mdLabel = (d) => `${d.getMonth() + 1}월 ${d.getDate()}일`;
const pct = (v) => `${Math.round(v * 100)}%`;
const addMonths = (base, n) => new Date(base.getFullYear(), base.getMonth() + n, 1);
const loans = () => (Array.isArray(state.loans) ? state.loans : []);
const rateTxt = (v) => `${Math.round(v * 1000) / 1000}%`;
const todayKey = () => { const d = today(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const editSvg = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4z"/></svg>';

// ── 화면 ───────────────────────────────────────────────
export function renderLoans() {
  const el = document.getElementById('loans-page-content');
  if (!el) return;
  const loan = _detailId ? loans().find((l) => l.id === _detailId) : null;
  if (!loan) _detailId = null;
  el.innerHTML = loan ? _detailHtml(loan) : _listHtml();
  if (loan) _paintSim(loan);
  else { _paintStrategy(); _paintSpare(); }
}

function _listHtml() {
  const list = loans();
  const add = `<button class="btn btn-add-entry" id="btn-add-loan" type="button"><div class="ripple-container"></div>${icon('bank', 16, 2.2)} 대출 추가</button>`;
  if (!list.length) {
    return `${add}<div class="card"><div class="empty-state">
      <div class="empty-state-illu">${icon('bank', 34, 1.5)}</div>
      <div class="empty-state-title">등록한 대출이 없어요</div>
      <div class="empty-state-desc">전세대출이나 신용대출을 넣으면 남은 원금과 이자,<br>미리 갚으면 얼마나 아끼는지 계산해 드려요</div>
    </div></div>`;
  }
  const now = today();
  const rows = list.map((l) => ({ l, st: loanStatus(l, now) }));
  const totalBal = rows.reduce((s, r) => s + r.st.balance, 0);
  const totalPrin = rows.reduce((s, r) => s + Math.max(Number(r.l.principal) || 0, r.st.balance), 0);
  const monthly = rows.reduce((s, r) => s + (r.st.next?.payment || 0), 0);
  const interestLeft = rows.reduce((s, r) => s + r.st.remainingInterest, 0);
  const paid = totalPrin > 0 ? 1 - totalBal / totalPrin : 0;
  const income = monthlyFixedIncome(state.entries || [], yyyymm(now));
  const ratio = debtRatio(monthly, income);
  const ratioTone = ratio === null ? '' : ratio >= 0.4 ? 'warn' : '';

  const summary = `<div class="card loan-sum">
    <div class="loan-sum-top">
      <div><div class="loan-k">남은 대출</div><div class="loan-big">${fmtShort(totalBal)}</div></div>
      <div class="loan-sum-r"><div class="loan-k">한 달 상환</div><div class="loan-mid">${fmtShort(monthly)}</div></div>
    </div>
    <div class="loan-bar" role="img" aria-label="상환률 ${pct(paid)}"><i style="width:${Math.max(paid * 100, 1.5).toFixed(1)}%"></i></div>
    <div class="loan-bar-cap"><span>${pct(paid)} 갚았어요</span><span>남은 이자 ${fmtShort(interestLeft)}</span></div>
    <div class="loan-dsr ${ratioTone}">${ratio === null
      ? '고정 수입(월급)을 넣으면 소득 대비 상환 비율을 볼 수 있어요'
      : `월 고정 수입 ${fmtShort(income)} 중 <b>${pct(ratio)}</b>를 대출 상환에 써요 <span class="loan-ref">참고용</span>`}</div>
  </div>`;

  const cards = rows.map(({ l, st }) => {
    const done = st.balance <= 0 || !st.next;
    return `<button type="button" class="card loan-card" data-loan-open="${escapeHtml(l.id)}">
      <div class="loan-card-top">
        <span class="cat-ic k1">${icon('bank', 19)}</span>
        <div class="loan-card-name">
          <b>${escapeHtml(l.name)}</b>
          <small>${escapeHtml(l.method)}, 연 ${rateTxt(currentRate(l, now))}${l.rateChanges?.length ? ' 변동' : ''}</small>
        </div>
        <div class="loan-card-bal"><b>${fmtShort(st.balance)}</b><small>남은 원금</small></div>
      </div>
      <div class="loan-bar thin"><i style="width:${Math.max(st.paidRatio * 100, 1.5).toFixed(1)}%"></i></div>
      <div class="loan-card-meta">
        ${done ? '<span>다 갚았어요</span>' : `<span>다음 ${mdLabel(st.next.date)} <b>${fmtShort(st.next.payment)}</b></span><span>${ymLabel(st.payoff)} 완납</span>`}
      </div>
      ${l.inForecast === false ? '<div class="loan-card-note">잔고 예측엔 고정 지출로 들어가요</div>' : ''}
    </button>`;
  }).join('');

  const strat = list.filter((l) => loanStatus(l, now).balance > 0).length >= 2 ? `<div class="card loan-strat">
    <div class="card-title">어느 대출부터 갚을까</div>
    <label class="loan-field"><span>매달 더 갚을 돈</span>
      <span class="loan-input-wrap"><input class="form-input" id="loan-strat-extra" type="number" inputmode="numeric" min="0" step="10000" value="${_stratExtra}"><em id="loan-strat-extra-h"></em></span>
    </label>
    <div id="loan-strat-result"></div>
  </div>` : '';

  const spare = rows.some((r) => r.st.balance > 0 && r.st.remainingMonths > 0) ? `<div class="card loan-spare">
    <div class="card-title">여윳돈이 생기면</div>
    <div class="loan-spare-d">금리가 가장 높은 대출에 갚을지, 예금에 둘지 견줘 드려요</div>
    <label class="loan-field"><span>여윳돈</span>
      <span class="loan-input-wrap"><input class="form-input" id="loan-spare-lump" type="number" inputmode="numeric" min="0" step="1000000" placeholder="0" value="${escapeHtml(_spareLump)}"><em id="loan-spare-lump-h"></em></span>
    </label>
    <label class="loan-field"><span>예금 금리 (세후 연 %)</span>
      <span class="loan-input-wrap"><input class="form-input" id="loan-spare-rate" type="number" inputmode="decimal" min="0" max="20" step="0.1" value="${normalizeDepositRate(state.depositRate)}"><em>세후</em></span>
    </label>
    <div id="loan-spare-result" aria-live="polite"></div>
  </div>` : '';

  return `${add}${summary}<div class="loan-list">${cards}</div>${strat}${spare}`;
}

function _paintSpare() {
  const box = document.getElementById('loan-spare-result');
  if (!box) return;
  const now = today();
  const lump = Math.max(0, Number(_spareLump) || 0);
  const h = document.getElementById('loan-spare-lump-h');
  if (h) h.textContent = lump ? fmtShort(lump) : '';
  if (!lump) { box.innerHTML = '<div class="loan-fine">금액을 넣으면 3년 동안 어느 쪽이 더 남는지 보여 드려요.</div>'; return; }
  const dep = normalizeDepositRate(state.depositRate);
  const a = spareCashAdvice(loans().map((l) => toPayoffLoan(l, now)), lump, dep);
  if (!a) { box.innerHTML = ''; return; }
  const name = escapeHtml(a.name);
  const yrs = a.horizon >= 12 && a.horizon % 12 === 0 ? `${a.horizon / 12}년` : fmtMonths(a.horizon);
  const waitAt = a.wait ? ymLabel(addMonths(now, a.wait.months)) : '';
  let verdict;
  if (a.best === 'prepay') verdict = `${name}에 지금 갚는 게 ${yrs} 동안 ${fmtShort(a.diff)} 더 남아요.`;
  else if (a.best === 'wait') verdict = `${waitAt}까지 예금에 두었다가 수수료 없이 ${name}에 갚는 게 ${fmtShort(a.diff)} 더 남아요.`;
  else if (a.best === 'deposit') verdict = `지금은 예금에 두는 게 ${yrs} 동안 ${fmtShort(a.diff)} 더 남아요.`;
  else verdict = '두 쪽 차이가 거의 없어요. 급할 때 꺼내 쓸 수 있게 예금에 두는 것도 괜찮아요.';
  const signed = (v) => (v < 0 ? `-${fmtShort(-v)}` : fmtShort(v));
  box.innerHTML = `<div class="loan-res ${a.best === 'deposit' ? 'soft' : ''}">
      <div class="loan-res-main">${verdict}</div>
    </div>
    <div class="loan-res-grid">
      <div><span>${name}에 갚기 (연 ${rateTxt(a.rate)})</span><b>${signed(a.prepayGain)}</b></div>
      <div><span>예금에 두기 (연 ${rateTxt(a.depositRate)})</span><b>${fmtShort(a.depositGain)}</b></div>
      ${a.wait ? `<div><span>${waitAt}에 갚기</span><b>${signed(a.wait.gain)}</b></div>` : ''}
      <div><span>중도상환수수료</span><b>${a.fee ? fmtShort(a.fee) : '없음'}</b></div>
    </div>
    <div class="loan-fine">${yrs} 동안 아끼는 이자에서 수수료를 뺀 돈과 예금 이자를 견줬어요. 갚을 땐 월 상환액은 그대로 두고 기간을 줄인다고 봤고, 예금 이자는 세후 단리로 쳤어요. 금리는 지금 금리와 넣어 둔 변동 계획대로예요.${a.leftover ? ` 남은 원금보다 많은 ${fmtShort(a.leftover)}은 비교에서 뺐어요.` : ''} 갚은 돈은 다시 꺼내 쓰기 어려우니 비상금은 먼저 남겨 두세요.</div>`;
}

function _paintStrategy() {
  const box = document.getElementById('loan-strat-result');
  if (!box) return;
  const now = today();
  const extra = Math.max(0, Number(_stratExtra) || 0);
  const h = document.getElementById('loan-strat-extra-h');
  if (h) h.textContent = extra ? fmtShort(extra) : '';
  const pl = loans().map((l) => toPayoffLoan(l, now)).filter((p) => p.balance > 0 && p.n > 0);
  if (pl.length < 2) { box.innerHTML = ''; return; }
  const c = compareStrategies(pl, extra);
  const col = (title, sub, r, on) => `<div class="loan-strat-col ${on ? 'on' : ''}">
    <div class="ls-title">${title}${on ? ' <span class="ls-badge">추천</span>' : ''}</div>
    <div class="ls-sub">${sub}</div>
    <ol class="ls-order">${r.order.map((n) => `<li>${escapeHtml(n)}</li>`).join('')}</ol>
    <div class="ls-row"><span>총 이자</span><b>${fmtShort(r.totalInterest)}</b></div>
    ${r.totalFee ? `<div class="ls-row"><span>수수료</span><b>${fmtShort(r.totalFee)}</b></div>` : ''}
    <div class="ls-row"><span>다 갚는 때</span><b>${ymLabel(addMonths(now, r.months))}</b></div>
  </div>`;
  const a = c.avalanche, s = c.snowball;
  const diff = Math.abs((a.totalInterest + a.totalFee) - (s.totalInterest + s.totalFee));
  let verdict;
  if (!extra) verdict = '더 갚을 돈을 넣으면 두 방법을 비교해 드려요.';
  else if (c.better === 'same' || diff < 10000) verdict = '두 방법 차이가 거의 없어요. 하나씩 끝내는 맛이 있는 적은 잔액부터도 괜찮아요.';
  else if (c.better === 'avalanche') verdict = `높은 금리부터 갚으면 이자와 수수료를 ${fmtShort(diff)} 덜 내요.`;
  else verdict = `이번엔 적은 잔액부터 갚는 쪽이 ${fmtShort(diff)} 덜 내요. 수수료나 상환 방식 때문이에요.`;
  const saved = c.base.totalInterest - Math.min(a.totalInterest + a.totalFee, s.totalInterest + s.totalFee);
  box.innerHTML = `<div class="loan-strat-grid">
      ${col('높은 금리부터', '수수료를 뺀 실질 금리 순', a, c.better === 'avalanche' && !!extra)}
      ${col('적은 잔액부터', '빨리 하나씩 끝내기', s, c.better === 'snowball' && !!extra)}
    </div>
    <div class="loan-verdict">${verdict}</div>
    <div class="loan-fine">더 안 갚으면 ${ymLabel(addMonths(now, c.base.months))}에 끝나고 이자는 ${fmtShort(c.base.totalInterest)}이에요.${extra && saved > 0 ? ` 매달 ${fmtShort(extra)}씩 더 갚고, 다 갚은 대출의 상환액도 다음 대출에 계속 넣으면 이자를 ${fmtShort(saved)}까지 아껴요.` : ''}</div>`;
}

function _detailHtml(l) {
  const now = today();
  const st = loanStatus(l, now);
  const total = totalMonths(l);
  const start = parseDate(l.startDate);
  const freeAt = start && Number(l.prepayFeeRate) > 0 ? new Date(start.getFullYear(), start.getMonth() + Math.min(total || 36, 36), start.getDate()) : null;
  const feeNow = feeFactor(l.prepayFeeRate, st.elapsedMonths, total);

  // 같은 돈을 고정 지출로도 넣었나
  const dup = l.inForecast === false ? [] : similarFixedEntries(l, state.entries || [], st.next?.payment || 0);
  const dupHtml = dup.length ? `<div class="card loan-warn">
      <div class="loan-warn-t">${icon('alert', 16)} 고정 지출과 겹쳐 보여요</div>
      <div class="loan-warn-d">고정 지출 ${dup.map((e) => `'${escapeHtml(e.name)}'(${fmtShort(e.amount)})`).join(', ')}이 이 대출과 같은 돈이면 잔고 예측에서 두 번 빠져요.</div>
      <div class="loan-warn-btns">
        <button type="button" class="fx-btn primary" data-loan-take="${escapeHtml(l.id)}">고정 항목 대신 대출로 관리</button>
        <button type="button" class="fx-btn" data-loan-keepfixed="${escapeHtml(l.id)}">고정 지출로 둘게요</button>
      </div>
    </div>` : l.inForecast === false ? `<div class="card loan-warn soft">
      <div class="loan-warn-d">이 대출은 고정 지출로 관리 중이라 잔고 예측에 따로 넣지 않아요.</div>
      <div class="loan-warn-btns"><button type="button" class="fx-btn primary" data-loan-include="${escapeHtml(l.id)}">대출 상환액으로 예측하기</button></div>
    </div>` : '';

  const head = `<div class="card loan-detail">
    <div class="loan-detail-top">
      <div class="loan-card-name"><b>${escapeHtml(l.name)}</b><small>${escapeHtml(l.method)}, 연 ${rateTxt(currentRate(l, now))}${l.memo ? `, ${escapeHtml(l.memo)}` : ''}</small></div>
      <div class="loan-detail-act">
        <button type="button" class="icon-btn edit" data-loan-edit="${escapeHtml(l.id)}" aria-label="수정">${editSvg}</button>
        <button type="button" class="icon-btn del" data-loan-del="${escapeHtml(l.id)}" aria-label="삭제">${icon('trash', 14, 2)}</button>
      </div>
    </div>
    <div class="loan-k" style="margin-top:12px">남은 원금</div>
    <div class="loan-big">${fmtFull(st.balance)}</div>
    <div class="loan-bar"><i style="width:${Math.max(st.paidRatio * 100, 1.5).toFixed(1)}%"></i></div>
    <div class="loan-bar-cap"><span>${pct(st.paidRatio)} 갚았어요</span><span>빌린 돈 ${fmtShort(l.principal)}</span></div>
    <div class="loan-stats">
      <div><span>다음 상환</span><b>${st.next ? `${mdLabel(st.next.date)}` : '-'}</b><small>${st.next ? fmtFull(st.next.payment) : ''}</small></div>
      <div><span>완납 예정</span><b>${st.payoff ? ymLabel(st.payoff) : '-'}</b><small>${st.remainingMonths ? `${fmtMonths(st.remainingMonths)} 남음` : ''}</small></div>
      <div><span>남은 이자</span><b>${fmtShort(st.remainingInterest)}</b><small>지금 일정대로면</small></div>
      <div><span>중도상환수수료</span><b>${feeNow > 0 ? `${(feeNow * 100).toFixed(2)}%` : '없음'}</b><small>${freeAt && feeNow > 0 ? `${ymLabel(freeAt)}부터 0원` : ''}</small></div>
    </div>
  </div>`;

  const sim = `<div class="card loan-sim">
    <div class="card-title">중도상환 시뮬레이터</div>
    <label class="loan-field"><span>지금 한 번에 갚을 돈</span>
      <span class="loan-input-wrap"><input class="form-input" id="loan-sim-lump" type="number" inputmode="numeric" min="0" step="100000" placeholder="0" value="${escapeHtml(_sim.lump)}"><em id="loan-sim-lump-h"></em></span>
    </label>
    <div class="loan-chips">${[1000000, 5000000, 10000000].map((v) => `<button type="button" data-loan-lump="${v}">${fmtShort(v)}</button>`).join('')}</div>
    <label class="loan-field"><span>매달 더 갚을 돈 (선택)</span>
      <span class="loan-input-wrap"><input class="form-input" id="loan-sim-monthly" type="number" inputmode="numeric" min="0" step="10000" placeholder="0" value="${escapeHtml(_sim.monthly)}"><em id="loan-sim-monthly-h"></em></span>
    </label>
    <div class="imp-seg loan-seg" role="radiogroup" aria-label="갚은 뒤 어떻게 할까요">
      <button type="button" role="radio" data-loan-mode="shorten" class="${_sim.mode === 'shorten' ? 'on' : ''}" aria-checked="${_sim.mode === 'shorten'}">기간 단축</button>
      <button type="button" role="radio" data-loan-mode="reduce" class="${_sim.mode === 'reduce' ? 'on' : ''}" aria-checked="${_sim.mode === 'reduce'}">월 상환액 감소</button>
    </div>
    <div id="loan-sim-result" aria-live="polite"></div>
  </div>`;

  return `<button type="button" class="loan-back" data-loan-back>${icon('chev', 16, 2)} 대출 목록</button>${head}${dupHtml}${_rateHtml(l, now)}${sim}${_scheduleHtml(l, now)}`;
}

/** 금리: 지금 금리, 변동 계획, 민감도 */
function _rateHtml(l, now) {
  const changes = normalizeRateChanges(l.rateChanges) || [];
  const tk = todayKey();
  const cur = currentRate(l, now);
  const sens = rateSensitivity(l, now, 1);
  const list = changes.length ? `<ul class="loan-rate-list">${changes.map((c) => {
    const d = parseDate(c.from);
    return `<li class="${c.from <= tk ? 'past' : ''}"><span>${d ? `${ymLabel(d)} ${d.getDate()}일부터` : escapeHtml(c.from)}</span><b>연 ${rateTxt(c.rate)}</b>
      <button type="button" class="icon-btn del" data-rate-del="${escapeHtml(c.from)}" aria-label="${escapeHtml(c.from)} 금리 변동 지우기">${icon('trash', 13, 2)}</button></li>`;
  }).join('')}</ul>` : '';
  let sensLine = '';
  if (sens && sens.monthly > 0) {
    sensLine = `<div class="loan-sens">금리가 1%p 오르면 월 상환이 <b>${fmtShort(sens.monthly)}</b> 늘어요</div>
      <div class="loan-fine">남은 이자는 ${fmtShort(sens.interest)} 늘어요.${changes.length ? '' : ' 고정금리라면 바뀌지 않아요.'}</div>`;
  }
  return `<div class="card loan-rate">
    <div class="loan-rate-top">
      <div class="card-title">금리</div>
      <div class="loan-rate-now">지금 연 <b>${rateTxt(cur)}</b>${changes.length && Number(l.rate) !== cur ? ` <small>처음 ${rateTxt(Number(l.rate) || 0)}</small>` : ''}</div>
    </div>
    ${list}
    <div class="loan-rate-add">
      <input class="form-input" id="loan-rc-date" type="date" aria-label="금리가 바뀌는 날">
      <span class="loan-input-wrap"><input class="form-input" id="loan-rc-rate" type="number" inputmode="decimal" min="0" max="30" step="0.01" placeholder="연 %" aria-label="바뀐 연 금리"><em>%</em></span>
      <button type="button" class="fx-btn primary" data-rate-add>추가</button>
    </div>
    <div class="loan-fine">변동금리라면 바뀌는 날과 금리를 넣어 주세요. 바뀐 날 뒤 첫 상환까지는 예전 금리로, 그다음 회차부터 새 금리로 다시 계산해요.</div>
    ${sensLine}
  </div>`;
}

function _scheduleHtml(l, now) {
  const t = now.getTime();
  const rows = loanTimeline(l, now).filter((r) => r.date.getTime() >= t);
  if (!rows.length) return '';
  const first = rows.slice(0, 12).map((r) => `<tr><td>${r.date.getFullYear() % 100}.${r.date.getMonth() + 1}.${r.date.getDate()}</td><td>${fmtShort(r.payment)}</td><td>${fmtShort(r.interest)}</td><td>${man(r.remaining)}</td></tr>`).join('');
  const years = new Map();
  for (const r of rows) {
    const y = r.date.getFullYear();
    const a = years.get(y) || { pay: 0, interest: 0, remaining: 0, n: 0 };
    a.pay += r.payment; a.interest += r.interest; a.remaining = r.remaining; a.n++;
    years.set(y, a);
  }
  const yearly = [...years.entries()].map(([y, a]) => `<tr><td>${y}년${a.n < 12 ? ` <small>${a.n}회</small>` : ''}</td><td>${fmtShort(a.pay)}</td><td>${fmtShort(a.interest)}</td><td>${fmtShort(a.remaining)}</td></tr>`).join('');
  return `<details class="card loan-sched">
    <summary class="card-title">상환 일정 <span class="loan-sched-n">${rows.length}회 남음</span></summary>
    <div class="loan-sched-h">앞으로 12번</div>
    <table class="loan-table"><thead><tr><th>날짜</th><th>낼 돈</th><th>이자</th><th>남은 원금</th></tr></thead><tbody>${first}</tbody></table>
    <div class="loan-sched-h">해마다</div>
    <table class="loan-table"><thead><tr><th>연도</th><th>낼 돈</th><th>이자</th><th>연말 원금</th></tr></thead><tbody>${yearly}</tbody></table>
    <div class="loan-fine">이자는 남은 원금 × 연 금리 ÷ 12를 원 단위로 반올림했어요. 은행 계산과 몇 원 다를 수 있어요.</div>
  </details>`;
}

/** 시뮬레이터 결과만 다시 그린다 (입력 중 포커스 유지) */
function _paintSim(l) {
  const box = document.getElementById('loan-sim-result');
  if (!box) return;
  const now = today();
  const st = loanStatus(l, now);
  const lump = Math.max(0, Number(_sim.lump) || 0);
  const monthly = Math.max(0, Number(_sim.monthly) || 0);
  const lh = document.getElementById('loan-sim-lump-h');
  if (lh) lh.textContent = lump ? fmtShort(lump) : '';
  const mh = document.getElementById('loan-sim-monthly-h');
  if (mh) mh.textContent = monthly ? fmtShort(monthly) : '';
  if (!st.balance || !st.remainingMonths) { box.innerHTML = '<div class="loan-fine">남은 원금이 없어요.</div>'; return; }
  if (!lump && !monthly) { box.innerHTML = '<div class="loan-fine">금액을 넣으면 아끼는 이자와 줄어드는 기간을 바로 보여드려요.</div>'; return; }
  const rates = upcomingRates(l, now);
  const r = simulatePrepay({
    balance: st.balance, rate: rates?.[0] ?? currentRate(l, now), method: l.method, n: st.remainingMonths,
    feeRate: l.prepayFeeRate, elapsed: st.elapsedMonths, total: totalMonths(l), ...(rates ? { rates } : {}),
  }, lump, monthly, _sim.mode);

  const what = r.lump && r.extraMonthly ? `${fmtShort(r.lump)} 갚고 매달 ${fmtShort(r.extraMonthly)}씩 더 내면`
    : r.lump ? `${r.lump >= st.balance ? '남은 원금을 다' : fmtShort(r.lump)} 갚으면` : `매달 ${fmtShort(r.extraMonthly)}씩 더 내면`;
  let main;
  if (r.newMonths === 0) main = `${what} 대출이 끝나고 이자 ${fmtShort(r.interestSaved)} 아껴요.`;
  else if (_sim.mode === 'reduce' && r.basePayment !== r.newPayment && !r.extraMonthly) {
    main = `${what} 월 상환액이 ${fmtShort(r.basePayment)}에서 ${fmtShort(r.newPayment)}으로 ${fmtShort(r.basePayment - r.newPayment)} 줄고 이자 ${fmtShort(r.interestSaved)} 아껴요.`;
  } else if (r.monthsSaved > 0) main = `${what} 이자 ${fmtShort(r.interestSaved)} 아끼고 ${fmtMonths(r.monthsSaved)} 빨리 끝나요.`;
  else main = `${what} 이자 ${fmtShort(r.interestSaved)} 아껴요.`;

  let feeLine = '';
  if (r.fee > 0 && r.feeExceeds) {
    const start = parseDate(l.startDate);
    const total = totalMonths(l);
    const freeAt = start ? new Date(start.getFullYear(), start.getMonth() + Math.min(total || 36, 36), 1) : null;
    feeLine = `<div class="loan-res-sub warn">하지만 수수료 ${fmtShort(r.fee)}이 아끼는 이자보다 커서 ${fmtShort(-r.net)} 손해예요.${freeAt ? ` 수수료가 없어지는 ${ymLabel(freeAt)} 뒤에 갚는 게 나아요.` : ''}</div>`;
  } else if (r.fee > 0) feeLine = `<div class="loan-res-sub">수수료 ${fmtShort(r.fee)} 빼도 <b>${fmtShort(r.net)}</b> 이득이에요.</div>`;
  else if (r.interestSaved > 0) feeLine = '<div class="loan-res-sub">중도상환수수료는 없어요.</div>';

  const newEnd = r.newMonths ? st.upcoming[Math.min(r.newMonths, st.upcoming.length) - 1]?.date : null;
  box.innerHTML = `<div class="loan-res ${r.feeExceeds ? 'bad' : ''}">
      <div class="loan-res-main">${main}</div>${feeLine}
    </div>
    <div class="loan-res-grid">
      <div><span>아끼는 이자</span><b>${fmtShort(r.interestSaved)}</b></div>
      <div><span>완납</span><b>${st.payoff ? ymDot(st.payoff) : '-'} → ${newEnd ? ymDot(newEnd) : '지금'}</b></div>
      <div><span>월 상환액</span><b>${fmtShort(r.basePayment)} → ${fmtShort(r.newPayment)}</b></div>
      <div><span>수수료</span><b>${r.fee ? fmtShort(r.fee) : '없음'}</b></div>
    </div>
    ${l.method === '만기일시' && _sim.mode === 'shorten' && r.lump ? '<div class="loan-fine">만기일시는 매달 이자만 내서 미리 갚아도 만기는 그대로고 이자만 줄어요.</div>' : ''}
    ${r.extraMonthly && _sim.mode === 'reduce' ? '<div class="loan-fine">매달 더 갚는 돈은 기간을 줄이는 데 썼어요.</div>' : ''}`;
}

// ── 추가, 수정 폼 ───────────────────────────────────────
let _editShownBalance = null;

export function openLoanForm(id) {
  _editId = id || null;
  const l = id ? loans().find((x) => x.id === id) : null;
  const $ = (k) => document.getElementById(k);
  $('loan-form-title').textContent = l ? '대출 수정' : '대출 추가';
  $('lf-name').value = l?.name || '';
  $('lf-principal').value = l?.principal || '';
  _editShownBalance = l ? loanStatus(l, today()).balance : null;
  $('lf-balance').value = l ? _editShownBalance : '';
  $('lf-rate').value = l?.rate ?? '';
  $('lf-method').value = l?.method || '원리금균등';
  $('lf-start').value = l?.startDate || '';
  $('lf-months').value = l ? totalMonths(l) || '' : '';
  $('lf-payday').value = l?.payDay || '';
  $('lf-fee').value = l?.prepayFeeRate || '';
  $('lf-memo').value = l?.memo || '';
  _formHints();
  openSheet('loan-form-sheet');
  setTimeout(() => $('lf-name')?.focus(), 80);
}

function _formHints() {
  const $ = (k) => document.getElementById(k);
  const mh = $('lf-method-hint');
  if (mh) mh.textContent = METHOD_HINT[$('lf-method')?.value] || '';
  const th = $('lf-term-hint');
  if (!th) return;
  const start = parseDate($('lf-start')?.value);
  const m = Math.floor(Number($('lf-months')?.value) || 0);
  th.textContent = start && m > 0 ? `${ymLabel(new Date(start.getFullYear(), start.getMonth() + m, 1))} 만기 (${fmtMonths(m)}), 첫 상환은 빌린 다음 달이에요` : '30년이면 360, 2년이면 24개월이에요';
}

function saveLoan() {
  const $ = (k) => document.getElementById(k);
  const name = $('lf-name').value.trim();
  const principal = Math.round(Number($('lf-principal').value) || 0);
  const balRaw = $('lf-balance').value.trim();
  const rate = Number($('lf-rate').value);
  const method = LOAN_METHODS.includes($('lf-method').value) ? $('lf-method').value : '원리금균등';
  const startDate = $('lf-start').value;
  const months = Math.floor(Number($('lf-months').value) || 0);
  const start = parseDate(startDate);
  const payDay = Math.floor(Number($('lf-payday').value) || 0) || (start ? start.getDate() : 0);
  const feeRaw = $('lf-fee').value.trim();
  const memo = $('lf-memo').value.trim();

  if (!name) { toast('대출 이름을 넣어 주세요'); return; }
  if (!(principal > 0)) { toast('빌린 돈을 넣어 주세요'); return; }
  if (!(rate >= 0) || rate > 30 || $('lf-rate').value.trim() === '') { toast('금리는 0에서 30 사이 연 %로 넣어 주세요'); return; }
  if (!start) { toast('빌린 날을 골라 주세요'); return; }
  if (!(months >= 1 && months <= 600)) { toast('기간은 1에서 600개월 사이로 넣어 주세요'); return; }
  if (!(payDay >= 1 && payDay <= 31)) { toast('상환일은 1일에서 31일 사이로 넣어 주세요'); return; }

  const prev = _editId ? loans().find((x) => x.id === _editId) : null;
  let balance, balanceDate;
  if (balRaw === '') {
    // 남은 원금을 비우면 빌린 날 원금에서 일정대로 갚아 왔다고 본다
    balance = principal; balanceDate = startDate;
  } else if (prev && Math.round(Number(balRaw)) === _editShownBalance && prev.startDate === startDate && totalMonths(prev) === months && prev.method === method && Number(prev.rate) === rate && prev.payDay === payDay) {
    // 남은 원금을 그대로 두면 예전에 적은 기준을 유지한다 (계산 끝전이 쌓이지 않게)
    balance = prev.balance; balanceDate = prev.balanceDate;
  } else {
    balance = Math.max(0, Math.round(Number(balRaw) || 0)); balanceDate = todayKey();
  }
  if (balance > principal * 1.5) { toast('남은 원금이 빌린 돈보다 너무 커요. 다시 확인해 주세요'); return; }

  const loan = {
    id: _editId || uid(), name, principal, balance, balanceDate, rate, method, startDate, months, payDay,
    ...(feeRaw !== '' && Number(feeRaw) > 0 ? { prepayFeeRate: Math.min(10, Number(feeRaw)) } : {}),
    ...(prev && prev.inForecast === false ? { inForecast: false } : {}),
    ...(prev && normalizeRateChanges(prev.rateChanges) ? { rateChanges: normalizeRateChanges(prev.rateChanges) } : {}),
    ...(memo ? { memo } : {}),
  };
  if (!Array.isArray(state.loans)) state.loans = [];
  state.loans = _editId ? state.loans.map((x) => (x.id === _editId ? loan : x)) : [...state.loans, loan];
  save();
  closeSheet('loan-form-sheet');
  if (!_editId) { _detailId = loan.id; _sim.lump = ''; _sim.monthly = ''; }
  renderLoans();
  renderHome();
  showBadge(_editId ? '대출을 고쳤어요' : '대출을 추가했어요');
  window.scrollTo({ top: 0, behavior: 'instant' });
}

function _delete(id) {
  const r = removeWhere(loans(), (x) => x.id === id);
  if (!r.removed.length) return;
  state.loans = r.list;
  _detailId = null;
  save();
  renderLoans();
  renderHome();
  showUndo(`${r.removed[0].item.name} 대출을 지웠어요`, () => {
    state.loans = restoreRemoved(loans(), r.removed, (a, b) => a.id === b.id);
    save();
    renderLoans();
    renderHome();
  });
}

function _addRateChange(id) {
  const l = loans().find((x) => x.id === id);
  if (!l) return;
  const dateEl = document.getElementById('loan-rc-date');
  const rateEl = document.getElementById('loan-rc-rate');
  const d = parseDate(dateEl?.value);
  const rate = Number(rateEl?.value);
  if (!d) { toast('금리가 바뀌는 날을 골라 주세요'); return; }
  if (rateEl?.value.trim() === '' || !(rate >= 0) || rate > 30) { toast('금리는 0에서 30 사이 연 %로 넣어 주세요'); return; }
  const start = parseDate(l.startDate);
  if (start && d.getTime() <= start.getTime()) { toast('빌린 날 뒤의 날짜로 넣어 주세요'); return; }
  const from = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  const next = normalizeRateChanges([...(normalizeRateChanges(l.rateChanges) || []), { from, rate }]) || [];
  if (next.length > 60) { toast('금리 변동은 60개까지 넣을 수 있어요'); return; }
  state.loans = loans().map((x) => (x.id === id ? { ...x, rateChanges: next } : x));
  save();
  renderLoans();
  renderHome();
  showBadge(`${d.getMonth() + 1}월 ${d.getDate()}일부터 연 ${rateTxt(rate)}로 계산해요`);
}

function _delRateChange(id, from) {
  state.loans = loans().map((x) => {
    if (x.id !== id) return x;
    const rest = (normalizeRateChanges(x.rateChanges) || []).filter((c) => c.from !== from);
    const n = { ...x };
    if (rest.length) n.rateChanges = rest; else delete n.rateChanges;
    return n;
  });
  save();
  renderLoans();
  renderHome();
  showBadge('금리 변동을 지웠어요');
}

function _setForecast(id, on) {
  state.loans = loans().map((x) => {
    if (x.id !== id) return x;
    const n = { ...x };
    if (on) delete n.inForecast; else n.inForecast = false;
    return n;
  });
  save();
  renderLoans();
  renderHome();
}

/** 겹치는 고정 지출을 지우고 대출 일정으로 예측한다 */
function _takeOver(id) {
  const l = loans().find((x) => x.id === id);
  if (!l) return;
  const st = loanStatus(l, today());
  const dup = similarFixedEntries(l, state.entries || [], st.next?.payment || 0);
  if (!dup.length) return;
  const ids = new Set(dup.map((e) => e.id));
  state.entries = (state.entries || []).filter((e) => !ids.has(e.id));
  _setForecast(id, true);
  renderEntries();
  showBadge(`고정 지출 ${dup.length}개를 지우고 대출로 관리해요`);
}

// ── 이벤트 (CSP: 인라인 핸들러 없이 위임) ─────────────────
let _bound = false;
export function initLoans() {
  if (_bound) return;
  _bound = true;
  const root = document.getElementById('loans-page-content');
  root?.addEventListener('click', (e) => {
    const t = e.target.closest('button, [data-loan-open]');
    if (!t) return;
    const d = t.dataset;
    if (t.id === 'btn-add-loan') openLoanForm(null);
    else if (d.loanOpen) { _detailId = d.loanOpen; _sim.lump = ''; _sim.monthly = ''; renderLoans(); window.scrollTo({ top: 0, behavior: 'instant' }); }
    else if ('loanBack' in d) { _detailId = null; renderLoans(); window.scrollTo({ top: 0, behavior: 'instant' }); }
    else if (d.loanEdit) openLoanForm(d.loanEdit);
    else if (d.loanDel) _delete(d.loanDel);
    else if (d.loanTake) _takeOver(d.loanTake);
    else if (d.loanKeepfixed) { _setForecast(d.loanKeepfixed, false); showBadge('잔고 예측엔 고정 지출만 넣어요'); }
    else if (d.loanInclude) { _setForecast(d.loanInclude, true); showBadge('대출 상환액으로 예측해요'); }
    else if ('rateAdd' in d) { if (_detailId) _addRateChange(_detailId); }
    else if (d.rateDel) { if (_detailId) _delRateChange(_detailId, d.rateDel); }
    else if (d.loanLump) {
      _sim.lump = d.loanLump;
      const inp = document.getElementById('loan-sim-lump');
      if (inp) inp.value = d.loanLump;
      _repaintSim();
    } else if (d.loanMode) {
      _sim.mode = d.loanMode === 'reduce' ? 'reduce' : 'shorten';
      root.querySelectorAll('[data-loan-mode]').forEach((b) => {
        const on = b.dataset.loanMode === _sim.mode;
        b.classList.toggle('on', on);
        b.setAttribute('aria-checked', String(on));
      });
      _repaintSim();
    }
  });
  root?.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'loan-sim-lump') { _sim.lump = t.value; _repaintSim(); }
    else if (t.id === 'loan-sim-monthly') { _sim.monthly = t.value; _repaintSim(); }
    else if (t.id === 'loan-strat-extra') { _stratExtra = Math.max(0, Number(t.value) || 0); _paintStrategy(); }
    else if (t.id === 'loan-spare-lump') { _spareLump = t.value; _paintSpare(); }
    else if (t.id === 'loan-spare-rate') {
      if (t.value.trim() === '') return;
      const v = Number(t.value);
      if (!(v >= 0 && v <= 20)) return;
      state.depositRate = normalizeDepositRate(v);
      _paintSpare();
    }
  });
  root?.addEventListener('change', (e) => {
    if (e.target.id === 'loan-spare-rate') {
      state.depositRate = normalizeDepositRate(e.target.value);
      e.target.value = String(state.depositRate);
      save();
      _paintSpare();
    }
  });

  document.getElementById('lf-save')?.addEventListener('click', saveLoan);
  document.getElementById('lf-cancel')?.addEventListener('click', () => closeSheet('loan-form-sheet'));
  document.getElementById('loan-form-sheet')?.addEventListener('click', (e) => closeSheetOutside(e, 'loan-form-sheet'));
  for (const k of ['lf-method', 'lf-start', 'lf-months']) {
    document.getElementById(k)?.addEventListener('input', _formHints);
    document.getElementById(k)?.addEventListener('change', _formHints);
  }
}

function _repaintSim() {
  const l = loans().find((x) => x.id === _detailId);
  if (l) _paintSim(l);
}

