/**
 * Index-only workspace for files/folders dropped directly into the extension.
 * No bytes are copied: handles stay in IndexedDB and a tiny virtual root
 * directory lets Explorer/App use the same file-handle code paths as before.
 */
const DB_NAME = 'folio-desk-index-workspaces';
const STORE = 'indexes';
const DB_VERSION = 1;

export interface IndexWorkspaceRecord {
  id: string;
  name: string;
  handles: FileSystemHandle[];
  autoOpenFile: string | null;
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开文件索引数据库'));
  });
}

export async function saveIndexWorkspace(
  handles: FileSystemHandle[],
  name: string,
  autoOpenFile: string | null,
): Promise<IndexWorkspaceRecord> {
  const record: IndexWorkspaceRecord = {
    id: crypto.randomUUID(),
    name,
    handles: handles.filter((handle) => handle.kind === 'file' || handle.kind === 'directory'),
    autoOpenFile,
    createdAt: Date.now(),
  };
  const db = await openDb();
  try {
    await new Promise<void>((resolve, reject) => {
      const transaction = db.transaction(STORE, 'readwrite');
      transaction.objectStore(STORE).put(record);
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error ?? new Error('无法保存文件索引'));
      transaction.onabort = () => reject(transaction.error ?? new Error('文件索引事务被中止'));
    });
  } finally {
    db.close();
  }
  return record;
}

export async function getIndexWorkspace(id: string): Promise<IndexWorkspaceRecord | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const db = await openDb();
  try {
    return await new Promise<IndexWorkspaceRecord | null>((resolve, reject) => {
      const request = db.transaction(STORE, 'readonly').objectStore(STORE).get(id);
      request.onsuccess = () => resolve((request.result as IndexWorkspaceRecord | undefined) ?? null);
      request.onerror = () => reject(request.error ?? new Error('无法读取文件索引'));
    });
  } finally {
    db.close();
  }
}

function missing(name: string): Error {
  return new DOMException(`文件索引中没有“${name}”`, 'NotFoundError');
}

function cannotCreate(name: string): Error {
  return new Error(`文件索引工作区的顶层不能新建“${name}”；可打开原文件夹作为工作区，或直接编辑已索引的文件。`);
}

class IndexDirectoryHandle {
  readonly kind = 'directory' as const;
  readonly name: string;
  private readonly items: Map<string, FileSystemHandle>;

  constructor(name: string, handles: FileSystemHandle[]) {
    this.name = name;
    this.items = new Map(handles.map((handle) => [handle.name, handle]));
  }

  async *values(): AsyncIterableIterator<FileSystemHandle> {
    for (const handle of this.items.values()) yield handle;
  }

  async isSameEntry(other: FileSystemHandle): Promise<boolean> {
    return (other as unknown) === this;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FileSystemFileHandle> {
    const handle = this.items.get(name);
    if (handle?.kind === 'file') return handle as FileSystemFileHandle;
    if (options?.create) throw cannotCreate(name);
    throw missing(name);
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FileSystemDirectoryHandle> {
    const handle = this.items.get(name);
    if (handle?.kind === 'directory') return handle as FileSystemDirectoryHandle;
    if (options?.create) throw cannotCreate(name);
    throw missing(name);
  }

  async removeEntry(name: string): Promise<void> {
    if (!this.items.has(name)) throw missing(name);
    this.items.delete(name);
  }

  async resolve(): Promise<string[] | null> {
    return null;
  }
}

/** A FileSystemDirectoryHandle-shaped in-memory root over original handles. */
export function createIndexDirectoryHandle(record: IndexWorkspaceRecord): FileSystemDirectoryHandle {
  return new IndexDirectoryHandle(record.name, record.handles) as unknown as FileSystemDirectoryHandle;
}
