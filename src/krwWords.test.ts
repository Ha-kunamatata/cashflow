import { describe, it, expect } from 'vitest';
import { krwWords } from './krwWords';

describe('krwWords', () => {
  it('reads big round amounts', () => {
    expect(krwWords(100000000)).toBe('1억 원');
    expect(krwWords(5000000)).toBe('500만 원');
    expect(krwWords(1200000000000)).toBe('1조 2,000억 원');
  });
  it('reads mixed amounts', () => {
    expect(krwWords(123450000)).toBe('1억 2,345만 원');
    expect(krwWords(35000)).toBe('3만 5,000원');
    expect(krwWords(500)).toBe('500원');
  });
  it('accepts strings with commas and negatives', () => {
    expect(krwWords('1,500,000')).toBe('150만 원');
    expect(krwWords(-20000)).toBe('\u22122만 원');
  });
  it('is empty for nothing', () => {
    expect(krwWords('')).toBe('');
    expect(krwWords(0)).toBe('');
    expect(krwWords(null)).toBe('');
    expect(krwWords('abc')).toBe('');
  });
});
