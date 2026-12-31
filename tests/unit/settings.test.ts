import { describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS, normalizeSettings } from '../../src/shared/settings';

describe('settings validation', () => {
  it('returns defaults for missing or corrupt settings', () => {
    expect(normalizeSettings(undefined)).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings('oops')).toEqual(DEFAULT_SETTINGS);
    expect(normalizeSettings({ theme: 'neon', editorFontSize: 99, tabSize: 7 })).toEqual(DEFAULT_SETTINGS);
  });

  it('keeps valid overrides and ignores unknown keys', () => {
    const value = normalizeSettings({ theme: 'dark', editorFontSize: 18, markdownRawHtml: true, evil: 'x' });
    expect(value.theme).toBe('dark');
    expect(value.editorFontSize).toBe(18);
    expect(value.markdownRawHtml).toBe(true);
    expect(value.wordWrap).toBe(DEFAULT_SETTINGS.wordWrap);
    expect('evil' in value).toBe(false);
  });

  it('does not mutate the input draft', () => {
    const draft = { ...DEFAULT_SETTINGS, theme: 'light' as const };
    const snapshot = JSON.stringify(draft);
    normalizeSettings(draft);
    expect(JSON.stringify(draft)).toBe(snapshot);
    expect(draft.theme).toBe('light');
  });

  it('validates Companion port and Notebook settings', () => {
    expect(normalizeSettings({ companionPort: 17322, notebookAutoStartKernel: false })).toMatchObject({
      companionPort: 17322,
      notebookAutoStartKernel: false,
    });
    expect(normalizeSettings({ companionPort: 80 }).companionPort).toBe(DEFAULT_SETTINGS.companionPort);
    expect(normalizeSettings({ companionPort: 70000 }).companionPort).toBe(DEFAULT_SETTINGS.companionPort);
    expect(normalizeSettings({ companionPort: 'abc' }).companionPort).toBe(DEFAULT_SETTINGS.companionPort);
  });

  it('defaults the browser-wide drop takeover to off and only accepts booleans', () => {
    expect(DEFAULT_SETTINGS.browserFileDrop).toBe(false);
    expect(normalizeSettings({ browserFileDrop: true }).browserFileDrop).toBe(true);
    expect(normalizeSettings({ browserFileDrop: 'yes' }).browserFileDrop).toBe(false);
  });
});
