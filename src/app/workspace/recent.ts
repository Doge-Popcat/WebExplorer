const DB_NAME = 'folio-desk';
const DB_VERSION = 1;
const STORE = 'workspaces';

export interface WorkspaceRecord {
  id: string;
  name: string;
  handle: FileSystemDirectoryHandle;
  addedAt: number;
  lastOpenedAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('无法打开最近工作区数据库'));
  });
}

function withStore<T>(
  mode: IDBTransactionMode,
  operation: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const transaction = db.transaction(STORE, mode);
        const request = operation(transaction.objectStore(STORE));
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error ?? new Error('IndexedDB 操作失败'));
        transaction.oncomplete = () => db.close();
        transaction.onabort = () => {
          db.close();
          reject(transaction.error ?? new Error('IndexedDB 事务中止'));
        };
      }),
  );
}

export async function listWorkspaceRecords(): Promise<WorkspaceRecord[]> {
  const records = await withStore<WorkspaceRecord[]>('readonly', (store) => store.getAll());
  return records
    .filter((record) => record && record.handle && record.handle.kind === 'directory')
    .sort((a, b) => b.lastOpenedAt - a.lastOpenedAt);
}

export async function saveWorkspaceRecord(
  handle: FileSystemDirectoryHandle,
): Promise<WorkspaceRecord> {
  const records = await listWorkspaceRecords();
  let existing: WorkspaceRecord | undefined;
  for (const record of records) {
    try {
      if (await record.handle.isSameEntry(handle)) {
        existing = record;
        break;
      }
    } catch {
      // A stale handle should not prevent adding the new grant.
    }
  }
  const now = Date.now();
  const record: WorkspaceRecord = existing
    ? { ...existing, name: handle.name, handle, lastOpenedAt: now }
    : {
        id: `ws-${crypto.randomUUID()}`,
        name: handle.name,
        handle,
        addedAt: now,
        lastOpenedAt: now,
      };
  await withStore<IDBValidKey>('readwrite', (store) => store.put(record));
  return record;
}

export async function touchWorkspaceRecord(id: string): Promise<void> {
  const record = await withStore<WorkspaceRecord | undefined>('readonly', (store) => store.get(id));
  if (!record) return;
  await withStore<IDBValidKey>('readwrite', (store) =>
    store.put({ ...record, lastOpenedAt: Date.now() }),
  );
}

export async function removeWorkspaceRecord(id: string): Promise<void> {
  await withStore<IDBValidKey>('readwrite', (store) => store.delete(id) as unknown as IDBRequest<IDBValidKey>);
}

export async function clearWorkspaceRecords(): Promise<void> {
  await withStore<IDBValidKey>('readwrite', (store) => store.clear() as unknown as IDBRequest<IDBValidKey>);
}

export type LastWorkspace = { kind: 'demo' } | { kind: 'local'; id: string };

const LAST_KEY = 'folio:lastWorkspace';

export async function setLastWorkspace(value: LastWorkspace | null): Promise<void> {
  if (value === null) await chrome.storage.local.remove(LAST_KEY);
  else await chrome.storage.local.set({ [LAST_KEY]: value });
}

export async function getLastWorkspace(): Promise<LastWorkspace | null> {
  try {
    const stored = await chrome.storage.local.get(LAST_KEY);
    const value = stored[LAST_KEY] as Partial<LastWorkspace> | undefined;
    if (!value || (value.kind !== 'demo' && value.kind !== 'local')) return null;
    if (value.kind === 'local' && typeof (value as { id?: unknown }).id !== 'string') return null;
    return value as LastWorkspace;
  } catch {
    return null;
  }
}
