// 오늘 탭 요약: 링 카드의 줄마다 무엇을 보여 주고 어디로 보낼지 정한다 (순수 함수)
import * as A from './analytics';
import type { HealthData } from './model';

export type RowKey = 'weight' | 'sleep' | 'water' | 'exercise';

export interface TodayRow {
  key: RowKey;
  label: string;
  value: string; // 오른쪽에 보이는 값 (기록 전이면 안내 문구)
  done: boolean; // 오늘 목표를 채웠는지
  empty: boolean; // 아직 아무것도 기록하지 않았는지
}

const kg1 = (v: number) => v.toFixed(1);

/** 링 카드의 네 줄: 체중, 수면, 물, 운동 */
export function todayRows(h: HealthData, date: string): TodayRow[] {
  const w = h.weights[date];
  const sleep = h.sleep?.[date];
  const sleepGoal = h.profile.sleepGoal || 7;
  const water = h.water[date] || 0;
  const waterGoal = h.profile.waterGoal || 8;
  const c = A.dayCompletion(h, date);
  return [
    { key: 'weight', label: '체중', value: w != null ? `${kg1(w)}kg` : '기록 전', done: w != null, empty: w == null },
    { key: 'sleep', label: '수면', value: sleep != null ? A.fmtHours(sleep) : '기록 전', done: sleep != null && sleep >= sleepGoal, empty: sleep == null },
    { key: 'water', label: '물', value: `${water}/${waterGoal}잔`, done: water >= waterGoal, empty: water === 0 },
    {
      key: 'exercise', label: '운동',
      value: c.scheduled ? `${c.done}/${c.scheduled}` : '쉬는 날',
      done: c.scheduled > 0 && c.done >= c.scheduled,
      empty: c.scheduled > 0 && c.done === 0,
    },
  ];
}

/** 운동 탭에서 루틴 카드를 맨 위에 둘지: 루틴이 있고, 진행 중인 루틴도 오늘 세트도 없을 때 */
export function routinesFirst(h: HealthData, running: boolean, date: string): boolean {
  return h.routines.length > 0 && !running && !(h.lifts?.[date]?.length);
}
