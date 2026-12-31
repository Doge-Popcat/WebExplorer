import { describe, expect, it } from 'vitest';
import { normalizeDropImportPath, sanitizeDropImportName } from '../../src/shared/dropImport';

describe('drop import path validation', () => {
  it('accepts nested relative paths, normalizes slashes and strips a leading slash', () => {
    expect(normalizeDropImportPath('/docs/guides/start.md')).toBe('docs/guides/start.md');
    expect(normalizeDropImportPath('docs\\示例.txt')).toBe('docs/示例.txt');
    expect(normalizeDropImportPath('a/b/文件.pdf')).toBe('a/b/文件.pdf');
  });

  it('rejects traversal, empty segments and Windows-reserved names', () => {
    expect(() => normalizeDropImportPath('../outside.txt')).toThrow();
    expect(() => normalizeDropImportPath('docs/../../outside.txt')).toThrow();
    expect(() => normalizeDropImportPath('docs//notes.txt')).toThrow();
    expect(() => normalizeDropImportPath('docs/CON.txt')).toThrow();
    expect(() => normalizeDropImportPath('docs/bad?.txt')).toThrow();
    expect(() => normalizeDropImportPath('')).toThrow();
  });

  it('sanitizes the display name shown for an imported copy', () => {
    expect(sanitizeDropImportName('  项目资料  ')).toBe('项目资料');
    expect(sanitizeDropImportName('a\nb')).toBe('ab');
    expect(sanitizeDropImportName('')).toBe('拖放导入');
  });
});
