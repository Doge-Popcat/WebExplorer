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

export interface DropImportFile {
  path: string;
  file: Blob;
}

export interface DropImportPayload {
  files: DropImportFile[];
  directories: string[];
  totalBytes: number;
}

/** Validate an incoming copy before touching OPFS; shared by receiver and in-app imports. */
export function validateDropImportPayload(rawFiles: unknown, rawDirectories: unknown): DropImportPayload {
  if (!Array.isArray(rawFiles)) throw new Error('拖放数据缺少文件列表');
  if (rawFiles.length > MAX_DROP_IMPORT_FILES) {
    throw new Error(`文件过多（${rawFiles.length} 个）；一次最多导入 ${MAX_DROP_IMPORT_FILES} 个文件`);
  }
  const files: DropImportFile[] = [];
  const seen = new Set<string>();
  let totalBytes = 0;
  for (const raw of rawFiles) {
    const item = raw as { path?: unknown; file?: unknown };
    const path = normalizeDropImportPath(item?.path);
    const file = item?.file as Blob | undefined;
    if (!file || typeof file.size !== 'number' || typeof file.arrayBuffer !== 'function') {
      throw new Error(`“${path}”不是可读取的文件`);
    }
    if (!Number.isFinite(file.size) || file.size < 0) throw new Error(`“${path}”的大小无效`);
    if (seen.has(path)) throw new Error(`拖放数据包含重复路径“${path}”`);
    seen.add(path);
    totalBytes += file.size;
    if (totalBytes > MAX_DROP_IMPORT_BYTES) {
      throw new Error(`拖放内容过大；一次最多导入 ${Math.round(MAX_DROP_IMPORT_BYTES / 1024 / 1024)} MB`);
    }
    files.push({ path, file });
  }
  const directories: string[] = [];
  const listed = rawDirectories === undefined ? [] : rawDirectories;
  if (!Array.isArray(listed)) throw new Error('拖放数据中的文件夹列表无效');
  if (listed.length > MAX_DROP_IMPORT_DIRECTORIES) throw new Error('拖放内容中的文件夹数量过多');
  for (const raw of listed) {
    const path = normalizeDropImportPath(raw);
    if (seen.has(path)) throw new Error(`路径“${path}”同时被当作文件和文件夹`);
    seen.add(path);
    directories.push(path);
  }
  // A file cannot also be an ancestor directory of another entry.
  const filePaths = new Set(files.map((item) => item.path));
  for (const path of seen) {
    const parts = path.split('/');
    for (let index = 1; index < parts.length; index += 1) {
      if (filePaths.has(parts.slice(0, index).join('/'))) {
        throw new Error(`拖放数据中的路径冲突：“${path}”`);
      }
    }
  }
  return { files, directories, totalBytes };
}

async function importDirectoryAt(
  root: FileSystemDirectoryHandle,
  path: string,
  create: boolean,
): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const part of path.split('/').filter(Boolean)) {
    current = await current.getDirectoryHandle(part, { create });
  }
  return current;
}

/**
 * Write files/directories into a fresh OPFS import directory. On any error the
 * partial UUID directory is removed. The caller is responsible for storing the
 * returned metadata and opening/navigating the app.
 */
export async function writeDropImportDirectory(
  id: string,
  incoming: DropImportPayload,
  displayName: string,
  autoOpenFile: string | null,
  onProgress?: (done: number, total: number, path: string) => void,
): Promise<PendingDropImport> {
  const dir = await createDropImportDirectory(id);
  try {
    const dirs = [...incoming.directories].sort((a, b) => a.split('/').length - b.split('/').length);
    for (const path of dirs) await importDirectoryAt(dir, path, true);
    let done = 0;
    for (const { path, file } of incoming.files) {
      done += 1;
      onProgress?.(done, incoming.files.length, path);
      const parts = path.split('/');
      const name = parts.pop() as string;
      const parent = await importDirectoryAt(dir, parts.join('/'), true);
      const handle = await parent.getFileHandle(name, { create: true });
      const writable = await handle.createWritable();
      try {
        await writable.write(file);
        await writable.close();
      } catch (reason) {
        try {
          await writable.abort();
        } catch {
          // Ignore abort errors; the original error is more useful.
        }
        throw reason;
      }
    }
    return {
      id,
      name: sanitizeDropImportName(displayName),
      importedAt: Date.now(),
      fileCount: incoming.files.length,
      autoOpenFile: autoOpenFile && incoming.files.some((item) => item.path === autoOpenFile) ? autoOpenFile : null,
      totalBytes: incoming.totalBytes,
    };
  } catch (reason) {
    await removeDropImportDirectory(id);
    throw reason;
  }
}
