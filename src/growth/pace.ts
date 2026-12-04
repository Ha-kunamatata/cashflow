// 시험 준비 페이스 (순수 함수): 주간 목표 공부 시간과 지금 속도
import * as D from '../health/date';
import { firstStudyDay, minutesBetween, minutesOn } from './analytics';
import type { Goal, GrowthData } from './model';

export interface ExamPace {
  /** 오늘부터 시험 전날까지 남은 날 (오늘 포함) */
  daysLeft: number;
  /** 목표를 만든 날부터 이 과목 공부 (분) */
  studiedMin: number;
  /** 이번 주(월요일부터 오늘까지) 공부 (분) */
  weekMin: number;
  /** 이번 주 목표 (분). 시험이 이번 주면 시험 전날까지 날수만큼 줄인다 */
  weekTargetMin: number | null;
  /** 오늘까지 해 뒀으면 좋을 양 (분) */
  dueByNowMin: number | null;
  status: 'done' | 'on' | 'tight' | 'behind' | null;
  /** 최근 4주(어제까지) 한 주 평균 (분). 기록이 1주 미만이면 null */
  avgWeekMin: number | null;
  /** 지금 페이스로 시험 전날까지 더 할 공부 (분) */
  moreMin: number | null;
  /** 목표 공부 시간을 채우려면 남은 기간 한 주에 필요한 분 */
  needWeekMin: number | null;
  /** 추천 주간 목표 (시간, 0.5 단위) */
  suggest: { hours: number; why: 'need' | 'avg' } | null;
}

const roundUpHalf = (h: number) => Math.max(0.5, Math.ceil(h * 2 - 1e-9) / 2);

/** 날짜가 있는 시험 목표만. 시험일이 지났으면 null */
export function examPace(g: GrowthData, x: Goal, today: string): ExamPace | null {
  if (!x.date || x.date <= today) return null;
  const subj = x.subjectId;
  const daysLeft = D.diff(today, x.date);
  const studiedMin = minutesBetween(g, x.createdOn, today, subj);
  const ws = D.weekStart(today);
  const weekMin = minutesBetween(g, ws, today, subj);

  // 이번 주 목표: 시험 전날이 이번 주 안이면 그날까지만
  const lastDay = D.add(x.date, -1);
  const weekEnd = D.add(ws, 6) < lastDay ? D.add(ws, 6) : lastDay;
  const weekDays = D.diff(ws, weekEnd) + 1;
  const target = x.weeklyHours ? x.weeklyHours * 60 : null;
  const weekTargetMin = target != null ? (target * weekDays) / 7 : null;
  // 오늘은 아직 남았으니 어제까지 몫 + 오늘 몫의 절반을 기준으로 본다
  const elapsed = Math.min(weekDays, D.diff(ws, today) + 0.5);
  const dueByNowMin = weekTargetMin != null ? (weekTargetMin * elapsed) / weekDays : null;
  let status: ExamPace['status'] = null;
  if (weekTargetMin != null && dueByNowMin != null) {
    status = weekMin >= weekTargetMin ? 'done' : weekMin >= dueByNowMin ? 'on' : weekMin >= dueByNowMin * 0.7 ? 'tight' : 'behind';
  }

  // 최근 4주 평균: 이 과목을 처음 기록한 날 이전은 빼고, 1주 이상 쌓였을 때만
  const first = firstStudyDay(g, subj);
  let avgWeekMin: number | null = null;
  if (first) {
    const start = [D.add(today, -28), first].sort()[1];
    const n = D.diff(start, today);
    if (n >= 7) avgWeekMin = (minutesBetween(g, start, D.add(today, -1), subj) / n) * 7;
  }
  // 오늘 한 공부는 이미 들어갔으니, 오늘 몫은 아직 덜 한 만큼만 더한다
  const todayMin = minutesOn(g, today, subj);
  const moreMin = avgWeekMin != null ? Math.max(0, (avgWeekMin / 7) * (daysLeft - 1) + Math.max(0, avgWeekMin / 7 - todayMin)) : null;

  const remaining = x.targetHours ? Math.max(0, x.targetHours * 60 - studiedMin) : null;
  const needWeekMin = remaining != null && remaining > 0 ? (remaining / daysLeft) * 7 : null;
  let suggest: ExamPace['suggest'] = null;
  if (needWeekMin != null) suggest = { hours: roundUpHalf(needWeekMin / 60), why: 'need' };
  else if (avgWeekMin != null && avgWeekMin >= 30) suggest = { hours: roundUpHalf(avgWeekMin / 60), why: 'avg' };

  return { daysLeft, studiedMin, weekMin, weekTargetMin, dueByNowMin, status, avgWeekMin, moreMin, needWeekMin, suggest };
}

/**
 * 앞날 예측용 대략적인 시간. 정확해 보이지 않게 크기에 맞춰 반올림한다.
 * 1시간 미만은 10분 단위, 10시간 미만은 1시간, 50시간 미만은 5시간, 그 위는 10시간 단위.
 */
export function roughHours(min: number): string {
  const h = min / 60;
  if (h < 1) { const m = Math.max(10, Math.round(min / 10) * 10); return m >= 60 ? '1시간' : `${m}분`; }
  const step = h < 10 ? 1 : h < 50 ? 5 : 10;
  return `${Math.round(h / step) * step}시간`;
}
