import { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent, type ReactNode } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  ArrowUpDown,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  FilePlus2,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  LayoutGrid,
  List,
  Pencil,
  RefreshCw,
  Scissors,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { classifyFile, describeKind } from '../lib/fileKinds';
import { basename, dirname, formatBytes, normalizePath } from '../lib/path';
import type { WorkspaceState } from '../types';
import { getDirectoryAt, listDirectory, type TreeEntry } from '../workspace/fs';
import FileKindIcon from './FileKindIcon';

type SortKey = 'name' | 'modified' | 'type' | 'size';
type SortDir = 'asc' | 'desc';
type ViewMode = 'details' | 'grid';

interface Row {
  entry: TreeEntry;
  size: number | null;
  modified: number | null;
}

interface Props {
  workspace: WorkspaceState;
  revision: number;
  hasOpenTabs: boolean;
  clipboard: { mode: 'copy' | 'move'; path: string } | null;
  onOpenFile: (path: string, handle?: FileSystemFileHandle) => void;
  onReturnToEditor: () => void;
  onOpenChooser: () => void;
  onNewFile: (directory: string) => void;
  onNewFolder: (directory: string) => void;
  onRename: (entry: TreeEntry) => void;
  onDuplicate: (entry: TreeEntry) => void;
  onDownload: (entry: TreeEntry) => void;
  onCopyPath: (path: string) => void;
  onClipboard: (mode: 'copy' | 'move', entry: TreeEntry) => void;
  onPaste: (directory: string) => void;
  onDelete: (entries: TreeEntry[]) => void;
  onRefresh: () => void;
  onEntryContextMenu: (event: ReactMouseEvent, entry: TreeEntry, openDirectory: () => void) => void;
  onDirectoryChange?: (path: string) => void;
}

function compareRows(a: Row, b: Row, key: SortKey, dir: SortDir): number {
  const aDir = a.entry.kind === 'directory';
  const bDir = b.entry.kind === 'directory';
  if (aDir !== bDir) return aDir ? -1 : 1;
  let result = 0;
  if (key === 'name') result = a.entry.name.localeCompare(b.entry.name, 'zh-CN', { numeric: true, sensitivity: 'base' });
  else if (key === 'modified') result = (a.modified ?? 0) - (b.modified ?? 0);
  else if (key === 'size') result = (a.size ?? -1) - (b.size ?? -1);
  else {
    const aType = aDir ? '文件夹' : describeKind(classifyFile(a.entry.name));
    const bType = bDir ? '文件夹' : describeKind(classifyFile(b.entry.name));
    result = aType.localeCompare(bType, 'zh-CN') || a.entry.name.localeCompare(b.entry.name, 'zh-CN', { numeric: true });
  }
  return dir === 'asc' ? result : -result;
}

function formatModified(timestamp: number | null): string {
  if (!timestamp) return '—';
  try {
    return new Intl.DateTimeFormat('zh-CN', {
      year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
    }).format(new Date(timestamp));
  } catch {
    return '—';
  }
}

/**
 * Full-width, Windows-Explorer-style folder view. It is not a second filesystem
 * implementation: every action goes through the same App callbacks and File
 * System Access primitives as the sidebar explorer.
 */
export default function ExplorerView({
  workspace,
  revision,
  hasOpenTabs,
  clipboard,
  onOpenFile,
  onReturnToEditor,
  onOpenChooser,
  onNewFile,
  onNewFolder,
  onRename,
  onDuplicate,
  onDownload,
  onCopyPath,
  onClipboard,
  onPaste,
  onDelete,
  onRefresh,
  onEntryContextMenu,
  onDirectoryChange,
}: Props) {
  const [currentDir, setCurrentDir] = useState('');
  const [rows, setRows] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('name');
  const [sortDir, setSortDir] = useState<SortDir>('asc');
  const [viewMode, setViewMode] = useState<ViewMode>('details');
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [lastClicked, setLastClicked] = useState<string | null>(null);
  const [history, setHistory] = useState<string[]>(['']);
  const [historyIndex, setHistoryIndex] = useState(0);
  const [refreshToken, setRefreshToken] = useState(0);

  useEffect(() => {
    onDirectoryChange?.(currentDir);
  }, [currentDir, onDirectoryChange]);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    (async () => {
      try {
        const directory = await getDirectoryAt(workspace.handle, currentDir);
        const entries = (await listDirectory(directory, currentDir)).filter(
          (entry) => entry.name !== '.folio-demo-version',
        );
        const enriched = await Promise.all(
          entries.map(async (entry): Promise<Row> => {
            if (entry.kind !== 'file') return { entry, size: null, modified: null };
            try {
              const file = await (entry.handle as FileSystemFileHandle).getFile();
              return { entry, size: file.size, modified: file.lastModified };
            } catch {
              return { entry, size: null, modified: null };
            }
          }),
        );
        if (cancelled) return;
        setRows(enriched);
        setSelection((current) => new Set(Array.from(current).filter((path) => enriched.some((row) => row.entry.path === path))));
        setLoading(false);
      } catch (reason) {
        if (!cancelled) {
          setRows([]);
          setLoading(false);
          setError(reason instanceof Error ? reason.message : '无法读取文件夹');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [workspace.handle, workspace.id, currentDir, revision, refreshToken]);

  const visibleRows = useMemo(() => {
    const query = search.trim().toLowerCase();
    return rows
      .filter((row) => !query || row.entry.name.toLowerCase().includes(query))
      .slice()
      .sort((a, b) => compareRows(a, b, sortKey, sortDir));
  }, [rows, search, sortKey, sortDir]);

  const selectedRows = useMemo(
    () => rows.filter((row) => selection.has(row.entry.path)),
    [rows, selection],
  );

  function navigate(directory: string, push = true): void {
    let next: string;
    try {
      next = normalizePath(directory);
    } catch {
      return;
    }
    setCurrentDir(next);
    setSearch('');
    setSelection(new Set());
    setLastClicked(null);
    if (push) {
      const nextHistory = [...history.slice(0, historyIndex + 1), next];
      setHistory(nextHistory);
      setHistoryIndex(nextHistory.length - 1);
    }
  }

  function goBack(): void {
    if (historyIndex <= 0) return;
    const nextIndex = historyIndex - 1;
    setHistoryIndex(nextIndex);
    setCurrentDir(history[nextIndex]);
    setSearch('');
    setSelection(new Set());
    setLastClicked(null);
  }

  function goForward(): void {
    if (historyIndex >= history.length - 1) return;
    const nextIndex = historyIndex + 1;
    setHistoryIndex(nextIndex);
    setCurrentDir(history[nextIndex]);
    setSearch('');
    setSelection(new Set());
    setLastClicked(null);
  }

  function openRow(row: Row): void {
    if (row.entry.kind === 'directory') navigate(row.entry.path);
    else onOpenFile(row.entry.path, row.entry.handle as FileSystemFileHandle);
  }

  function selectRow(event: ReactMouseEvent, row: Row): void {
    const index = visibleRows.findIndex((item) => item.entry.path === row.entry.path);
    if (event.shiftKey && lastClicked) {
      const anchorIndex = visibleRows.findIndex((item) => item.entry.path === lastClicked);
      if (anchorIndex >= 0 && index >= 0) {
        const from = Math.min(anchorIndex, index);
        const to = Math.max(anchorIndex, index);
        const range = visibleRows.slice(from, to + 1).map((item) => item.entry.path);
        setSelection(new Set(event.ctrlKey || event.metaKey ? [...selection, ...range] : range));
        return;
      }
    }
    if (event.ctrlKey || event.metaKey) {
      const next = new Set(selection);
      if (next.has(row.entry.path)) next.delete(row.entry.path);
      else next.add(row.entry.path);
      setSelection(next);
      setLastClicked(row.entry.path);
      return;
    }
    setSelection(new Set([row.entry.path]));
    setLastClicked(row.entry.path);
  }

  function toggleSort(key: SortKey): void {
    if (key === sortKey) setSortDir((current) => (current === 'asc' ? 'desc' : 'asc'));
    else {
      setSortKey(key);
      setSortDir(key === 'modified' ? 'desc' : 'asc');
    }
  }

  function sortButton(label: string, key: SortKey): ReactNode {
    const active = sortKey === key;
    return (
      <button className={`explorer-sort-button ${active ? 'is-active' : ''}`} onClick={() => toggleSort(key)}>
        {label}
        {active ? (sortDir === 'asc' ? <ArrowUp size={12} /> : <ChevronDown size={12} />) : <ArrowUpDown size={12} />}
      </button>
    );
  }

  // Window-level keyboard affordances, active only while this view is mounted.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
      if (document.querySelector('.modal-backdrop, .context-menu')) return;
      if (event.key === 'Delete' && selectedRows.length > 0) {
        event.preventDefault();
        onDelete(selectedRows.map((row) => row.entry));
      } else if (event.key === 'F2' && selectedRows.length === 1) {
        event.preventDefault();
        onRename(selectedRows[0].entry);
      } else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        setSelection(new Set(visibleRows.map((row) => row.entry.path)));
      } else if (event.key === 'Escape') {
        setSelection(new Set());
      } else if (event.key === 'Enter' && selectedRows.length === 1) {
        event.preventDefault();
        openRow(selectedRows[0]);
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedRows, visibleRows, onDelete, onRename]);

  const segments = currentDir ? currentDir.split('/') : [];
  const currentName = basename(currentDir) || workspace.name;
  const parent = dirname(currentDir);
  const hasSelection = selectedRows.length > 0;
  const oneSelected = selectedRows.length === 1;
  const single = oneSelected ? selectedRows[0] : null;

  return (
    <div className="explorer-page" aria-label="文件资源管理器">
      <header className="explorer-page-header">
        <div className="explorer-page-title">
          <span className="explorer-page-icon"><FolderOpen size={24} /></span>
          <div>
            <span className="explorer-page-eyebrow">
              {workspace.kind === 'import' ? '拖放导入副本 · 原文件未改动' : '文件资源管理器'}
            </span>
            <h1>{currentName}</h1>
          </div>
        </div>
        <div className="explorer-page-actions">
          {hasOpenTabs && (
            <button className="btn btn-ghost btn-sm" onClick={onReturnToEditor}>
              <List size={15} /> 返回编辑标签
            </button>
          )}
          <button className="btn btn-ghost btn-sm" onClick={onOpenChooser}><FolderOpen size={15} /> 切换工作区</button>
        </div>
      </header>

      <div className="explorer-nav-row">
        <div className="explorer-nav-buttons">
          <button className="icon-btn" title="后退" disabled={historyIndex <= 0} onClick={goBack}><ArrowLeft size={17} /></button>
          <button className="icon-btn" title="前进" disabled={historyIndex >= history.length - 1} onClick={goForward}><ArrowRight size={17} /></button>
          <button className="icon-btn" title="上一级" disabled={!currentDir} onClick={() => navigate(parent)}><ArrowUp size={17} /></button>
          <button className="icon-btn" title="刷新" onClick={() => { onRefresh(); setRefreshToken((value) => value + 1); }}><RefreshCw size={16} /></button>
        </div>
        <nav className="explorer-breadcrumb" aria-label="当前路径">
          <button onClick={() => navigate('')}><Home size={14} /> {workspace.name}</button>
          {segments.map((segment, index) => {
            const path = segments.slice(0, index + 1).join('/');
            return (
              <span key={path}>
                <ChevronRight size={13} className="breadcrumb-sep" />
                <button onClick={() => navigate(path)}>{segment}</button>
              </span>
            );
          })}
        </nav>
        <label className="explorer-search">
          <Search size={15} />
          <input
            ref={searchRef}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Escape') {
                setSearch('');
                searchRef.current?.blur();
              }
            }}
            placeholder="搜索当前文件夹"
            aria-label="搜索当前文件夹"
            spellCheck={false}
          />
          {search && <button aria-label="清除搜索" onClick={() => setSearch('')}><X size={13} /></button>}
        </label>
      </div>

      <div className="explorer-commandbar">
        <button className="explorer-command" onClick={() => onNewFile(currentDir)}><FilePlus2 size={15} /> 新建文件</button>
        <button className="explorer-command" onClick={() => onNewFolder(currentDir)}><FolderPlus size={15} /> 新建文件夹</button>
        <span className="explorer-command-sep" />
        <button className="explorer-command" disabled={!single} onClick={() => single && onRename(single.entry)}><Pencil size={15} /> 重命名</button>
        <button className="explorer-command" disabled={!single} onClick={() => single && onDuplicate(single.entry)}><Copy size={15} /> 创建副本</button>
        <button className="explorer-command" disabled={!single} onClick={() => single && onClipboard('copy', single.entry)}><Copy size={15} /> 复制</button>
        <button className="explorer-command" disabled={!single} onClick={() => single && onClipboard('move', single.entry)}><Scissors size={15} /> 剪切</button>
        <button className="explorer-command" disabled={!clipboard} onClick={() => onPaste(currentDir)}><ClipboardPaste size={15} /> {clipboard?.mode === 'move' ? '移动到此处' : '粘贴'}</button>
        <button className="explorer-command" disabled={!single || single.entry.kind !== 'file'} onClick={() => single && onDownload(single.entry)}><Download size={15} /> 下载</button>
        <button className="explorer-command explorer-command-danger" disabled={!hasSelection} onClick={() => onDelete(selectedRows.map((row) => row.entry))}><Trash2 size={15} /> 删除{selectedRows.length > 1 ? ` (${selectedRows.length})` : ''}</button>
        <button className="explorer-command" disabled={!single} onClick={() => single && onCopyPath(single.entry.path)}><span className="menu-path-icon">/</span> 复制路径</button>
        <span className="explorer-command-spacer" />
        <div className="explorer-view-toggle" role="group" aria-label="视图方式">
          <button className={viewMode === 'details' ? 'is-active' : ''} title="详细信息视图" aria-pressed={viewMode === 'details'} onClick={() => setViewMode('details')}><List size={15} /> 详细信息</button>
          <button className={viewMode === 'grid' ? 'is-active' : ''} title="大图标视图" aria-pressed={viewMode === 'grid'} onClick={() => setViewMode('grid')}><LayoutGrid size={15} /> 大图标</button>
        </div>
        {viewMode === 'grid' && (
          <select
            className="explorer-sort-select"
            aria-label="排序方式"
            value={sortKey}
            onChange={(event) => { setSortKey(event.target.value as SortKey); setSortDir('asc'); }}
          >
            <option value="name">按名称</option>
            <option value="modified">按修改日期</option>
            <option value="type">按类型</option>
            <option value="size">按大小</option>
          </select>
        )}
      </div>

      <div className="explorer-content">
        {loading && <div className="explorer-loading"><span className="spinner" /> 正在读取文件夹…</div>}
        {!loading && error && (
          <div className="viewer-error-box">
            <strong>无法读取当前文件夹</strong>
            <p>{error}</p>
            <button className="btn btn-primary btn-sm" onClick={() => navigate('')}>返回工作区根目录</button>
          </div>
        )}
        {!loading && !error && visibleRows.length === 0 && (
          <div className="explorer-empty">
            <Folder size={56} />
            <strong>{search ? '没有匹配的文件' : '这个文件夹是空的'}</strong>
            <span>{search ? `搜索“${search}”没有结果。` : '使用上方工具栏新建文件或文件夹。'}</span>
            {!search && <button className="btn btn-primary btn-sm" onClick={() => onNewFile(currentDir)}><FilePlus2 size={15} /> 新建文件</button>}
          </div>
        )}
        {!loading && !error && visibleRows.length > 0 && viewMode === 'details' && (
          <table className="explorer-details-table">
            <thead>
              <tr>
                <th aria-sort={sortKey === 'name' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>{sortButton('名称', 'name')}</th>
                <th aria-sort={sortKey === 'modified' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>{sortButton('修改日期', 'modified')}</th>
                <th aria-sort={sortKey === 'type' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>{sortButton('类型', 'type')}</th>
                <th aria-sort={sortKey === 'size' ? (sortDir === 'asc' ? 'ascending' : 'descending') : 'none'}>{sortButton('大小', 'size')}</th>
              </tr>
            </thead>
            <tbody>
              {visibleRows.map((row) => {
                const directory = row.entry.kind === 'directory';
                const selected = selection.has(row.entry.path);
                return (
                  <tr
                    key={row.entry.path}
                    className={selected ? 'is-selected' : ''}
                    data-path={row.entry.path}
                    aria-selected={selected}
                    onClick={(event) => selectRow(event, row)}
                    onDoubleClick={() => openRow(row)}
                    onContextMenu={(event) => {
                      event.preventDefault();
                      event.stopPropagation();
                      if (!selection.has(row.entry.path)) {
                        setSelection(new Set([row.entry.path]));
                        setLastClicked(row.entry.path);
                      }
                      onEntryContextMenu(event, row.entry, () => openRow(row));
                    }}
                  >
                    <td className="explorer-name-cell">
                      {directory ? <Folder size={18} className="kind-folder" /> : <FileKindIcon name={row.entry.name} size={18} />}
                      <span title={row.entry.name}>{row.entry.name}</span>
                    </td>
                    <td>{formatModified(row.modified)}</td>
                    <td>{directory ? '文件夹' : describeKind(classifyFile(row.entry.name))}</td>
                    <td className="explorer-size-cell">{row.size !== null ? formatBytes(row.size) : '—'}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {!loading && !error && visibleRows.length > 0 && viewMode === 'grid' && (
          <div className="explorer-icon-grid" role="listbox" aria-label="文件夹内容" aria-multiselectable="true">
            {visibleRows.map((row) => {
              const directory = row.entry.kind === 'directory';
              const selected = selection.has(row.entry.path);
              return (
                <div
                  key={row.entry.path}
                  tabIndex={0}
                  role="option"
                  aria-selected={selected}
                  className={`explorer-icon-tile ${selected ? 'is-selected' : ''}`}
                  data-path={row.entry.path}
                  onClick={(event) => selectRow(event, row)}
                  onDoubleClick={() => openRow(row)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter') openRow(row);
                  }}
                  onContextMenu={(event) => {
                    event.preventDefault();
                    event.stopPropagation();
                    if (!selection.has(row.entry.path)) {
                      setSelection(new Set([row.entry.path]));
                      setLastClicked(row.entry.path);
                    }
                    onEntryContextMenu(event, row.entry, () => openRow(row));
                  }}
                >
                  <span className="explorer-tile-icon">
                    {directory ? <Folder size={52} className="kind-folder" strokeWidth={1.5} /> : <FileKindIcon name={row.entry.name} size={52} />}
                  </span>
                  <span className="explorer-tile-name" title={row.entry.name}>{row.entry.name}</span>
                  <span className="explorer-tile-meta">{directory ? '文件夹' : (row.size !== null ? formatBytes(row.size) : describeKind(classifyFile(row.entry.name)))}</span>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <footer className="explorer-page-status">
        <span>{visibleRows.length} 个项目{selectedRows.length > 0 ? ` · 已选择 ${selectedRows.length} 个` : ''}</span>
        <span className="explorer-status-path">/{currentDir}</span>
        <span className="explorer-status-hint">双击打开 · 单击选择 · Ctrl/Shift 多选 · F2 重命名 · Delete 删除</span>
      </footer>
    </div>
  );
}
