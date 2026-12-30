import { basename, dirname, normalizePath, uniqueCopyName, validateEntryName } from '../lib/path';

/** Upper bound for files loaded into the text editor. */
export const MAX_TEXT_BYTES = 8 * 1024 * 1024;
export const MAX_OFFICE_BYTES = 40 * 1024 * 1024;

export class EntryExistsError extends Error {
  constructor(name: string) {
    super(`“${name}” 已存在`);
    this.name = 'EntryExistsError';
  }
}

export class InvalidNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'InvalidNameError';
  }
}

type PermissionCapable = FileSystemHandle & {
  queryPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
  requestPermission?: (descriptor?: { mode?: 'read' | 'readwrite' }) => Promise<PermissionState>;
};

type MovableHandle = FileSystemHandle & {
  move?: {
    (newName: string): Promise<void>;
    (destination: FileSystemDirectoryHandle, newName?: string): Promise<void>;
  };
};

type IterableDirectoryHandle = FileSystemDirectoryHandle & {
  values(): AsyncIterableIterator<FileSystemHandle>;
  keys(): AsyncIterableIterator<string>;
};

export function isMoveSupported(handle: FileSystemHandle): boolean {
  return typeof (handle as MovableHandle).move === 'function';
}

export async function queryWorkspacePermission(handle: FileSystemDirectoryHandle): Promise<PermissionState> {
  const capable = handle as PermissionCapable;
  if (typeof capable.queryPermission !== 'function') return 'granted';
  try {
    return await capable.queryPermission({ mode: 'readwrite' });
  } catch {
    return 'prompt';
  }
}

export async function requestWorkspacePermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const capable = handle as PermissionCapable;
  if (typeof capable.requestPermission !== 'function') return true;
  try {
    return (await capable.requestPermission({ mode: 'readwrite' })) === 'granted';
  } catch {
    return false;
  }
}

export async function getDirectoryAt(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemDirectoryHandle> {
  let current = root;
  const normalized = normalizePath(path);
  if (!normalized) return root;
  for (const part of normalized.split('/')) {
    current = await current.getDirectoryHandle(part);
  }
  return current;
}

export async function getParentAndName(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<{ parent: FileSystemDirectoryHandle; name: string; dir: string }> {
  const normalized = normalizePath(path);
  if (!normalized) throw new Error('不能对工作区根目录执行此操作');
  const dir = dirname(normalized);
  return { parent: await getDirectoryAt(root, dir), name: basename(normalized), dir };
}

export async function getFileAt(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemFileHandle> {
  const { parent, name } = await getParentAndName(root, path);
  return parent.getFileHandle(name);
}

export interface TreeEntry {
  name: string;
  path: string;
  kind: 'file' | 'directory';
  handle: FileSystemHandle;
}

function joinRelative(parentPath: string, name: string): string {
  return parentPath ? `${parentPath}/${name}` : name;
}

export async function listDirectory(
  dir: FileSystemDirectoryHandle,
  parentPath: string,
  options: { showHidden?: boolean } = {},
): Promise<TreeEntry[]> {
  const entries: TreeEntry[] = [];
  for await (const handle of (dir as IterableDirectoryHandle).values()) {
    if (options.showHidden === false && handle.name.startsWith('.')) continue;
    entries.push({
      name: handle.name,
      path: joinRelative(parentPath, handle.name),
      kind: handle.kind,
      handle,
    });
  }
  entries.sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === 'directory' ? -1 : 1;
    return a.name.localeCompare(b.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
  });
  return entries;
}

export async function directoryHasEntry(
  dir: FileSystemDirectoryHandle,
  name: string,
): Promise<boolean> {
  try {
    for await (const entry of (dir as IterableDirectoryHandle).keys()) {
      if (entry === name) return true;
    }
  } catch {
    // Fall through to a more direct probe below.
  }
  try {
    await dir.getFileHandle(name);
    return true;
  } catch {
    try {
      await dir.getDirectoryHandle(name);
      return true;
    } catch {
      return false;
    }
  }
}

export async function entryExists(root: FileSystemDirectoryHandle, path: string): Promise<boolean> {
  try {
    const { parent, name } = await getParentAndName(root, path);
    return await directoryHasEntry(parent, name);
  } catch {
    return false;
  }
}

export async function getEntryAt(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemHandle | null> {
  const { parent, name } = await getParentAndName(root, path);
  try {
    return await parent.getFileHandle(name);
  } catch {
    try {
      return await parent.getDirectoryHandle(name);
    } catch {
      return null;
    }
  }
}

type WritePayload = Blob | string | ArrayBuffer;

function toWritePayload(data: string | Blob | ArrayBuffer | Uint8Array): WritePayload {
  if (typeof data === 'string' || data instanceof Blob || data instanceof ArrayBuffer) return data;
  // Copying the view guarantees an ArrayBuffer-backed payload that is accepted
  // by FileSystemWritableFileStream in every Chromium version.
  const copy = new ArrayBuffer(data.byteLength);
  new Uint8Array(copy).set(new Uint8Array(data.buffer, data.byteOffset, data.byteLength));
  return copy;
}

async function writeBlob(handle: FileSystemFileHandle, data: WritePayload): Promise<void> {
  const writable = await handle.createWritable();
  try {
    await writable.write(data);
    await writable.close();
  } catch (error) {
    try {
      await writable.abort();
    } catch {
      // ignore abort errors; the original error is more useful
    }
    throw error;
  }
}

export async function writeFile(
  handle: FileSystemFileHandle,
  data: string | Blob | ArrayBuffer | Uint8Array,
): Promise<void> {
  await writeBlob(handle, toWritePayload(data));
}

export async function writeFileAt(
  root: FileSystemDirectoryHandle,
  path: string,
  data: string | Blob | ArrayBuffer | Uint8Array,
): Promise<void> {
  const handle = await getFileAt(root, path);
  await writeFile(handle, data);
}

export async function createEntry(
  parent: FileSystemDirectoryHandle,
  name: string,
  kind: 'file' | 'directory',
  initialContent = '',
): Promise<FileSystemHandle> {
  const invalid = validateEntryName(name);
  if (invalid) throw new InvalidNameError(invalid);
  if (await directoryHasEntry(parent, name)) throw new EntryExistsError(name);
  if (kind === 'directory') {
    return parent.getDirectoryHandle(name, { create: true });
  }
  const file = await parent.getFileHandle(name, { create: true });
  if (initialContent) await writeFile(file, initialContent);
  else {
    const writable = await file.createWritable();
    await writable.close();
  }
  return file;
}

export async function deleteEntry(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const { parent, name } = await getParentAndName(root, path);
  const handle = await getEntryAt(root, path);
  if (!handle) throw new Error(`找不到“${name}”`);
  await parent.removeEntry(name, { recursive: handle.kind === 'directory' });
}

async function copyFileStream(source: FileSystemFileHandle, destination: FileSystemFileHandle): Promise<void> {
  const file = await source.getFile();
  const writable = await destination.createWritable();
  try {
    if (file.stream && typeof file.stream === 'function') {
      await file.stream().pipeTo(writable);
    } else {
      await writable.write(await file.arrayBuffer());
      await writable.close();
    }
  } catch (error) {
    try {
      await writable.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}

/** Recursively copy an entry into `destDir` under `destName`. Throws on conflict. */
export async function copyEntry(
  source: FileSystemHandle,
  destDir: FileSystemDirectoryHandle,
  destName = source.name,
): Promise<FileSystemHandle> {
  const invalid = validateEntryName(destName);
  if (invalid) throw new InvalidNameError(invalid);
  if (await directoryHasEntry(destDir, destName)) throw new EntryExistsError(destName);
  if (source.kind === 'file') {
    const destination = await destDir.getFileHandle(destName, { create: true });
    await copyFileStream(source as FileSystemFileHandle, destination);
    return destination;
  }
  const destination = await destDir.getDirectoryHandle(destName, { create: true });
  const sourceDir = source as FileSystemDirectoryHandle;
  for await (const child of (sourceDir as IterableDirectoryHandle).values()) {
    await copyEntry(child, destination);
  }
  return destination;
}

export async function duplicateEntry(
  root: FileSystemDirectoryHandle,
  path: string,
): Promise<{ path: string; handle: FileSystemHandle }> {
  const normalized = normalizePath(path);
  const { parent, name, dir } = await getParentAndName(root, normalized);
  const handle = await getEntryAt(root, normalized);
  if (!handle) throw new Error(`找不到“${name}”`);
  const existing = new Set((await listDirectory(parent, dir, { showHidden: true })).map((e) => e.name));
  const newName = uniqueCopyName(name, handle.kind === 'directory', existing);
  const created = await copyEntry(handle, parent, newName);
  return { path: joinRelative(dir, newName), handle: created };
}

/**
 * Rename an entry in place. Uses the native FileSystemHandle.move() when available
 * (Edge/Chromium recent versions) and falls back to copy + delete.
 */
export async function renameEntry(
  root: FileSystemDirectoryHandle,
  path: string,
  newName: string,
): Promise<FileSystemHandle> {
  const invalid = validateEntryName(newName);
  if (invalid) throw new InvalidNameError(invalid);
  const normalized = normalizePath(path);
  const { parent, name } = await getParentAndName(root, normalized);
  if (name === newName) {
    const existing = await getEntryAt(root, normalized);
    if (!existing) throw new Error(`找不到“${name}”`);
    return existing;
  }
  if (await directoryHasEntry(parent, newName)) throw new EntryExistsError(newName);
  const source = await getEntryAt(root, normalized);
  if (!source) throw new Error(`找不到“${name}”`);
  const movable = source as MovableHandle;
  if (typeof movable.move === 'function') {
    try {
      await movable.move(newName);
      return (await getEntryAt(root, joinRelative(dirname(normalized), newName))) ?? source;
    } catch (error) {
      // Some directory moves are not implemented by the browser; try the safe fallback
      // unless the failure clearly says the user denied permission.
      const name = (error as DOMException | undefined)?.name;
      if (name === 'NotAllowedError' || name === 'SecurityError') throw error;
    }
  }
  const copied = await copyEntry(source, parent, newName);
  try {
    await parent.removeEntry(name, { recursive: source.kind === 'directory' });
  } catch (error) {
    try {
      await parent.removeEntry(newName, { recursive: copied.kind === 'directory' });
    } catch {
      // If cleanup fails, report the original error. Both copies may exist.
    }
    throw error;
  }
  return copied;
}

/** Move an entry into another folder (or same folder with a new name). */
export async function moveEntry(
  root: FileSystemDirectoryHandle,
  sourcePath: string,
  destinationDirPath: string,
  newName?: string,
): Promise<{ path: string; handle: FileSystemHandle }> {
  const normalized = normalizePath(sourcePath);
  const destDirPath = normalizePath(destinationDirPath);
  const { parent: sourceParent, name } = await getParentAndName(root, normalized);
  const destDir = await getDirectoryAt(root, destDirPath);
  const finalName = newName ?? name;
  const invalid = validateEntryName(finalName);
  if (invalid) throw new InvalidNameError(invalid);
  if (dirname(normalized) === destDirPath && name === finalName) {
    const handle = await getEntryAt(root, normalized);
    if (!handle) throw new Error(`找不到“${name}”`);
    return { path: normalized, handle };
  }
  if (await directoryHasEntry(destDir, finalName)) throw new EntryExistsError(finalName);
  if (destDirPath === normalized || destDirPath.startsWith(`${normalized}/`)) {
    throw new Error('不能把文件夹移动到它自身或子文件夹中');
  }
  const source = await getEntryAt(root, normalized);
  if (!source) throw new Error(`找不到“${name}”`);
  const movable = source as MovableHandle;
  if (typeof movable.move === 'function') {
    try {
      await movable.move(destDir, finalName);
      const newPath = joinRelative(destDirPath, finalName);
      return { path: newPath, handle: (await getEntryAt(root, newPath)) ?? source };
    } catch (error) {
      const errName = (error as DOMException | undefined)?.name;
      if (errName === 'NotAllowedError' || errName === 'SecurityError') throw error;
    }
  }
  const copied = await copyEntry(source, destDir, finalName);
  try {
    await sourceParent.removeEntry(name, { recursive: source.kind === 'directory' });
  } catch (error) {
    try {
      await destDir.removeEntry(finalName, { recursive: copied.kind === 'directory' });
    } catch {
      // ignore cleanup failure
    }
    throw error;
  }
  return { path: joinRelative(destDirPath, finalName), handle: copied };
}

export async function readTextFile(handle: FileSystemFileHandle): Promise<string> {
  return (await handle.getFile()).text();
}

export async function isProbablyText(handle: FileSystemFileHandle): Promise<boolean> {
  const file = await handle.getFile();
  const sample = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
  if (sample.length === 0) return true;
  let zeroCount = 0;
  for (let i = 0; i < sample.length; i += 1) {
    if (sample[i] === 0) zeroCount += 1;
  }
  if (zeroCount > 0) return false;
  try {
    new TextDecoder('utf-8', { fatal: true }).decode(sample);
    return true;
  } catch {
    return false;
  }
}

export function downloadFile(file: File, name = file.name): void {
  const url = URL.createObjectURL(file);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.rel = 'noopener';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
}

export function describeFsError(error: unknown): string {
  if (!(error instanceof Error)) return '未知错误';
  const name = (error as DOMException).name;
  switch (name) {
    case 'NotAllowedError':
      return '浏览器拒绝了访问，请重新授权文件夹或检查写入权限';
    case 'NotFoundError':
      return '找不到文件或文件夹，它可能已被外部程序移动或删除';
    case 'InvalidModificationError':
      return '操作被拒绝：文件夹可能非空或正在被占用';
    case 'QuotaExceededError':
      return '浏览器存储空间不足，无法完成写入';
    case 'NoModificationAllowedError':
      return '文件只读、被占用或没有写入权限';
    case 'SecurityError':
      return '安全策略拒绝访问该路径';
    case 'TypeMismatchError':
      return '文件类型与操作不匹配，目标可能已变成文件夹';
    default:
      return error.message || '操作失败';
  }
}
