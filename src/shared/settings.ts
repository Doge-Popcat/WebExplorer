export type ThemeMode = 'system' | 'light' | 'dark';
export type Accent = 'ink' | 'teal' | 'amber' | 'rose';

export interface Settings {
  version: 1;
  autoOpenOnStartup: boolean;
  restoreLastWorkspace: boolean;
  theme: ThemeMode;
  accent: Accent;
  editorFontSize: number;
  tabSize: 2 | 4 | 8;
  wordWrap: boolean;
  lineNumbers: boolean;
  closeBrackets: boolean;
  highlightActiveLine: boolean;
  autoSave: boolean;
  markdownBreaks: boolean;
  markdownRawHtml: boolean;
  markdownHighlight: boolean;
  htmlScripts: boolean;
  videoAutoplay: boolean;
  confirmDelete: boolean;
  companionPort: number;
  notebookAutoStartKernel: boolean;
  /** Opt-in: dragged files/folders on ordinary web pages open as OPFS import copies. */
  browserFileDrop: boolean;
}

export const SETTINGS_KEY = 'settings';

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  autoOpenOnStartup: true,
  restoreLastWorkspace: true,
  theme: 'system',
  accent: 'ink',
  editorFontSize: 14,
  tabSize: 2,
  wordWrap: true,
  lineNumbers: true,
  closeBrackets: true,
  highlightActiveLine: true,
  autoSave: false,
  markdownBreaks: true,
  markdownRawHtml: false,
  markdownHighlight: true,
  htmlScripts: false,
  videoAutoplay: false,
  confirmDelete: true,
  companionPort: 17321,
  notebookAutoStartKernel: true,
  browserFileDrop: false,
};

const THEMES: ThemeMode[] = ['system', 'light', 'dark'];
const ACCENTS: Accent[] = ['ink', 'teal', 'amber', 'rose'];
const TAB_SIZES = [2, 4, 8];

/** Merge unknown storage data over defaults, validating every field. Never throws. */
export function normalizeSettings(raw: unknown): Settings {
  const source = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const bool = (key: keyof Settings): boolean => {
    const value = source[key];
    return typeof value === 'boolean' ? value : (DEFAULT_SETTINGS[key] as boolean);
  };
  const theme = source.theme as ThemeMode;
  const accent = source.accent as Accent;
  const fontSize = Number(source.editorFontSize);
  const tabSize = Number(source.tabSize);
  const companionPort = Number(source.companionPort);
  return {
    version: 1,
    autoOpenOnStartup: bool('autoOpenOnStartup'),
    restoreLastWorkspace: bool('restoreLastWorkspace'),
    theme: THEMES.includes(theme) ? theme : DEFAULT_SETTINGS.theme,
    accent: ACCENTS.includes(accent) ? accent : DEFAULT_SETTINGS.accent,
    editorFontSize:
      Number.isFinite(fontSize) && fontSize >= 11 && fontSize <= 24
        ? Math.round(fontSize)
        : DEFAULT_SETTINGS.editorFontSize,
    tabSize: TAB_SIZES.includes(tabSize) ? (tabSize as 2 | 4 | 8) : DEFAULT_SETTINGS.tabSize,
    wordWrap: bool('wordWrap'),
    lineNumbers: bool('lineNumbers'),
    closeBrackets: bool('closeBrackets'),
    highlightActiveLine: bool('highlightActiveLine'),
    autoSave: bool('autoSave'),
    markdownBreaks: bool('markdownBreaks'),
    markdownRawHtml: bool('markdownRawHtml'),
    markdownHighlight: bool('markdownHighlight'),
    htmlScripts: bool('htmlScripts'),
    videoAutoplay: bool('videoAutoplay'),
    confirmDelete: bool('confirmDelete'),
    companionPort:
      Number.isInteger(companionPort) && companionPort >= 1024 && companionPort <= 65535
        ? companionPort
        : DEFAULT_SETTINGS.companionPort,
    notebookAutoStartKernel: bool('notebookAutoStartKernel'),
    browserFileDrop: bool('browserFileDrop'),
  };
}

export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.local.get(SETTINGS_KEY);
  return normalizeSettings(stored[SETTINGS_KEY]);
}

export async function saveSettings(settings: Settings): Promise<Settings> {
  const normalized = normalizeSettings(settings);
  await chrome.storage.local.set({ [SETTINGS_KEY]: normalized });
  return normalized;
}
