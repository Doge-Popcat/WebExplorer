import { describe, expect, it } from 'vitest';
import { parseDelimitedPreview } from '../../src/app/lib/dataPreview';

describe('data preview CSV/TSV parsing', () => {
  it('parses quoted fields, doubled quotes, commas and CRLF', () => {
    const parsed = parseDelimitedPreview('name,note\r\nAlice,"hello, ""world"""\r\nBob,plain', ',');
    expect(parsed.rows).toEqual([
      ['name', 'note'],
      ['Alice', 'hello, "world"'],
      ['Bob', 'plain'],
    ]);
    expect(parsed.columns).toBe(2);
    expect(parsed.truncatedRows).toBe(false);
  });

  it('supports tab separated files and quoted newlines', () => {
    const parsed = parseDelimitedPreview('a\tb\n1\t"line one\nline two"', '\t');
    expect(parsed.rows).toEqual([
      ['a', 'b'],
      ['1', 'line one\nline two'],
    ]);
  });

  it('caps preview rows and columns and strips a UTF-8 BOM', () => {
    const parsed = parseDelimitedPreview('\uFEFFh1,h2,h3\n1,2,3\n4,5,6\n', ',', 2, 2);
    expect(parsed.rows).toEqual([
      ['h1', 'h2'],
      ['1', '2'],
    ]);
    expect(parsed.columns).toBe(2);
    expect(parsed.truncatedRows).toBe(true);
    expect(parsed.truncatedColumns).toBe(true);
  });
});
