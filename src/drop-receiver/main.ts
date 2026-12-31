import { formatBytes } from '../app/lib/path';
import {
  createDropImportDirectory,
  MAX_DROP_IMPORT_BYTES,
  MAX_DROP_IMPORT_DIRECTORIES,
  MAX_DROP_IMPORT_FILES,
  normalizeDropImportPath,
  removeDropImportDirectory,
  sanitizeDropImportName,
  storePendingDropImport,
  type PendingDropImport,
} from '../shared/dropImport';

const titleEl = document.getElementById('receiver-title') as HTMLElement;
const detailEl = document.getElementById('receiver-detail') as HTMLElement;
const cardEl = document.getElementById('card') as HTMLElement;
const closeEl = document.getElementById('receiver-close') as HTMLButtonElement;

closeEl.addEventListener('click', () => window.close());

function setProgress(title: string, detail: string): void {
  titleEl.textContent = title;
  detailEl.textContent = detail;
}

function showError(title: string, detail: string): void {
  cardEl.classList.add('failed');
  titleEl.textContent = title;
  detailEl.textContent = detail;
  closeEl.hidden = false;
}

function messageOf(reason: unknown): string {
  return reason instanceof Error ? reason.message : String(reason);
}

function readToken(): string | null {
  const token = new URLSearchParams(location.hash.slice(1)).get('token');
  return token && /^[0-9a-f-]{36}$/i.test(token) ? token : null;
}

interface IncomingFile {
  path: string;
  file: Blob;
}

function validateFiles(rawFiles: unknown, rawDirectories: unknown): {
  files: IncomingFile[];
  directories: string[];
  totalBytes: number;
} {
  if (!Array.isArray(rawFiles)) throw new Error('拖放数据缺少文件列表');
  if (rawFiles.length > MAX_DROP_IMPORT_FILES) {
    throw new Error(`文件过多（${rawFiles.length} 个）；一次最多导入 ${MAX_DROP_IMPORT_FILES} 个文件`);
  }
  const files: IncomingFile[] = [];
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
      throw new Error(`拖放内容过大；一次最多导入 ${formatBytes(MAX_DROP_IMPORT_BYTES)}`);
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

async function directoryAt(root: FileSystemDirectoryHandle, path: string, create: boolean): Promise<FileSystemDirectoryHandle> {
  let current = root;
  for (const part of path.split('/').filter(Boolean)) {
    current = await current.getDirectoryHandle(part, { create });
  }
  return current;
}

async function writeDropImport(
  incoming: { files: IncomingFile[]; directories: string[]; totalBytes: number },
  displayName: string,
  autoOpenFile: string | null,
): Promise<void> {
  const id = crypto.randomUUID();
  const dir = await createDropImportDirectory(id);
  try {
    const dirs = [...incoming.directories].sort((a, b) => a.split('/').length - b.split('/').length);
    for (const path of dirs) await directoryAt(dir, path, true);
    let done = 0;
    for (const { path, file } of incoming.files) {
      done += 1;
      setProgress(`正在复制文件（${done}/${incoming.files.length}）…`, `正在写入副本“${path}”，请不要关闭此标签页。`);
      const parts = path.split('/');
      const name = parts.pop() as string;
      const parent = await directoryAt(dir, parts.join('/'), true);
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
    const meta: PendingDropImport = {
      id,
      name: displayName,
      importedAt: Date.now(),
      fileCount: incoming.files.length,
      autoOpenFile: autoOpenFile && incoming.files.some((item) => item.path === autoOpenFile) ? autoOpenFile : null,
      totalBytes: incoming.totalBytes,
    };
    await storePendingDropImport(meta);
    setProgress('导入完成，正在打开 Folio Desk…', `已创建 ${incoming.files.length} 个文件的 OPFS 副本，原文件未被修改。`);
    location.replace(`${chrome.runtime.getURL('app.html')}?dropImport=${encodeURIComponent(id)}`);
  } catch (reason) {
    await removeDropImportDirectory(id);
    throw reason;
  }
}

function main(): void {
  const token = readToken();
  const opener = window.opener as Window | null;
  if (!token) {
    showError('无法识别这次拖放', '请关闭此标签页，然后从来源网页重新拖入文件。');
    return;
  }
  if (!opener) {
    showError('没有找到来源页面', '请关闭此标签页，然后从网页中重新拖入文件；不要直接打开此页面。');
    return;
  }
  let finished = false;
  let timeout = 0;
  const fail = (title: string, detail: string): void => {
    if (finished) return;
    finished = true;
    window.clearTimeout(timeout);
    showError(title, detail);
  };
  timeout = window.setTimeout(() => fail('等待拖放数据超时', '请关闭此标签页后重试；如果文件很多，请尝试减少一次拖入的数量。'), 120_000);

  window.addEventListener('message', (event: MessageEvent) => {
    if (event.source !== opener || !/^https?:\/\//i.test(event.origin)) return;
    const data = event.data as {
      type?: unknown;
      token?: unknown;
      files?: unknown;
      directories?: unknown;
      name?: unknown;
      autoOpenFile?: unknown;
      message?: unknown;
    } | null;
    if (!data || data.token !== token) return;
    if (data.type === 'folio-drop-error') {
      fail('读取拖放内容失败', typeof data.message === 'string' ? data.message.slice(0, 600) : '来源页面无法读取文件。');
      return;
    }
    if (data.type !== 'folio-drop-files' || finished) return;
    finished = true;
    window.clearTimeout(timeout);
    void (async () => {
      try {
        const incoming = validateFiles(data.files, data.directories);
        const displayName = sanitizeDropImportName(data.name);
        setProgress('正在导入拖放副本…', `共 ${incoming.files.length} 个文件，${formatBytes(incoming.totalBytes)}。不会修改原文件。`);
        const autoOpen = typeof data.autoOpenFile === 'string' ? normalizeDropImportPath(data.autoOpenFile) : null;
        await writeDropImport(incoming, displayName, autoOpen);
      } catch (reason) {
        showError('导入失败', `${messageOf(reason)}。原文件未被修改；请关闭此标签页后重试。`);
      }
    })();
  });

  setProgress('正在读取拖放的文件…', '请在来源页面保持拖放内容不变，直到导入完成。');
  opener.postMessage({ type: 'folio-drop-ready', token }, '*');
}

main();
