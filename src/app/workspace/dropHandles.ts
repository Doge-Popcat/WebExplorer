import {
  MAX_DROP_IMPORT_BYTES,
  MAX_DROP_IMPORT_DIRECTORIES,
  MAX_DROP_IMPORT_FILES,
  type DropImportFile,
} from '../../shared/dropImport';
import { uniqueCopyName, validateEntryName } from '../lib/path';
import { copyEntry, listDirectory } from './fs';

const MAX_DEPTH = 32;

export interface CollectedDropHandles {
  name: string;
  autoOpenFile: string | null;
  files: DropImportFile[];
  directories: string[];
}

function topHandles(handles: FileSystemHandle[]): FileSystemHandle[] {
  return handles.filter((handle) => handle && (handle.kind === 'file' || handle.kind === 'directory'));
}

/** Read a dropped set of FileSystem handles into the payload used by OPFS/new-tab imports. */
export async function collectDropFromHandles(handles: FileSystemHandle[]): Promise<CollectedDropHandles> {
  const top = topHandles(handles);
  if (top.length === 0) throw new Error('拖放没有提供文件或文件夹句柄；请使用较新的 Edge 并从系统资源管理器拖入。');
  const singleDirectory = top.length === 1 && top[0].kind === 'directory';
  const singleFile = top.length === 1 && top[0].kind === 'file';
  const name = top.length === 1 ? top[0].name : `${top.length} 项`;
  const files: DropImportFile[] = [];
  const directories: string[] = [];
  let totalBytes = 0;

  function addFile(path: string, file: File): void {
    if (files.length >= MAX_DROP_IMPORT_FILES) {
      throw new Error(`文件过多；一次最多导入 ${MAX_DROP_IMPORT_FILES} 个文件`);
    }
    if (totalBytes + file.size > MAX_DROP_IMPORT_BYTES) {
      throw new Error('拖放内容过大；一次最多导入 300 MB');
    }
    totalBytes += file.size;
    files.push({ path, file });
  }

  function addDirectory(path: string): void {
    if (directories.length >= MAX_DROP_IMPORT_DIRECTORIES) throw new Error('文件夹数量过多，请缩小拖放范围后重试');
    directories.push(path);
  }

  async function walkDirectory(directory: FileSystemDirectoryHandle, prefix: string, depth: number): Promise<void> {
    if (depth > MAX_DEPTH) throw new Error('文件夹嵌套过深（最多 32 层）');
    const children = await listDirectory(directory, '', { showHidden: true });
    for (const child of children) {
      if (child.kind === 'directory') {
        const path = `${prefix}${child.name}`;
        addDirectory(path);
        await walkDirectory(child.handle as FileSystemDirectoryHandle, `${path}/`, depth + 1);
      } else {
        const file = await (child.handle as FileSystemFileHandle).getFile();
        addFile(`${prefix}${child.name}`, file);
      }
    }
  }

  for (const handle of top) {
    if (handle.kind === 'directory') {
      if (singleDirectory) {
        await walkDirectory(handle as FileSystemDirectoryHandle, '', 0);
      } else {
        addDirectory(handle.name);
        await walkDirectory(handle as FileSystemDirectoryHandle, `${handle.name}/`, 0);
      }
    } else {
      addFile(handle.name, await (handle as FileSystemFileHandle).getFile());
    }
  }
  return { name, autoOpenFile: singleFile ? top[0].name : null, files, directories };
}

export interface CopyDropSummary {
  copied: number;
  renamed: number;
  names: string[];
}

/**
 * Copy dropped handles into an existing workspace directory. Existing names
 * are never overwritten: collisions become "name - 副本.ext" using the same
 * helper as Explorer's duplicate action.
 */
export async function copyDropHandlesIntoDirectory(
  handles: FileSystemHandle[],
  destDir: FileSystemDirectoryHandle,
): Promise<CopyDropSummary> {
  const sources = topHandles(handles);
  if (sources.length === 0) throw new Error('拖放没有提供文件或文件夹句柄；请使用较新的 Edge 并从系统资源管理器拖入。');
  const existing = new Set(
    (await listDirectory(destDir, '', { showHidden: true })).map((entry) => entry.name),
  );
  let copied = 0;
  let renamed = 0;
  const names: string[] = [];
  for (const source of sources) {
    if (source.kind === 'directory') {
      let within: string[] | null = null;
      try {
        within = await (source as FileSystemDirectoryHandle).resolve(destDir);
      } catch {
        within = null;
      }
      if (within !== null) throw new Error(`不能把文件夹“${source.name}”复制到它自身或其子文件夹中`);
    }
    let finalName = source.name;
    const lowerExisting = new Set(Array.from(existing, (name) => name.toLowerCase()));
    if (lowerExisting.has(finalName.toLowerCase())) {
      finalName = uniqueCopyName(finalName, source.kind === 'directory', existing);
      renamed += 1;
    }
    const invalid = validateEntryName(finalName);
    if (invalid) throw new Error(`无法复制“${source.name}”：${invalid}`);
    try {
      await copyEntry(source, destDir, finalName);
    } catch (reason) {
      await destDir.removeEntry(finalName, { recursive: source.kind === 'directory' }).catch(() => undefined);
      throw reason;
    }
    existing.add(finalName);
    names.push(finalName);
    copied += 1;
  }
  return { copied, renamed, names };
}
