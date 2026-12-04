import { describe, it, expect } from 'vitest';
import { removeWhere, restoreRemoved } from './listUndo';

const byId = (a: { id: string }, b: { id: string }) => a.id === b.id;

describe('removeWhere / restoreRemoved', () => {
  const list = [{ id: 'a' }, { id: 'b' }, { id: 'c' }, { id: 'd' }];

  it('removes matching items and remembers where they were', () => {
    const r = removeWhere(list, (x) => x.id === 'b' || x.id === 'd');
    expect(r.list.map((x) => x.id)).toEqual(['a', 'c']);
    expect(r.removed.map((x) => x.index)).toEqual([1, 3]);
    expect(list).toHaveLength(4); // 원본은 그대로
  });

  it('puts items back in their old place', () => {
    const r = removeWhere(list, (x) => x.id === 'b');
    expect(restoreRemoved(r.list, r.removed, byId).map((x) => x.id)).toEqual(['a', 'b', 'c', 'd']);
  });

  it('copes with a list that changed in between', () => {
    const r = removeWhere(list, (x) => x.id === 'd');
    const shorter = r.list.slice(0, 1);
    expect(restoreRemoved(shorter, r.removed, byId).map((x) => x.id)).toEqual(['a', 'd']);
  });

  it('does not duplicate an item that is already back', () => {
    const r = removeWhere(list, (x) => x.id === 'a');
    expect(restoreRemoved(list, r.removed, byId)).toHaveLength(4);
  });

  it('handles empty input', () => {
    expect(removeWhere(undefined, () => true)).toEqual({ list: [], removed: [] });
    expect(restoreRemoved(null, [{ index: 3, item: 1 }])).toEqual([1]);
  });
});
