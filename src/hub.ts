// ════════════════════════════════════════════════════════
// hub.ts — 잘살자 홈(허브)의 순수 결정 (테스트 대상)
//  허브는 세 공간(智金體) 위에 있는 맨 위 화면이다.
//  · 한 줄 상태: 오늘 챙길 일이 몇 개 남았는지
//  · 뒤로가기: 공간의 첫 탭에서는 허브로, 허브에서는 앱 밖으로
//  · 처음 켤 때: 바로가기나 알림이 가리키는 곳이 없으면 허브
//  화면 그리기는 hubPage.ts, 공간 전환은 space.ts가 맡는다.
// ════════════════════════════════════════════════════════
import type { Todo } from './dashboard';

export type SpaceKey = 'money' | 'health' | 'growth';
export type View = 'hub' | SpaceKey;

export interface Summary {
  text: string;
  /** urgent: 오늘, 내일 돈이 모자랄 수 있는 일 / todo: 남은 일 / done: 오늘 뭔가 했고 남은 일 없음 / calm: 남은 일 없음 */
  tone: 'urgent' | 'todo' | 'done' | 'calm';
}

/** 허브 맨 위 한 줄. 남은 일 전체(목록에 안 보이는 것까지)를 센다 */
export function summaryLine(todos: Pick<Todo, 'tone'>[], didSomething: boolean): Summary {
  const n = todos.length;
  if (!n) {
    return didSomething
      ? { text: '오늘 챙길 일을 다 했어요', tone: 'done' }
      : { text: '지금 급한 일은 없어요', tone: 'calm' };
  }
  const urgent = todos.filter((t) => t.tone === 'danger').length;
  if (urgent) return { text: urgent === n ? `먼저 챙길 일이 ${n}개 있어요` : `챙길 일 ${n}개 중 ${urgent}개가 급해요`, tone: 'urgent' };
  return { text: `오늘 챙길 일이 ${n}개 남았어요`, tone: 'todo' };
}

export interface BackState {
  /** 지금 보이는 곳 */
  view: View;
  /** 공간의 첫 탭(오늘)에 있나 */
  atRoot: boolean;
  /** 허브에서 이 화면으로 바로 들어왔나 (공간 안에서 탭을 옮기면 false) */
  fromHub: boolean;
}

/**
 * 시트가 없을 때 뒤로가기가 갈 곳.
 * exit: 허브에서는 앱이 원래 하던 대로 / hub: 위로 / root: 공간의 오늘 탭으로
 */
export function backTarget(s: BackState): 'exit' | 'hub' | 'root' {
  if (s.view === 'hub') return 'exit';
  if (s.atRoot || s.fromHub) return 'hub';
  return 'root';
}

/** 홈 화면 바로가기(?action=)와 알림이 여는 곳. 시트만 여는 동작은 허브 위에 띄운다 */
const ACTION_VIEW: Record<string, View> = {
  'add-expense': 'hub',
  import: 'hub',
  share: 'hub',
  water: 'health',
  weight: 'health',
  forecast: 'money',
  loans: 'money',
  weekly: 'hub',
};

/** 로그인 직후 처음 보여 줄 곳. 지난번 공간이 아니라 늘 허브에서 시작한다 */
export function launchView(action: string | null | undefined): View {
  return (action && ACTION_VIEW[action]) || 'hub';
}

/** "함께 보면" 발견은 무거우니 하루에 한 번만 계산한다 */
export interface DayCache<T> { day: string; value: T }
export function cachedForDay<T>(cache: DayCache<T> | null, day: string): T | undefined {
  return cache && cache.day === day ? cache.value : undefined;
}

/** 허브 머리의 날짜: 12월 4일 금요일 */
export function hubDate(d: Date): string {
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${'일월화수목금토'[d.getDay()]}요일`;
}
