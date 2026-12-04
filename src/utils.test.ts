import { describe, it, expect } from 'vitest';
import { escapeHtml, p2, dateKey, yyyymm, fmtFull, fmtShort, fmtSigned, addDays, toastDuration, parseAmountInput, formatAmountInput, dangerHint, dialogFocusTarget, isUnnamedClose } from './utils';

describe('escapeHtml', () => {
  it('escapes ampersand', () => expect(escapeHtml('a&b')).toBe('a&amp;b'));
  it('escapes less-than', () => expect(escapeHtml('<b>')).toBe('&lt;b&gt;'));
  it('escapes double quotes', () => expect(escapeHtml('"hi"')).toBe('&quot;hi&quot;'));
  it('escapes single quotes', () => expect(escapeHtml("it's")).toBe('it&#39;s'));
  it('handles null/undefined safely', () => {
    expect(escapeHtml(null)).toBe('');
    expect(escapeHtml(undefined)).toBe('');
  });
  it('passes through safe strings', () => expect(escapeHtml('hello')).toBe('hello'));
});

describe('p2', () => {
  it('pads single digit', () => expect(p2(3)).toBe('03'));
  it('leaves double digit unchanged', () => expect(p2(12)).toBe('12'));
  it('accepts string input', () => expect(p2('5')).toBe('05'));
});

describe('dateKey', () => {
  it('formats date as YYYY-MM-DD', () => {
    expect(dateKey(new Date(2024, 0, 5))).toBe('2024-01-05');
  });
  it('handles end of year', () => {
    expect(dateKey(new Date(2023, 11, 31))).toBe('2023-12-31');
  });
  it('accepts string input', () => {
    expect(dateKey('2024-06-15')).toBe('2024-06-15');
  });
});

describe('yyyymm', () => {
  it('returns correct YYYYMM number', () => {
    expect(yyyymm(new Date(2024, 2, 1))).toBe(202403);
  });
  it('handles December correctly', () => {
    expect(yyyymm(new Date(2023, 11, 1))).toBe(202312);
  });
});

describe('addDays', () => {
  it('adds positive days', () => {
    const result = addDays(new Date(2024, 0, 1), 5);
    expect(result.getDate()).toBe(6);
    expect(result.getMonth()).toBe(0);
  });
  it('crosses month boundary', () => {
    const result = addDays(new Date(2024, 0, 30), 3);
    expect(result.getMonth()).toBe(1);
    expect(result.getDate()).toBe(2);
  });
  it('handles negative days', () => {
    const result = addDays(new Date(2024, 0, 10), -3);
    expect(result.getDate()).toBe(7);
  });
});

describe('fmtFull', () => {
  it('formats with 원 suffix', () => expect(fmtFull(50000)).toBe('50,000원'));
  it('handles zero', () => expect(fmtFull(0)).toBe('0원'));
  it('handles null', () => expect(fmtFull(null)).toBe('0원'));
  it('handles string number', () => expect(fmtFull('1000')).toBe('1,000원'));
  it('shows a real minus sign for negative', () => expect(fmtFull(-1500)).toBe('\u22121,500원'));
});

describe('fmtShort', () => {
  it('formats numbers under 10,000 as-is', () => expect(fmtShort(9999)).toBe('9,999원'));
  it('formats 10,000 as 1만원', () => expect(fmtShort(10000)).toBe('1만원'));
  it('formats 50,000 as 5만원', () => expect(fmtShort(50000)).toBe('5만원'));
  it('formats 100,000,000 as 1억원', () => expect(fmtShort(100_000_000)).toBe('1억원'));
  it('handles negative', () => expect(fmtShort(-50000)).toBe('\u22125만원'));
});

describe('fmtSigned', () => {
  it('adds + for positive', () => expect(fmtSigned(10000)).toBe('+1만원'));
  it('adds a real minus sign for negative', () => expect(fmtSigned(-10000)).toBe('\u22121만원'));
  it('adds + for zero', () => expect(fmtSigned(0)).toBe('+0원'));
});

describe('toastDuration', () => {
  it('gives short messages at least 2.2 seconds', () => expect(toastDuration('저장했어요')).toBe(2200));
  it('grows with length and caps at 5 seconds', () => {
    expect(toastDuration('가'.repeat(30))).toBe(1500 + 30 * 60);
    expect(toastDuration('가'.repeat(200))).toBe(5000);
  });
  it('leaves time to press an action (5 to 8 seconds)', () => {
    expect(toastDuration('지웠어요', true)).toBe(5000);
    expect(toastDuration('가'.repeat(200), true)).toBe(8000);
  });
  it('counts Korean characters, not bytes', () => expect(toastDuration('가'.repeat(20))).toBe(toastDuration('a'.repeat(20))));
  it('handles empty text', () => expect(toastDuration('')).toBe(2200));
});

describe('parseAmountInput', () => {
  it('reads digits through commas and units', () => {
    expect(parseAmountInput('100,000')).toBe(100000);
    expect(parseAmountInput(' 50,000원 ')).toBe(50000);
  });
  it('returns 0 for empty or non-numeric text', () => {
    expect(parseAmountInput('')).toBe(0);
    expect(parseAmountInput('abc')).toBe(0);
    expect(parseAmountInput(null)).toBe(0);
  });
  it('ignores a minus sign (amounts are never negative here)', () => expect(parseAmountInput('-3000')).toBe(3000));
  it('accepts numbers', () => expect(parseAmountInput(12000)).toBe(12000));
});

describe('formatAmountInput', () => {
  it('adds thousands separators', () => expect(formatAmountInput(1234567)).toBe('1,234,567'));
  it('shows 0 for nothing', () => expect(formatAmountInput(null)).toBe('0'));
  it('drops fractions and negatives', () => {
    expect(formatAmountInput(999.9)).toBe('999');
    expect(formatAmountInput(-5)).toBe('0');
  });
  it('round-trips with parseAmountInput', () => expect(parseAmountInput(formatAmountInput(300000))).toBe(300000));
});

describe('dangerHint', () => {
  it('reads the amount back in short form', () => expect(dangerHint(100000)).toBe('잔고가 10만원보다 적어질 것 같으면 알려 드려요'));
  it('explains that 0 turns the alert off', () => expect(dangerHint(0)).toMatch(/보내지 않아요/));
});

describe('dialogFocusTarget', () => {
  it('focuses the input when typing is required', () => expect(dialogFocusTarget({ typeToConfirm: '삭제', danger: true })).toBe('input'));
  it('focuses cancel for dangerous actions', () => expect(dialogFocusTarget({ danger: true })).toBe('cancel'));
  it('focuses ok for dangerous one-button notices', () => expect(dialogFocusTarget({ danger: true, cancel: null })).toBe('ok'));
  it('focuses ok otherwise', () => expect(dialogFocusTarget({})).toBe('ok'));
});

describe('isUnnamedClose', () => {
  it('names bare ✕ and × buttons', () => {
    expect(isUnnamedClose(' ✕ ', '')).toBe(true);
    expect(isUnnamedClose('×', 'btn')).toBe(true);
  });
  it('names icon-only buttons whose id or class says close', () => expect(isUnnamedClose('', 'btn-close-sheet')).toBe(true));
  it('leaves buttons with real text alone', () => {
    expect(isUnnamedClose('닫기', 'sheet-close-btn')).toBe(false);
    expect(isUnnamedClose('', 'btn-save')).toBe(false);
  });
});
