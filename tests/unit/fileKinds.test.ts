import { describe, expect, it } from 'vitest';
import {
  canToggleMode,
  classifyFile,
  defaultMode,
  languageKey,
} from '../../src/app/lib/fileKinds';

describe('file type routing', () => {
  it.each([
    ['README.md', 'markdown'],
    ['page.HTML', 'html'],
    ['logo.svg', 'svg'],
    ['photo.webp', 'image'],
    ['clip.mp4', 'video'],
    ['sound.flac', 'audio'],
    ['paper.pdf', 'pdf'],
    ['analysis.ipynb', 'notebook'],
    ['data.csv', 'data'],
    ['settings.json', 'data'],
    ['config.toml', 'data'],
    ['layout.yaml', 'data'],
    ['main.rs', 'text'],
    ['report.docx', 'docx'],
    ['sheet.xlsx', 'xlsx'],
    ['deck.pptx', 'pptx'],
    ['archive.zip', 'unsupported'],
    ['unknown.ext.xyz', 'unsupported'],
  ])('%s -> %s', (name, kind) => {
    expect(classifyFile(name)).toBe(kind);
  });

  it('decides default modes and mode toggles', () => {
    expect(defaultMode('markdown')).toBe('read');
    expect(defaultMode('text')).toBe('edit');
    expect(defaultMode('data')).toBe('read');
    expect(canToggleMode('markdown')).toBe(true);
    expect(canToggleMode('html')).toBe(true);
    expect(canToggleMode('svg')).toBe(true);
    expect(canToggleMode('data')).toBe(true);
    expect(canToggleMode('image')).toBe(false);
  });

  it('maps common code extensions to language keys', () => {
    expect(languageKey('a.js')).toBe('javascript');
    expect(languageKey('a.jsx')).toBe('jsx');
    expect(languageKey('a.ts')).toBe('typescript');
    expect(languageKey('a.tsx')).toBe('tsx');
    expect(languageKey('a.py')).toBe('python');
    expect(languageKey('Dockerfile')).toBe('dockerfile');
    expect(languageKey('unknown.bin')).toBe('plaintext');
  });
});
