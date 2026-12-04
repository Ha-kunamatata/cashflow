import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs';
import { pdfToItems, pagesToRows, itemsToLines, type PdfItem } from './pdfRows';
import { rowsToTransactions } from './bankImport';

const fx = (n: string) => new Uint8Array(readFileSync(fileURLToPath(new URL(`./__fixtures__/${n}`, import.meta.url))));
const rowsOf = async (n: string) => pagesToRows(await pdfToItems(fx(n), undefined, pdfjs));

describe('pdf statements', () => {
  it('reads a two-page bank statement with empty cells and a wrapped memo', async () => {
    const rows = await rowsOf('bank.pdf');
    expect(rows[0]).toEqual(['거래일시', '적요', '기재내용', '찾으신금액', '맡기신금액', '거래후잔액', '거래점']);
    expect(rows.length - 1).toBe(46);
    const txs = rowsToTransactions(rows, new Date(2026, 11, 4));
    expect(txs).toHaveLength(46);
    expect(txs[0]).toMatchObject({ date: '2026-10-01', time: '09:00', type: 'expense', amount: 4000, desc: '스타벅스 강남', balance: 1496000 });
    const salary = txs.find((t) => /급여/.test(t.desc))!;
    expect(salary).toMatchObject({ type: 'income', amount: 3200000 });
    // 두 줄로 나뉜 적요가 한 칸으로 합쳐지고 금액 칸은 그대로다
    expect(rows[6][1]).toBe('체크카드 결제 (해외승인 포함)');
    expect(rows[6][3]).toBe('15,850');
    // 합계 줄은 거래로 들어가지 않는다
    expect(txs.every((t) => t.amount < 4000000)).toBe(true);
    // 마지막 거래의 잔액이 맞게 이어진다
    const last = txs[txs.length - 1];
    expect(last.balance).toBeGreaterThan(0);
  });

  it('reads date and time stacked in one cell', async () => {
    const txs = rowsToTransactions(await rowsOf('twoline.pdf'), new Date(2026, 11, 4));
    expect(txs).toHaveLength(8);
    expect(txs[0]).toMatchObject({ date: '2026-11-02', time: '10:30', type: 'expense', amount: 10000, desc: '올리브영 명동' });
    expect(txs[1]).toMatchObject({ type: 'income', amount: 20000, desc: '홍길동' });
  });

  it('reads a card statement without a year', async () => {
    const txs = rowsToTransactions(await rowsOf('card.pdf'), new Date(2026, 11, 4));
    expect(txs).toHaveLength(10);
    expect(txs[0]).toMatchObject({ date: '2026-11-03', type: 'expense', amount: 7000, desc: '쿠팡이츠' });
  });
});

describe('pagesToRows', () => {
  const it8 = (str: string, x: number, y: number, w = str.length * 5): PdfItem => ({ str, x, y, w, h: 8 });
  it('keeps columns aligned when a cell is empty', () => {
    const page = [
      it8('일자', 10, 700), it8('출금', 100, 700), it8('입금', 150, 700), it8('잔액', 200, 700),
      it8('2026.11.01', 10, 680), it8('5,000', 100, 680), it8('95,000', 200, 680),
      it8('2026.11.02', 10, 660), it8('10,000', 150, 660), it8('105,000', 200, 660),
    ];
    const rows = pagesToRows([page]);
    expect(rows[1]).toEqual(['2026.11.01', '5,000', '', '95,000']);
    expect(rows[2]).toEqual(['2026.11.02', '', '10,000', '105,000']);
  });
  it('splits a whole line given as one string', () => {
    const lines = itemsToLines([{ str: '2026.11.01   스타벅스   5,000', x: 0, y: 100, w: 150, h: 8 }]);
    expect(lines[0].cells.map((c) => c.text)).toEqual(['2026.11.01', '스타벅스', '5,000']);
  });
  it('explains scanned files and files without a table', () => {
    expect(() => pagesToRows([[]])).toThrow(/스캔/);
    expect(() => pagesToRows([[it8('안녕하세요', 10, 10)]])).toThrow(/표를 찾지/);
  });
});
