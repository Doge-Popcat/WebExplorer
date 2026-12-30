const DEMO_DIRECTORY = 'folio-demo';
const DEMO_MARKER = '.folio-demo-version';
const DEMO_VERSION = '2';

export const DEMO_DISPLAY_NAME = '示例工作区';

export const DEMO_FILES = [
  'README.md',
  'docs/guide.md',
  'docs/markdown-lab.md',
  'docs/示例报告.pdf',
  'notebooks/演示.ipynb',
  'src/hello.js',
  'src/styles.css',
  'src/index.html',
  'data/sample.json',
  'data/notes.txt',
  'assets/folio-mark.svg',
  'assets/风景插画.png',
  'assets/花朵示例.mp4',
  'office/项目说明.docx',
  'office/预算表.xlsx',
  'office/产品介绍.pptx',
] as const;

export const DEMO_PREFERRED_FILES = [
  'README.md',
  'src/hello.js',
  'assets/风景插画.png',
  'office/预算表.xlsx',
  'docs/示例报告.pdf',
  'notebooks/演示.ipynb',
];

async function readMarker(dir: FileSystemDirectoryHandle): Promise<string | null> {
  try {
    const handle = await dir.getFileHandle(DEMO_MARKER);
    return await (await handle.getFile()).text();
  } catch {
    return null;
  }
}

async function ensureParent(root: FileSystemDirectoryHandle, path: string): Promise<FileSystemDirectoryHandle> {
  let current = root;
  const parts = path.split('/');
  parts.pop();
  for (const part of parts) current = await current.getDirectoryHandle(part, { create: true });
  return current;
}

async function seedFile(root: FileSystemDirectoryHandle, path: string): Promise<void> {
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  const url = chrome.runtime.getURL(`demo/files/${encoded}`);
  const response = await fetch(url);
  if (!response.ok) throw new Error(`无法读取示例资源 ${path}（${response.status}）`);
  const parent = await ensureParent(root, path);
  const name = path.split('/').pop()!;
  const file = await parent.getFileHandle(name, { create: true });
  const writable = await file.createWritable();
  try {
    await writable.write(await response.blob());
    await writable.close();
  } catch (error) {
    try {
      await writable.abort();
    } catch {
      // ignore
    }
    throw error;
  }
}

/** Open or create the built-in OPFS demo workspace. User edits are preserved. */
export async function openDemoWorkspace(forceReseed = false): Promise<FileSystemDirectoryHandle> {
  if (!navigator.storage?.getDirectory) throw new Error('当前浏览器不支持 OPFS 示例工作区');
  const opfs = await navigator.storage.getDirectory();
  const dir = await opfs.getDirectoryHandle(DEMO_DIRECTORY, { create: true });
  const marker = await readMarker(dir);
  if (!forceReseed && marker === DEMO_VERSION) return dir;
  if (!forceReseed && marker === '1') {
    // v0.2.0 adds PDF and notebook demos. Preserve any edits the user made to
    // the existing v1 demo files and only add the new examples.
    for (const path of ['docs/示例报告.pdf', 'notebooks/演示.ipynb']) {
      const parent = await ensureParent(dir, path);
      const name = path.split('/').pop()!;
      let exists = true;
      try {
        await parent.getFileHandle(name);
      } catch {
        exists = false;
      }
      if (!exists) await seedFile(dir, path);
    }
  } else {
    for (const path of DEMO_FILES) await seedFile(dir, path);
  }
  const markerHandle = await dir.getFileHandle(DEMO_MARKER, { create: true });
  const writable = await markerHandle.createWritable();
  await writable.write(DEMO_VERSION);
  await writable.close();
  return dir;
}

export async function resetDemoWorkspace(): Promise<FileSystemDirectoryHandle> {
  const opfs = await navigator.storage.getDirectory();
  try {
    await opfs.removeEntry(DEMO_DIRECTORY, { recursive: true });
  } catch {
    // Missing directory is fine.
  }
  return openDemoWorkspace(true);
}
