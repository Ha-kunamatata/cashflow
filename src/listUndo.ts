// ════════════════════════════════════════════════════════
// listUndo.ts — 지운 항목을 원래 자리로 되돌리기
//  삭제 확인 창 대신 바로 지우고 '실행 취소'를 보여 준다.
//  되돌릴 때 목록이 그 사이 바뀌었어도(다른 항목 추가 등) 원래 순서에 가깝게 넣는다.
// ════════════════════════════════════════════════════════

export interface Removed<T> { index: number; item: T }

/** 조건에 맞는 항목을 뺀 새 목록과, 되돌릴 때 쓸 정보 */
export function removeWhere<T>(list: readonly T[] | null | undefined, pred: (x: T) => boolean): { list: T[]; removed: Removed<T>[] } {
  const removed: Removed<T>[] = [];
  const out: T[] = [];
  (list || []).forEach((x, index) => { if (pred(x)) removed.push({ index, item: x }); else out.push(x); });
  return { list: out, removed };
}

/** 지운 항목을 원래 자리에 다시 넣는다. 같은 항목이 이미 있으면(same) 넣지 않는다 */
export function restoreRemoved<T>(list: readonly T[] | null | undefined, removed: readonly Removed<T>[], same: (a: T, b: T) => boolean = (a, b) => a === b): T[] {
  const out = [...(list || [])];
  for (const { index, item } of [...removed].sort((a, b) => a.index - b.index)) {
    if (out.some((x) => same(x, item))) continue;
    out.splice(Math.min(index, out.length), 0, item);
  }
  return out;
}
