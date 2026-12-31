import { validateEntryName } from '../app/lib/path';

/** OPFS directory holding private copies created by the browser-wide drop receiver. */
export const DROP_IMPORT_ROOT = 'folio-drop-imports';
const PENDING_PREFIX = 'folio:pendingDropImport:';

export const MAX_DROP_IMPORT_FILES = 500;
export const MAX_DROP_IMPORT_BYTES = 300 * 1024 * 1024;
export const MAX_DROP_IMPORT_DIRECTORIES = 2000;

export interface PendingDropImport {
  id: string;
  name: string;
  importedAt: number;
  fileCount: number;
  /** Set only when the user dropped exactly one top-level file. */
  autoOpenFile: string | null;
  totalBytes: number;
}

export function pendingDropImportKey(id: string): string {
  return `${PENDING_PREFIX}${id}`;
}

/** Validate one relative path supplied by a drop message before touching OPFS. */
export function normalizeDropImportPath(raw: unknown): string {
  if (typeof raw !== 'string') throw new Error('文件路径无效');
  const path = raw.replace(/\\/g, '/').replace(/^\/+/, '');
  if (!path || path.length > 2000) throw new Error('文件路径为空或过长');
  const parts = path.split('/');
  for (const part of parts) {
    if (!part) throw new Error('文件路径包含空目录名');
    const error = validateEntryName(part);
    if (error) throw new Error(`无法导入“${part}”：${error}`);
  }
  return parts.join('/');
}

export function sanitizeDropImportName(raw: unknown): string {
  const text = typeof raw === 'string' ? raw : '';
  const cleaned = text.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 120);
  return cleaned || '拖放导入';
}

async function importsRoot(create: boolean): Promise<FileSystemDirectoryHandle> {
  if (!navigator.storage?.getDirectory) throw new Error('当前浏览器不支持 OPFS 副本存储');
  const opfs = await navigator.storage.getDirectory();
  return opfs.getDirectoryHandle(DROP_IMPORT_ROOT, { create });
}

export async function createDropImportDirectory(id: string): Promise<FileSystemDirectoryHandle> {
  const root = await importsRoot(true);
  return root.getDirectoryHandle(id, { create: true });
}

export async function removeDropImportDirectory(id: string): Promise<void> {
  try {
    const root = await importsRoot(false);
    await root.removeEntry(id, { recursive: true });
  } catch {
    // Cleanup is best-effort.
  }
}

export async function storePendingDropImport(meta: PendingDropImport): Promise<void> {
  await chrome.storage.session.set({ [pendingDropImportKey(meta.id)]: meta });
}

/** Read and remove the one-shot handoff from drop-receiver.html to app.html. */
export async function consumePendingDropImport(
  id: string,
): Promise<{ meta: PendingDropImport; handle: FileSystemDirectoryHandle } | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const key = pendingDropImportKey(id);
  const stored = await chrome.storage.session.get(key);
  const meta = stored[key] as PendingDropImport | undefined;
  if (!meta || meta.id !== id || typeof meta.name !== 'string') return null;
  let handle: FileSystemDirectoryHandle;
  try {
    const root = await importsRoot(false);
    handle = await root.getDirectoryHandle(id);
  } catch {
    await chrome.storage.session.remove(key).catch(() => undefined);
    return null;
  }
  await chrome.storage.session.remove(key).catch(() => undefined);
  return { meta, handle };
}
