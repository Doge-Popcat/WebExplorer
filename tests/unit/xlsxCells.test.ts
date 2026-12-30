import { describe, expect, it } from 'vitest';
import {
  cellEditKey,
  columnLetter,
  formatCellValue,
  parseCellEditKey,
  parseCellInput,
} from '../../src/app/lib/xlsxCells';

describe('spreadsheet helpers', () => {
  it('converts column numbers to letters', () => {
    expect(columnLetter(1)).toBe('A');
    expect(columnLetter(26)).toBe('Z');
    expect(columnLetter(27)).toBe('AA');
    expect(columnLetter(52)).toBe('AZ');
    expect(columnLetter(702)).toBe('ZZ');
    expect(columnLetter(703)).toBe('AAA');
    expect(() => columnLetter(0)).toThrow();
  });

  it('round-trips edit keys', () => {
    const key = cellEditKey(12, 7, 4);
    expect(parseCellEditKey(key)).toEqual({ sheetId: 12, row: 7, column: 4 });
    expect(parseCellEditKey('bad')).toBeNull();
    expect(parseCellEditKey('1:0:2')).toBeNull();
  });

  it('formats ExcelJS values without throwing', () => {
    expect(formatCellValue(null)).toBe('');
    expect(formatCellValue(42)).toBe('42');
    expect(formatCellValue(true)).toBe('true');
    expect(formatCellValue({ formula: 'SUM(B2:B4)' })).toBe('=SUM(B2:B4)');
    expect(formatCellValue({ richText: [{ text: '你' }, { text: '好' }] })).toBe('你好');
    expect(formatCellValue({ text: 'Open', hyperlink: 'https://example.com' })).toBe('Open');
    expect(formatCellValue({ result: 3.14, formula: 'PI()' })).toBe('=PI()');
    expect(formatCellValue(new Date('2026-01-02T00:00:00Z'))).toBe('2026-01-02');
  });

  it('parses cell input into formulas, numbers and strings', () => {
    expect(parseCellInput('')).toBeNull();
    expect(parseCellInput('=SUM(A1:A3)')).toEqual({ formula: 'SUM(A1:A3)' });
    expect(parseCellInput('42')).toBe(42);
    expect(parseCellInput('-3.5')).toBe(-3.5);
    expect(parseCellInput('1e3')).toBe(1000);
    expect(parseCellInput('007')).toBe(7);
    expect(parseCellInput('hello')).toBe('hello');
    expect(parseCellInput('1,234')).toBe('1,234');
  });
});
