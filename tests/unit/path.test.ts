import { describe, expect, it } from 'vitest';
import {
  basename,
  dirname,
  extname,
  formatBytes,
  joinPath,
  normalizePath,
  parseHref,
  relativePathFrom,
  uniqueCopyName,
  validateEntryName,
} from '../../src/app/lib/path';

describe('workspace path normalization', () => {
  it('normalizes slashes and dot segments', () => {
    expect(normalizePath('docs\\guide.md')).toBe('docs/guide.md');
    expect(normalizePath('/docs/./a/../b.png')).toBe('docs/b.png');
    expect(normalizePath('')).toBe('');
  });

  it('refuses to escape the workspace root', () => {
    expect(() => normalizePath('../secret.txt')).toThrow();
    expect(() => normalizePath('docs/../../secret.txt')).toThrow();
  });

  it('returns directory, base and extension', () => {
    expect(dirname('docs/guide.md')).toBe('docs');
    expect(dirname('guide.md')).toBe('');
    expect(basename('docs/guide.md')).toBe('guide.md');
    expect(extname('archive.tar.GZ')).toBe('gz');
    expect(extname('.env')).toBe('');
    expect(extname('README')).toBe('');
    expect(joinPath('docs', '', 'a.md')).toBe('docs/a.md');
  });
});

describe('markdown link resolution', () => {
  it('resolves relative paths against the containing folder', () => {
    expect(parseHref('docs/guide.md', 'images/a.png')).toMatchObject({
      external: false, path: 'docs/images/a.png', query: '', hash: '',
    });
    expect(parseHref('docs/sub/guide.md', '../intro.md#start')).toMatchObject({
      external: false, path: 'docs/intro.md', hash: '#start',
    });
    expect(parseHref('a.md', '/root.md?raw')).toMatchObject({
      external: false, path: 'root.md', query: 'raw',
    });
  });

  it('URL-decodes Chinese and spaces', () => {
    expect(parseHref('a.md', '%E7%AC%94%E8%AE%B0/%E6%96%87%E4%BB%B6%20one.md').path).toBe('笔记/文件 one.md');
  });

  it('keeps same-document anchors and detects external URLs', () => {
    expect(parseHref('docs/a.md', '#section')).toMatchObject({ external: false, path: 'docs/a.md', hash: '#section' });
    expect(parseHref('docs/a.md', 'https://example.com/x').external).toBe(true);
    expect(parseHref('docs/a.md', '//example.com/x').external).toBe(true);
    expect(parseHref('docs/a.md', 'mailto:a@b.c').external).toBe(true);
    expect(parseHref('docs/a.md', 'javascript:alert(1)').external).toBe(true);
  });

  it('rejects links escaping the root', () => {
    expect(() => parseHref('a.md', '../../etc/passwd')).toThrow();
  });
});

describe('file names and copies', () => {
  it('validates Windows names', () => {
    expect(validateEntryName('note.md')).toBeNull();
    expect(validateEntryName('新文件.txt')).toBeNull();
    expect(validateEntryName('')).toMatch(/不能为空/);
    expect(validateEntryName('a/b')).not.toBeNull();
    expect(validateEntryName('a:b')).not.toBeNull();
    expect(validateEntryName('bad.')).not.toBeNull();
    expect(validateEntryName('CON')).not.toBeNull();
    expect(validateEntryName('com1.txt')).not.toBeNull();
    expect(validateEntryName('console.txt')).toBeNull();
  });

  it('creates unique copy names, case-insensitively', () => {
    expect(uniqueCopyName('note.md', false, new Set())).toBe('note - 副本.md');
    expect(uniqueCopyName('note.md', false, new Set(['note - 副本.md']))).toBe('note - 副本 (2).md');
    expect(uniqueCopyName('Folder', true, new Set(['folder - 副本']))).toBe('Folder - 副本 (2)');
  });

  it('formats sizes and relative paths', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(2048)).toBe('2.0 KB');
    expect(relativePathFrom('docs/sub', 'docs/a.md')).toBe('../../docs/a.md');
    expect(relativePathFrom('', 'a.md')).toBe('a.md');
  });
});
