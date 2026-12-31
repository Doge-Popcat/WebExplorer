import type { FileKind, ViewMode } from './lib/fileKinds';

export interface WorkspaceState {
  id: string;
  name: string;
  /** "import" is a private OPFS copy; "index" is a zero-copy list of original handles. */
  kind: 'local' | 'demo' | 'import' | 'index';
  handle: FileSystemDirectoryHandle;
}

export type OfficeDraft =
  | { kind: 'docx'; html: string; edited: boolean }
  | { kind: 'xlsx'; edits: Record<string, string> }
  | { kind: 'pptx'; edits: Record<string, string> };

export interface OpenTab {
  id: string;
  path: string;
  name: string;
  kind: FileKind;
  mode: ViewMode;
  handle: FileSystemFileHandle;
  size: number;
  dirty: boolean;
  /** Present for text-backed files (text, code, Markdown, HTML, SVG). */
  text?: string;
  /** The File snapshot used by binary viewers (image, video, audio). */
  file?: File;
  /** Original Office bytes, retained in memory only while the tab is open. */
  bytes?: ArrayBuffer;
  /** Serializable in-memory edits so switching tabs does not discard Office work. */
  draft?: OfficeDraft;
  /** Explains why a file cannot be shown in its normal viewer. */
  unavailableReason?: string;
  savedAt?: number;
}

export interface ToastMessage {
  id: number;
  message: string;
  tone: 'info' | 'success' | 'error';
}

export interface ConfirmDialogState {
  title: string;
  message: string;
  detail?: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: 'primary' | 'danger';
  onConfirm: () => Promise<void> | void;
  onCancel?: () => void;
  hideCancel?: boolean;
}

export interface ChoiceDialogState {
  title: string;
  message: string;
  choices: Array<{
    label: string;
    tone?: 'primary' | 'danger' | 'ghost';
    onClick: () => Promise<void> | void;
  }>;
  onCancel: () => void;
}

export interface PromptDialogState {
  title: string;
  description?: string;
  initialValue?: string;
  placeholder?: string;
  confirmLabel?: string;
  validate?: (value: string) => string | null;
  onSubmit: (value: string) => Promise<void> | void;
}
