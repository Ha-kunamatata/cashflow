// 첫 실행 안내: 처음 쓰는 사람에게만 홈에 "시작하기" 체크리스트를 보여 준다.
// 기존 사용자는 이미 채워 둔 게 있으니 띄우지 않는다.

export type StepId = 'import' | 'balance' | 'fixed' | 'forecast' | 'notify';

export interface OnboardCtx {
  hasLedger: boolean;
  balanceSet: boolean;
  hasEntries: boolean;
  sawForecast: boolean;
  /** 'unsupported'면 알림 단계를 건너뛴다 */
  notif: NotificationPermission | 'unsupported';
}

export interface Step {
  id: StepId;
  title: string;
  sub: string;
  done: boolean;
}

export function onboardSteps(c: OnboardCtx): Step[] {
  const steps: Step[] = [
    { id: 'import', title: '은행 내역 불러오기', sub: '거래내역 파일이나 결제 문자로 가계부, 고정 지출, 잔고를 한 번에 채워요', done: c.hasLedger },
    { id: 'balance', title: '지금 통장 잔고 맞추기', sub: '예측은 오늘 잔고에서 시작해요', done: c.balanceSet },
    { id: 'fixed', title: '월급과 고정 지출 확인', sub: '불러온 내역에서 찾은 항목이 맞는지 봐 주세요', done: c.hasEntries },
    { id: 'forecast', title: '1년 잔고 흐름 보기', sub: '언제 빠듯해지는지 미리 알려 드려요', done: c.sawForecast },
  ];
  if (c.notif !== 'unsupported') {
    steps.push({ id: 'notify', title: '카드 결제일 알림 켜기', sub: '결제일 하루 전에 얼마 빠져나가는지 알려 드려요', done: c.notif !== 'default' });
  }
  return steps;
}

const uidKey = () => {
  try { return localStorage.getItem('cashflow_uid') || 'anon'; } catch { return 'anon'; }
};
const KEY = () => `jalsalja_onboard_${uidKey()}`;

type Mode = 'on' | 'off';

function getMode(): Mode | null {
  try { return localStorage.getItem(KEY()) as Mode | null; } catch { return null; }
}

export function setOnboard(mode: Mode): void {
  try { localStorage.setItem(KEY(), mode); } catch { /* 무시 */ }
}

/** 클라우드에서 불러온 뒤 한 번만 정한다: 그때 비어 있던 계정만 켠다. 이미 정했으면 그대로. */
export function decideOnboard(isFresh: boolean): void {
  if (!getMode()) setOnboard(isFresh ? 'on' : 'off');
}

export function onboardActive(): boolean {
  return getMode() === 'on';
}

export function markForecastSeen(): void {
  try { localStorage.setItem(`jalsalja_saw_forecast_${uidKey()}`, '1'); } catch { /* 무시 */ }
}

export function sawForecast(): boolean {
  try { return localStorage.getItem(`jalsalja_saw_forecast_${uidKey()}`) === '1'; } catch { return false; }
}
