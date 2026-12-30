/** Pure, filesystem-independent path helpers. Workspace paths always use `/`. */

export function normalizePath(input: string): string {
  const parts: string[] = [];
  for (const raw of input.replace(/\\/g, '/').split('/')) {
    if (!raw || raw === '.') continue;
    if (raw === '..') {
      if (parts.length === 0) throw new Error('路径超出工作区范围');
      parts.pop();
      continue;
    }
    parts.push(raw);
  }
  return parts.join('/');
}

export function dirname(path: string): string {
  const normalized = normalizePath(path);
  const index = normalized.lastIndexOf('/');
  return index < 0 ? '' : normalized.slice(0, index);
}

export function basename(path: string): string {
  const normalized = normalizePath(path);
  const index = normalized.lastIndexOf('/');
  return index < 0 ? normalized : normalized.slice(index + 1);
}

export function joinPath(...segments: string[]): string {
  return normalizePath(segments.filter((s) => s.length > 0).join('/'));
}

export function extname(name: string): string {
  const base = basename(name);
  const dot = base.lastIndexOf('.');
  return dot > 0 ? base.slice(dot + 1).toLowerCase() : '';
}

export function stripExtension(name: string): string {
  const dot = name.lastIndexOf('.');
  return dot > 0 ? name.slice(0, dot) : name;
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '—';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 ** 2) return `${(bytes / 1024).toFixed(bytes < 10240 ? 1 : 0)} KB`;
  if (bytes < 1024 ** 3) return `${(bytes / 1024 ** 2).toFixed(1)} MB`;
  return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
}

export interface ParsedHref {
  external: boolean;
  /** Normalized workspace path for internal links; empty means "this file". */
  path: string;
  query: string;
  hash: string;
}

const SCHEME = /^[a-zA-Z][a-zA-Z0-9+.-]*:/;

export function parseHref(fromFile: string, href: string): ParsedHref {
  const trimmed = href.trim();
  if (SCHEME.test(trimmed) || trimmed.startsWith('//')) {
    return { external: true, path: '', query: '', hash: '' };
  }
  const hashIndex = trimmed.indexOf('#');
  const beforeHash = hashIndex >= 0 ? trimmed.slice(0, hashIndex) : trimmed;
  const hash = hashIndex >= 0 ? trimmed.slice(hashIndex) : '';
  const queryIndex = beforeHash.indexOf('?');
  const rawPath = queryIndex >= 0 ? beforeHash.slice(0, queryIndex) : beforeHash;
  const query = queryIndex >= 0 ? beforeHash.slice(queryIndex + 1) : '';
  let decoded = rawPath;
  try {
    decoded = decodeURIComponent(rawPath);
  } catch {
    // Keep literal text when a link has a malformed percent escape.
  }
  if (!decoded) {
    return { external: false, path: normalizePath(fromFile), query, hash };
  }
  const combined = decoded.startsWith('/')
    ? decoded.slice(1)
    : `${dirname(fromFile)}/${decoded}`;
  return { external: false, path: normalizePath(combined), query, hash };
}

/** Returns a user-facing error, or null when the name is acceptable on Windows. */
export function validateEntryName(name: string): string | null {
  if (!name || !name.trim()) return '名称不能为空';
  if (name === '.' || name === '..') return '名称不能是 . 或 ..';
  if (name.length > 200) return '名称过长（最多 200 个字符）';
  if (/[<>:"/\\|?*\u0000-\u001f]/.test(name)) return '名称不能包含 < > : " / \\ | ? * 或控制字符';
  if (/[. ]$/.test(name)) return '名称不能以空格或句点结尾';
  if (/^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\..*)?$/i.test(name)) return '该名称是 Windows 保留名称';
  return null;
}

export function uniqueCopyName(name: string, isDirectory: boolean, existing: Set<string>): string {
  const lowerExisting = new Set(Array.from(existing, (n) => n.toLowerCase()));
  const dot = isDirectory ? -1 : name.lastIndexOf('.');
  const stem = dot > 0 ? name.slice(0, dot) : name;
  const ext = dot > 0 ? name.slice(dot) : '';
  let candidate = `${stem} - 副本${ext}`;
  let n = 2;
  while (lowerExisting.has(candidate.toLowerCase())) {
    candidate = `${stem} - 副本 (${n})${ext}`;
    n += 1;
  }
  return candidate;
}

export function relativePathFrom(fromDir: string, toPath: string): string {
  const a = normalizePath(fromDir).split('/').filter(Boolean);
  const b = normalizePath(toPath).split('/').filter(Boolean);
  let common = 0;
  while (common < a.length && common < b.length && a[common] === b[common]) common += 1;
  return [...Array(a.length - common).fill('..'), ...b.slice(common)].join('/');
}
