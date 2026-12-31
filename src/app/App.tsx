import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent as ReactDragEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  ClipboardPaste,
  Copy,
  Download,
  FilePlus2,
  FolderOpen,
  FolderPlus,
  FolderDown,
  FolderTree,
  Pencil,
  RefreshCw,
  Save,
  Scissors,
  Settings as SettingsIcon,
  Trash2,
  X,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  loadSettings,
  saveSettings,
  type Settings,
} from '../shared/settings';
import { syncDropScripts } from '../shared/dropAccess';
import {
  consumePendingDropImport,
} from '../shared/dropImport';
import { copyDropHandlesIntoDirectory } from './workspace/dropHandles';
import { createIndexDirectoryHandle, getIndexWorkspace, saveIndexWorkspace } from './workspace/indexWorkspace';
import {
  classifyFile,
  canToggleMode,
  defaultMode,
  describeKind,
  isOfficeKind,
  type ViewMode,
} from './lib/fileKinds';
import { basename, dirname, formatBytes, joinPath, normalizePath, validateEntryName } from './lib/path';
import type {
  ChoiceDialogState,
  ConfirmDialogState,
  OfficeDraft,
  OpenTab,
  PromptDialogState,
  ToastMessage,
  WorkspaceState,
} from './types';
import {
  MAX_OFFICE_BYTES,
  MAX_TEXT_BYTES,
  copyEntry,
  createEntry,
  deleteEntry,
  describeFsError,
  directoryHasEntry,
  downloadFile,
  duplicateEntry,
  getDirectoryAt,
  getEntryAt,
  getFileAt,
  getParentAndName,
  isProbablyText,
  listDirectory,
  moveEntry,
  queryWorkspacePermission,
  renameEntry,
  requestWorkspacePermission,
  writeFile,
  type TreeEntry,
} from './workspace/fs';
import {
  DEMO_DISPLAY_NAME,
  openDemoWorkspace,
} from './workspace/demo';
import {
  clearWorkspaceRecords,
  getLastWorkspace,
  listWorkspaceRecords,
  removeWorkspaceRecord,
  saveWorkspaceRecord,
  setLastWorkspace,
  touchWorkspaceRecord,
  type WorkspaceRecord,
} from './workspace/recent';
import Explorer from './components/Explorer';
import ExplorerView from './components/ExplorerView';
import ContextMenu, { type ContextMenuItem } from './components/ContextMenu';
import Modal from './components/Modal';
import { ChoiceDialog, ConfirmDialog, PromptDialog } from './components/Dialogs';
import Toasts from './components/Toasts';
import WorkspaceStart from './components/WorkspaceStart';
import SettingsDialog from './settings/SettingsDialog';
import ViewerHost from './viewers/ViewerHost';
import FileKindIcon from './components/FileKindIcon';

const DEMO_MARKER = '.folio-demo-version';
const TOAST_MS = 4300;

type DirectoryOpening = 'show-picker' | 'drop' | 'recent' | 'demo';
type DropZone = 'replace' | 'newTab' | 'import' | 'folder';

function useSystemDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const query = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setDark(query.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);
  return dark;
}

async function entriesFor(workspace: WorkspaceState, path: string): Promise<TreeEntry[]> {
  const directory = await getDirectoryAt(workspace.handle, path);
  const entries = await listDirectory(directory, path);
  return entries.filter((entry) => entry.name !== DEMO_MARKER);
}

function modeLabels(kind: OpenTab['kind']): { read: string; edit: string } {
  if (kind === 'svg') return { read: '图像', edit: '源码' };
  if (kind === 'notebook') return { read: 'Notebook', edit: 'JSON 源码' };
  if (kind === 'data') return { read: '阅读', edit: '源码' };
  return { read: '阅读', edit: '编辑' };
}

export default function App() {
  const systemDark = useSystemDark();
  const [settings, setSettings] = useState<Settings>(DEFAULT_SETTINGS);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [recent, setRecent] = useState<WorkspaceRecord[]>([]);
  const [chooserOpen, setChooserOpen] = useState(false);
  const [workspace, setWorkspace] = useState<WorkspaceState | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set(['']));
  const [childrenByPath, setChildrenByPath] = useState<Record<string, TreeEntry[]>>({});
  const [tabs, setTabs] = useState<OpenTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [clipboard, setClipboard] = useState<{ mode: 'copy' | 'move'; path: string; isDir: boolean } | null>(null);
  const [contextMenu, setContextMenu] = useState<{ x: number; y: number; items: ContextMenuItem[] } | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [confirm, setConfirm] = useState<ConfirmDialogState | null>(null);
  const [choice, setChoice] = useState<ChoiceDialogState | null>(null);
  const [prompt, setPrompt] = useState<PromptDialogState | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [hoverDropZone, setHoverDropZone] = useState<DropZone | null>(null);
  const [explorerDir, setExplorerDir] = useState('');
  const [settingsReady, setSettingsReady] = useState(false);
  const [explorerMode, setExplorerMode] = useState(true);
  const [fsRevision, setFsRevision] = useState(0);

  const workspaceRef = useRef<WorkspaceState | null>(null);
  const expandedRef = useRef<Set<string>>(new Set(['']));
  const childrenRef = useRef<Record<string, TreeEntry[]>>({});
  const tabsRef = useRef<OpenTab[]>([]);
  const activeTabIdRef = useRef<string | null>(null);
  const savingRef = useRef<Set<string>>(new Set());
  const toastCounter = useRef(0);
  const bootRef = useRef(false);
  const dropHandlerRef = useRef<((event: DragEvent, zone: DropZone) => void) | null>(null);
  const explorerDirRef = useRef('');

  const resolvedTheme: 'light' | 'dark' = settings.theme === 'system' ? (systemDark ? 'dark' : 'light') : settings.theme;
  const activeTab = tabs.find((tab) => tab.id === activeTabId) ?? null;
  const showExplorer = Boolean(workspace) && (explorerMode || !activeTab);
  const appVersion = chrome.runtime.getManifest().version;

  useEffect(() => {
    if (workspace && activeTabId === null) setExplorerMode(true);
  }, [workspace, activeTabId]);

  useEffect(() => {
    const root = document.documentElement;
    root.dataset.theme = resolvedTheme;
    root.dataset.accent = settings.accent;
    root.style.colorScheme = resolvedTheme;
    root.style.setProperty('--editor-font-size', `${settings.editorFontSize}px`);
  }, [resolvedTheme, settings.accent, settings.editorFontSize]);

  const notify = useCallback((message: string, tone: 'info' | 'success' | 'error' = 'info') => {
    const id = (toastCounter.current += 1);
    setToasts((current) => [...current.slice(-3), { id, message, tone }]);
    window.setTimeout(
      () => setToasts((current) => current.filter((toast) => toast.id !== id)),
      tone === 'error' ? 7000 : TOAST_MS,
    );
  }, []);

  const setExplorerDirValue = useCallback((path: string) => {
    explorerDirRef.current = path;
    setExplorerDir(path);
  }, []);

  function setWorkspaceValue(next: WorkspaceState | null): void {
    workspaceRef.current = next;
    setWorkspace(next);
  }
  function setExpandedValue(next: Set<string>): void {
    expandedRef.current = next;
    setExpanded(next);
  }
  function setChildrenValue(next: Record<string, TreeEntry[]>): void {
    childrenRef.current = next;
    setChildrenByPath(next);
  }
  function setTabsValue(next: OpenTab[]): void {
    tabsRef.current = next;
    setTabs(next);
  }
  function updateTabs(updater: (current: OpenTab[]) => OpenTab[]): void {
    setTabsValue(updater(tabsRef.current));
  }
  function setActiveTabValue(id: string | null): void {
    activeTabIdRef.current = id;
    setActiveTabId(id);
  }

  function askConfirm(
    options: Omit<ConfirmDialogState, 'onConfirm' | 'onCancel'> & { onCancel?: () => void },
  ): Promise<boolean> {
    return new Promise((resolve) => {
      setConfirm({
        ...options,
        onConfirm: () => {
          resolve(true);
        },
        onCancel: () => {
          options.onCancel?.();
          resolve(false);
        },
      });
    });
  }

  function askChoice(options: {
    title: string;
    message: string;
    choices: Array<{ label: string; tone?: 'primary' | 'danger' | 'ghost'; value: string }>;
  }): Promise<string | null> {
    return new Promise((resolve) => {
      setChoice({
        title: options.title,
        message: options.message,
        choices: options.choices.map((item) => ({
          label: item.label,
          tone: item.tone,
          onClick: () => {
            resolve(item.value);
          },
        })),
        onCancel: () => resolve(null),
      });
    });
  }

  async function refreshRecent(): Promise<void> {
    try {
      const records = await listWorkspaceRecords();
      setRecent(records);
    } catch {
      // The recent list is a convenience; a failure here must not break the workspace.
    }
  }

  async function adoptWorkspace(next: WorkspaceState): Promise<void> {
    setWorkspaceValue(next);
    setTabsValue([]);
    setActiveTabValue(null);
    setExpandedValue(new Set(['']));
    setChildrenValue({});
    setClipboard(null);
    setContextMenu(null);
    setExplorerMode(true);
    explorerDirRef.current = '';
    setExplorerDir('');
    try {
      const entries = await entriesFor(next, '');
      if (workspaceRef.current?.id !== next.id) return;
      setChildrenValue({ '': entries });
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    }
    if (next.kind !== 'import' && next.kind !== 'index') {
      try {
        await setLastWorkspace(next.kind === 'demo' ? { kind: 'demo' } : { kind: 'local', id: next.id });
      } catch {
        // last-workspace preference is best-effort
      }
    }
    await refreshRecent();
  }

  // Settings + recent workspaces + automatic, permission-respecting restore.
  useEffect(() => {
    if (bootRef.current) return;
    bootRef.current = true;
    let cancelled = false;
    (async () => {
      try {
        const loaded = await loadSettings();
        if (cancelled) return;
        setSettings(loaded);
        setSettingsReady(true);
        let records: WorkspaceRecord[] = [];
        try {
          records = await listWorkspaceRecords();
        } catch {
          records = [];
        }
        if (cancelled) return;
        setRecent(records);

        // A browser-wide drop opens drop-receiver.html, which hands off one
        // one-shot OPFS import here. It must win over last-workspace restore.
        const query = new URLSearchParams(window.location.search);
        const pendingImportId = query.get('dropImport');
        const openWorkspaceId = query.get('openWorkspace');
        const indexWorkspaceId = query.get('indexWorkspace');
        if (pendingImportId) {
          try {
            const pending = await consumePendingDropImport(pendingImportId);
            if (cancelled) return;
            window.history.replaceState(null, '', window.location.pathname);
            if (pending) {
              setBusy('正在打开拖放导入副本…');
              try {
                const label = `拖放副本 · ${pending.meta.name}`;
                await adoptWorkspace({
                  id: `drop-${pending.meta.id}`,
                  name: label,
                  kind: 'import',
                  handle: pending.handle,
                });
                if (cancelled) return;
                if (pending.meta.autoOpenFile) {
                  const opened = await openFile(pending.meta.autoOpenFile);
                  if (opened) {
                    notify('已打开拖放导入副本；原文件不会被修改。', 'success');
                  } else {
                    notify('拖放文件已导入，但无法打开该文件。', 'error');
                  }
                } else {
                  notify(
                    `已导入 ${pending.meta.fileCount} 个文件为 OPFS 副本；原文件不会被修改。`,
                    'success',
                  );
                }
                return;
              } finally {
                if (!cancelled) setBusy(null);
              }
            }
          } catch (reason) {
            if (!cancelled) notify(describeFsError(reason), 'error');
          }
        }

        if (openWorkspaceId) {
          const record = records.find((item) => item.id === openWorkspaceId);
          if (record) {
            try {
              window.history.replaceState(null, '', window.location.pathname);
              const permission = await queryWorkspacePermission(record.handle);
              if (permission !== 'granted') {
                if (!cancelled) {
                  notify('新标签页没有获得该文件夹的读写权限。请回到原标签页重新拖入，或在系统选择框中重新选择文件夹。', 'error');
                }
                return;
              }
              await touchWorkspaceRecord(record.id);
              await adoptWorkspace({ id: record.id, name: record.name, kind: 'local', handle: record.handle });
              if (!cancelled) notify(`已在新标签页打开原文件夹：${record.name}（可直接修改）`, 'success');
              return;
            } catch (reason) {
              if (!cancelled) notify(describeFsError(reason), 'error');
            }
          }
        }

        if (indexWorkspaceId) {
          try {
            const record = await getIndexWorkspace(indexWorkspaceId);
            if (cancelled) return;
            window.history.replaceState(null, '', window.location.pathname);
            if (record) {
              await adoptWorkspace({
                id: `index-${record.id}`,
                name: `文件索引 · ${record.name}`,
                kind: 'index',
                handle: createIndexDirectoryHandle(record),
              });
              if (cancelled) return;
              if (record.autoOpenFile) {
                const opened = await openFile(record.autoOpenFile);
                notify(
                  opened ? '已打开原文件（文件索引，不复制）' : '文件索引已建立，但无法打开该文件。',
                  opened ? 'success' : 'error',
                );
              } else {
                notify(`已建立文件索引（${record.handles.length} 项，不复制文件）；打开时才读取内容。`, 'success');
              }
              return;
            }
            notify('文件索引不存在或已失效，请重新拖入。', 'error');
          } catch (reason) {
            if (!cancelled) notify(describeFsError(reason), 'error');
          }
        }

        if (!loaded.restoreLastWorkspace) return;
        const last = await getLastWorkspace();
        if (cancelled || !last) return;
        if (last.kind === 'demo') {
          setBusy('正在恢复示例工作区…');
          try {
            const handle = await openDemoWorkspace();
            if (cancelled) return;
            await adoptWorkspace({ id: 'demo', name: DEMO_DISPLAY_NAME, kind: 'demo', handle });
          } finally {
            if (!cancelled) setBusy(null);
          }
        } else {
          const record = records.find((item) => item.id === last.id);
          if (!record) return;
          const permission = await queryWorkspacePermission(record.handle);
          if (permission !== 'granted' || cancelled) return;
          await touchWorkspaceRecord(record.id);
          await adoptWorkspace({ id: record.id, name: record.name, kind: 'local', handle: record.handle });
        }
      } catch (reason) {
        if (!cancelled) notify(describeFsError(reason), 'error');
      } finally {
        if (!cancelled) setSettingsReady(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    document.title = activeTab ? `${activeTab.dirty ? '● ' : ''}${activeTab.name} — Folio Desk` : 'Folio Desk — 本地文件工作台';
  }, [activeTab]);

  useEffect(() => {
    if (!tabs.some((tab) => tab.dirty)) return;
    const handler = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [tabs]);

  // Ctrl+S is captured even while CodeMirror has focus. The callback reads refs,
  // so the listener registered at mount always operates on the current tab.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent): void {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        const id = activeTabIdRef.current;
        if (id) void saveTab(id);
      }
    }
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, []);

  // Global drag-and-drop. In full Explorer the visual zones decide whether the
  // drop replaces the workspace, opens a new-tab copy, or copies into the
  // current folder. Outside Explorer the legacy folder drop remains unchanged.
  useEffect(() => {
    let depth = 0;
    const hasFiles = (event: DragEvent): boolean =>
      Array.from(event.dataTransfer?.types ?? []).includes('Files');
    const zoneAt = (event: DragEvent): DropZone | null => {
      const zones = document.querySelectorAll<HTMLElement>('[data-drop-zone]');
      for (const zoneEl of Array.from(zones)) {
        const rect = zoneEl.getBoundingClientRect();
        if (
          event.clientX >= rect.left &&
          event.clientX <= rect.right &&
          event.clientY >= rect.top &&
          event.clientY <= rect.bottom
        ) {
          return (zoneEl.dataset.dropZone as DropZone | undefined) ?? null;
        }
      }
      return null;
    };
    const onEnter = (event: DragEvent): void => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      depth += 1;
      setDragOver(true);
      const zone = zoneAt(event);
      setHoverDropZone((current) => (current === zone ? current : zone));
    };
    const onOver = (event: DragEvent): void => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
      const zone = zoneAt(event);
      setHoverDropZone((current) => (current === zone ? current : zone));
    };
    const onLeave = (event: DragEvent): void => {
      if (!hasFiles(event)) return;
      depth = Math.max(0, depth - 1);
      if (depth === 0) {
        setDragOver(false);
        setHoverDropZone(null);
      }
    };
    const onDrop = (event: DragEvent): void => {
      if (!hasFiles(event)) return;
      event.preventDefault();
      event.stopPropagation();
      depth = 0;
      const hasZones = document.querySelector('[data-drop-zone]') !== null;
      const zone = zoneAt(event) ?? (hasZones ? 'newTab' : 'folder');
      setDragOver(false);
      setHoverDropZone(null);
      dropHandlerRef.current?.(event, zone);
    };
    const reset = (): void => {
      depth = 0;
      setDragOver(false);
      setHoverDropZone(null);
    };
    window.addEventListener('dragenter', onEnter);
    window.addEventListener('dragover', onOver);
    window.addEventListener('dragleave', onLeave);
    window.addEventListener('drop', onDrop, true);
    window.addEventListener('blur', reset);
    return () => {
      window.removeEventListener('dragenter', onEnter);
      window.removeEventListener('dragover', onOver);
      window.removeEventListener('dragleave', onLeave);
      window.removeEventListener('drop', onDrop, true);
      window.removeEventListener('blur', reset);
    };
  }, []);

  async function confirmLeaveWorkspace(target: string): Promise<boolean> {
    const dirty = tabsRef.current.filter((tab) => tab.dirty);
    if (dirty.length === 0) return true;
    const names = dirty.slice(0, 3).map((tab) => tab.name).join('、');
    return askConfirm({
      title: '切换工作区前请确认',
      message: `切换到${target}会关闭当前标签页，并丢弃 ${dirty.length} 个未保存文件的修改：${names}${dirty.length > 3 ? ' 等' : ''}。`,
      detail: '建议先取消，逐个保存或关闭未保存的标签页，再切换工作区。',
      confirmLabel: '丢弃修改并继续',
      tone: 'danger',
    });
  }

  async function adoptLocalHandle(handle: FileSystemDirectoryHandle): Promise<void> {
    let permission = await queryWorkspacePermission(handle);
    if (permission !== 'granted') {
      const granted = await requestWorkspacePermission(handle);
      if (!granted) {
        notify('没有获得该文件夹的读写权限，无法将它作为工作区打开。', 'error');
        return;
      }
      permission = 'granted';
    }
    const record = await saveWorkspaceRecord(handle);
    await adoptWorkspace({ id: record.id, name: record.name, kind: 'local', handle });
    notify(`已打开工作区：${record.name}`, 'success');
  }

  async function openLocalFolder(): Promise<void> {
    type Picker = (options?: { mode?: 'read' | 'readwrite'; id?: string }) => Promise<FileSystemDirectoryHandle>;
    const picker = (window as unknown as { showDirectoryPicker?: Picker }).showDirectoryPicker;
    if (typeof picker !== 'function') {
      notify('当前浏览器不支持 File System Access 文件夹选择。请使用最新版 Edge（Chromium 120+）。', 'error');
      return;
    }
    if (!(await confirmLeaveWorkspace('新的本机文件夹'))) return;
    setBusy('正在选择并授权文件夹…');
    try {
      const handle = await picker({ mode: 'readwrite', id: 'folio-desk-workspace' });
      await adoptLocalHandle(handle);
    } catch (reason) {
      if ((reason as DOMException | undefined)?.name !== 'AbortError') notify(describeFsError(reason), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function openDemo(): Promise<void> {
    if (!(await confirmLeaveWorkspace('示例工作区'))) return;
    setBusy('正在准备示例工作区…');
    try {
      const handle = await openDemoWorkspace();
      await adoptWorkspace({ id: 'demo', name: DEMO_DISPLAY_NAME, kind: 'demo', handle });
      notify('已进入示例工作区：文件只保存在浏览器的 OPFS 中', 'success');
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function reconnectRecent(record: WorkspaceRecord): Promise<void> {
    if (!(await confirmLeaveWorkspace(`最近工作区“${record.name}”`))) return;
    setBusy('正在重新连接文件夹…');
    try {
      let permission = await queryWorkspacePermission(record.handle);
      if (permission !== 'granted') {
        const granted = await requestWorkspacePermission(record.handle);
        if (!granted) {
          notify('浏览器没有授予重新访问权限。请再次点击“连接”，或在系统选择框中重新选择文件夹。', 'error');
          return;
        }
      }
      await touchWorkspaceRecord(record.id);
      await adoptWorkspace({ id: record.id, name: record.name, kind: 'local', handle: record.handle });
      notify(`已连接：${record.name}`, 'success');
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function removeRecent(record: WorkspaceRecord): Promise<void> {
    try {
      await removeWorkspaceRecord(record.id);
      await refreshRecent();
      notify('已从最近列表移除记录（不会删除磁盘文件）', 'info');
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    }
  }

  async function reloadTree(
    expandedSet: Set<string> = expandedRef.current,
    target: WorkspaceState | null = workspaceRef.current,
  ): Promise<void> {
    if (!target) {
      setChildrenValue({});
      return;
    }
    const wanted = new Set<string>(['', ...expandedSet]);
    const next: Record<string, TreeEntry[]> = {};
    const valid = new Set<string>();
    for (const path of wanted) {
      try {
        next[path] = await entriesFor(target, path);
        if (path) valid.add(path);
      } catch (reason) {
        if (path === '') notify(describeFsError(reason), 'error');
      }
      if (workspaceRef.current?.id !== target.id) return;
    }
    setChildrenValue(next);
    setFsRevision((value) => value + 1);
    const cleaned = new Set(Array.from(expandedRef.current).filter((path) => path === '' || valid.has(path)));
    if (cleaned.size !== expandedRef.current.size) setExpandedValue(cleaned);
  }

  async function toggleDirectory(path: string): Promise<void> {
    const target = workspaceRef.current;
    if (!target) return;
    if (expandedRef.current.has(path)) {
      const next = new Set(expandedRef.current);
      next.delete(path);
      setExpandedValue(next);
      return;
    }
    const next = new Set(expandedRef.current);
    next.add(path);
    setExpandedValue(next);
    if (childrenRef.current[path] !== undefined) return;
    try {
      const entries = await entriesFor(target, path);
      if (workspaceRef.current?.id !== target.id) return;
      setChildrenValue({ ...childrenRef.current, [path]: entries });
    } catch (reason) {
      notify(describeFsError(reason), 'error');
      const revert = new Set(expandedRef.current);
      revert.delete(path);
      setExpandedValue(revert);
    }
  }

  async function refreshTree(): Promise<void> {
    await reloadTree();
  }

  function collapseTree(): void {
    const next = new Set(['']);
    setExpandedValue(next);
    void reloadTree(next);
  }

  async function openFile(pathInput: string, handle?: FileSystemFileHandle): Promise<boolean> {
    const target = workspaceRef.current;
    if (!target) return false;
    let path: string;
    try {
      path = normalizePath(pathInput);
    } catch (reason) {
      notify(reason instanceof Error ? reason.message : '无效的文件路径', 'error');
      return false;
    }
    if (!path) return false;
    const existing = tabsRef.current.find((tab) => tab.path === path);
    if (existing) {
      setActiveTabValue(existing.id);
      setExplorerMode(false);
      return true;
    }
    try {
      const fileHandle = handle ?? (await getFileAt(target.handle, path));
      const file = await fileHandle.getFile();
      const name = basename(path);
      let kind = classifyFile(name);
      let text: string | undefined;
      let bytes: ArrayBuffer | undefined;
      let unavailableReason: string | undefined;
      const textKinds = ['text', 'data', 'markdown', 'html', 'svg', 'notebook'];
      if (textKinds.includes(kind)) {
        if (file.size > MAX_TEXT_BYTES) {
          kind = 'unsupported';
          unavailableReason = `文本文件大小为 ${formatBytes(file.size)}，超过 ${formatBytes(MAX_TEXT_BYTES)} 的安全编辑上限，已拒绝载入以防页面卡死。你可以下载副本并用专用编辑器打开。`;
        } else {
          text = await file.text();
        }
      } else if (isOfficeKind(kind)) {
        if (file.size > MAX_OFFICE_BYTES) {
          kind = 'unsupported';
          unavailableReason = `Office 文件大小为 ${formatBytes(file.size)}，超过 ${formatBytes(MAX_OFFICE_BYTES)} 的浏览器内编辑上限。`;
        } else {
          bytes = await file.arrayBuffer();
        }
      } else if (kind === 'unsupported') {
        if (file.size <= MAX_TEXT_BYTES && (await isProbablyText(fileHandle))) {
          kind = 'text';
          text = await file.text();
        } else {
          unavailableReason = 'Folio Desk 不识别这个扩展名，且内容不像 UTF-8 文本，因此不会把它当作文本打开，避免保存时损坏二进制数据。';
        }
      }
      const mode: ViewMode = defaultMode(kind);
      const tab: OpenTab = {
        id: `tab-${crypto.randomUUID()}`,
        path,
        name,
        kind,
        mode,
        handle: fileHandle,
        size: file.size,
        dirty: false,
        ...(text !== undefined ? { text } : {}),
        ...(bytes !== undefined ? { bytes } : {}),
        ...(['image', 'video', 'audio', 'svg', 'pdf', 'unsupported'].includes(kind) ? { file } : {}),
        ...(unavailableReason ? { unavailableReason } : {}),
      };
      const next = [...tabsRef.current, tab];
      setTabsValue(next);
      setActiveTabValue(tab.id);
      setExplorerMode(false);
      return true;
    } catch (reason) {
      notify(describeFsError(reason), 'error');
      return false;
    }
  }

  function updateTabText(tabId: string, value: string): void {
    updateTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, text: value, dirty: true } : tab)),
    );
  }

  function updateTabDraft(tabId: string, draft: OfficeDraft, dirty: boolean): void {
    updateTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, draft, dirty } : tab)),
    );
  }

  function changeMode(tabId: string, mode: ViewMode): void {
    updateTabs((current) =>
      current.map((tab) => (tab.id === tabId ? { ...tab, mode } : tab)),
    );
  }

  function removeTabById(tabId: string): void {
    const current = tabsRef.current;
    const index = current.findIndex((tab) => tab.id === tabId);
    if (index < 0) return;
    const next = current.filter((tab) => tab.id !== tabId);
    setTabsValue(next);
    if (activeTabIdRef.current === tabId) {
      setActiveTabValue(next[Math.min(index, next.length - 1)]?.id ?? null);
    }
  }

  function removeTabsWhere(predicate: (tab: OpenTab) => boolean): void {
    const current = tabsRef.current;
    const next = current.filter((tab) => !predicate(tab));
    if (next.length === current.length) return;
    setTabsValue(next);
    if (!next.some((tab) => tab.id === activeTabIdRef.current)) {
      setActiveTabValue(next[next.length - 1]?.id ?? null);
    }
  }

  async function requestCloseTab(tabId: string): Promise<void> {
    const tab = tabsRef.current.find((item) => item.id === tabId);
    if (!tab) return;
    if (tab.dirty) {
      const answer = await askChoice({
        title: '关闭未保存的文件？',
        message: `“${tab.name}”有尚未保存的修改。关闭标签页前要如何处理？`,
        choices: [
          { label: '保存并关闭', tone: 'primary', value: 'save' },
          { label: '不保存', tone: 'danger', value: 'discard' },
          { label: '取消', tone: 'ghost', value: 'cancel' },
        ],
      });
      if (!answer || answer === 'cancel') return;
      if (answer === 'save' && !(await saveTab(tabId))) return;
    }
    removeTabById(tabId);
  }

  async function saveTab(tabId: string, quiet = false): Promise<boolean> {
    const tab = tabsRef.current.find((item) => item.id === tabId);
    if (!tab || !tab.dirty) return true;
    if (savingRef.current.has(tabId)) return false;
    savingRef.current.add(tabId);
    // Index workspaces hold original file handles obtained from a drop. Their
    // read permission is granted by the drop, while write may still need a
    // user-gesture permission request before createWritable can succeed.
    const writePermission = await queryWorkspacePermission(tab.handle);
    if (writePermission !== 'granted') {
      const granted = await requestWorkspacePermission(tab.handle);
      if (!granted) {
        savingRef.current.delete(tabId);
        notify(`未授予写入原文件“${tab.name}”的权限，修改尚未保存。`, 'error');
        return false;
      }
    }
    const heavy = isOfficeKind(tab.kind);
    if (heavy && !quiet) setBusy('正在保存 Office 文档…');
    try {
      let nextText: string | undefined;
      let nextBytes: Uint8Array | undefined;
      if (tab.text !== undefined) {
        nextText = tab.text;
      } else if (tab.kind === 'docx') {
        if (tab.draft?.kind !== 'docx' || !tab.bytes) throw new Error('没有可保存的 Word 编辑草稿');
        const ops = await import('./office/docxOps');
        const confirmed = await askConfirm({
          title: '用基础编辑结果覆盖原 Word 文件？',
          message: `“${tab.name}”将被重新构造的简化文档替换。`,
          detail: ops.DOCX_EDIT_WARNING,
          confirmLabel: '仍然保存',
          tone: 'danger',
        });
        if (!confirmed) return false;
        nextBytes = await ops.buildDocxFromHtml(tab.draft.html);
      } else if (tab.kind === 'xlsx') {
        if (tab.draft?.kind !== 'xlsx' || !tab.bytes) throw new Error('没有可保存的 Excel 编辑草稿');
        const ops = await import('./office/xlsxOps');
        nextBytes = await ops.buildXlsxWithEdits(tab.bytes, tab.draft.edits);
      } else if (tab.kind === 'pptx') {
        if (tab.draft?.kind !== 'pptx' || !tab.bytes) throw new Error('没有可保存的 PowerPoint 编辑草稿');
        const ops = await import('./office/pptxOps');
        nextBytes = await ops.savePptxEdits(tab.bytes, tab.draft.edits);
      } else {
        return false;
      }
      await writeFile(tab.handle, nextText ?? nextBytes!);
      const now = Date.now();
      if (nextText !== undefined) {
        const size = new TextEncoder().encode(nextText).byteLength;
        updateTabs((current) =>
          current.map((item) =>
            item.id === tabId ? { ...item, dirty: false, size, savedAt: now } : item,
          ),
        );
      } else if (nextBytes) {
        const bufferCopy = new ArrayBuffer(nextBytes.byteLength);
        new Uint8Array(bufferCopy).set(nextBytes);
        updateTabs((current) =>
          current.map((item) =>
            item.id === tabId
              ? { ...item, bytes: bufferCopy, size: nextBytes!.byteLength, dirty: false, draft: undefined, savedAt: now }
              : item,
          ),
        );
      }
      if (!quiet) {
        notify(
          workspaceRef.current?.kind === 'index'
            ? `已保存到原文件：${tab.name}`
            : workspaceRef.current?.kind === 'import'
              ? `已保存到拖放副本：${tab.name}`
              : `已保存：${tab.name}`,
          'success',
        );
      }
      return true;
    } catch (reason) {
      notify(`保存失败：${describeFsError(reason)}`, 'error');
      return false;
    } finally {
      savingRef.current.delete(tabId);
      if (heavy && !quiet) setBusy(null);
    }
  }

  // Auto-save only applies to text-backed files; Office documents keep explicit
  // saves because their save paths can rebuild OOXML.
  useEffect(() => {
    if (!settings.autoSave) return;
    const tab = tabs.find((item) => item.id === activeTabId);
    if (!tab || !tab.dirty || tab.text === undefined) return;
    const tabId = tab.id;
    const timer = window.setTimeout(() => {
      void saveTab(tabId, true);
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [settings.autoSave, tabs, activeTabId]);

  async function handlePathChange(oldPath: string, newPath: string): Promise<void> {
    const target = workspaceRef.current;
    if (!target) return;
    const affected = tabsRef.current.filter(
      (tab) => tab.path === oldPath || tab.path.startsWith(`${oldPath}/`),
    );
    const replacements = new Map<string, { path: string; name: string; handle: FileSystemFileHandle }>();
    for (const tab of affected) {
      const nextPath = newPath + tab.path.slice(oldPath.length);
      try {
        const nextHandle = await getFileAt(target.handle, nextPath);
        replacements.set(tab.id, { path: nextPath, name: basename(nextPath), handle: nextHandle });
      } catch {
        // If one tab cannot be re-resolved, leave it untouched; the user can close it.
      }
    }
    if (replacements.size > 0) {
      updateTabs((current) =>
        current.map((tab) => {
          const replacement = replacements.get(tab.id);
          return replacement ? { ...tab, ...replacement } : tab;
        }),
      );
    }
    const nextExpanded = new Set<string>();
    for (const path of expandedRef.current) {
      if (path === oldPath || path.startsWith(`${oldPath}/`)) {
        nextExpanded.add(newPath + path.slice(oldPath.length));
      } else {
        nextExpanded.add(path);
      }
    }
    setExpandedValue(nextExpanded);
    await reloadTree(nextExpanded);
  }

  async function refreshWithPath(directory: string): Promise<void> {
    const next = new Set(expandedRef.current);
    next.add(directory);
    setExpandedValue(next);
    await reloadTree(next);
  }

  function openNewFilePrompt(parentPath = ''): void {
    const location = parentPath ? `/${parentPath}/` : '工作区根目录 /';
    setPrompt({
      title: '新建文件',
      description: `位置：${location}`,
      initialValue: '未命名.md',
      placeholder: '例如 notes.md',
      confirmLabel: '创建文件',
      validate: validateEntryName,
      onSubmit: async (name) => {
        const target = workspaceRef.current;
        if (!target) throw new Error('没有打开的工作区');
        const directory = await getDirectoryAt(target.handle, parentPath);
        const handle = await createEntry(directory, name, 'file', '');
        const path = joinPath(parentPath, name);
        await refreshWithPath(parentPath);
        notify(`已创建文件：${name}`, 'success');
        await openFile(path, handle as FileSystemFileHandle);
      },
    });
  }

  function openNewFolderPrompt(parentPath = ''): void {
    const location = parentPath ? `/${parentPath}/` : '工作区根目录 /';
    setPrompt({
      title: '新建文件夹',
      description: `位置：${location}`,
      initialValue: '新建文件夹',
      confirmLabel: '创建文件夹',
      validate: validateEntryName,
      onSubmit: async (name) => {
        const target = workspaceRef.current;
        if (!target) throw new Error('没有打开的工作区');
        const directory = await getDirectoryAt(target.handle, parentPath);
        await createEntry(directory, name, 'directory');
        await refreshWithPath(parentPath);
        notify(`已创建文件夹：${name}`, 'success');
      },
    });
  }

  function openRenamePrompt(entry: TreeEntry): void {
    setPrompt({
      title: entry.kind === 'directory' ? '重命名文件夹' : '重命名文件',
      description: `当前名称：${entry.name}`,
      initialValue: entry.name,
      confirmLabel: '重命名',
      validate: validateEntryName,
      onSubmit: async (name) => {
        const target = workspaceRef.current;
        if (!target) throw new Error('没有打开的工作区');
        if (name === entry.name) return;
        await renameEntry(target.handle, entry.path, name);
        const nextPath = joinPath(dirname(entry.path), name);
        await handlePathChange(entry.path, nextPath);
        notify(`已重命名为：${name}`, 'success');
      },
    });
  }

  async function duplicateWithRefresh(entry: TreeEntry): Promise<void> {
    const target = workspaceRef.current;
    if (!target) return;
    setBusy(`正在创建“${entry.name}”的副本…`);
    try {
      const result = await duplicateEntry(target.handle, entry.path);
      await reloadTree();
      notify(`已创建副本：${basename(result.path)}`, 'success');
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function deleteWithConfirm(entry: TreeEntry): Promise<void> {
    await deleteEntriesWithConfirm([entry]);
  }

  async function deleteEntriesWithConfirm(entries: TreeEntry[]): Promise<void> {
    const target = workspaceRef.current;
    if (!target || entries.length === 0) return;
    const paths = entries.map((entry) => entry.path);
    const covers = (path: string): boolean =>
      paths.some((candidate) => path === candidate || path.startsWith(`${candidate}/`));
    if (settings.confirmDelete) {
      const affectedDirty = tabsRef.current.filter((tab) => tab.dirty && covers(tab.path)).length;
      const only = entries.length === 1 ? entries[0] : null;
      const names = entries.slice(0, 3).map((entry) => entry.name).join('、');
      const hasDirectory = entries.some((entry) => entry.kind === 'directory');
      const multiple = entries.length > 1;
      const confirmed = await askConfirm({
        title: only
          ? `永久删除${only.kind === 'directory' ? '文件夹' : '文件'}？`
          : `永久删除 ${entries.length} 个项目？`,
        message: only
          ? `将删除“${only.name}”${only.kind === 'directory' ? ' 及其中的全部内容' : ''}${affectedDirty > 0 ? `，同时关闭 ${affectedDirty} 个有未保存修改的标签页并丢弃这些修改` : ''}。`
          : `将删除 ${entries.length} 个项目：${names}${entries.length > 3 ? ' 等' : ''}${hasDirectory ? '（其中包含文件夹及其中内容）' : ''}${affectedDirty > 0 ? `，并丢弃 ${affectedDirty} 个未保存标签页的修改` : ''}。`,
        detail: '浏览器 File System Access API 不会把文件移入 Windows 回收站，删除后无法在 Folio Desk 中撤销。请确认已备份重要数据。',
        confirmLabel: multiple ? `永久删除 ${entries.length} 项` : '永久删除',
        tone: 'danger',
      });
      if (!confirmed) return;
    }
    setBusy(multipleLabel(entries));
    try {
      let deleted = 0;
      const failures: string[] = [];
      for (const entry of entries) {
        try {
          await deleteEntry(target.handle, entry.path);
          deleted += 1;
          removeTabsWhere((tab) => tab.path === entry.path || tab.path.startsWith(`${entry.path}/`));
        } catch (reason) {
          failures.push(`${entry.name}：${describeFsError(reason)}`);
        }
      }
      if (clipboard && covers(clipboard.path)) setClipboard(null);
      const nextExpanded = new Set(
        Array.from(expandedRef.current).filter(
          (path) => !covers(path),
        ),
      );
      setExpandedValue(nextExpanded);
      await reloadTree(nextExpanded);
      if (failures.length > 0) {
        notify(`已删除 ${deleted} 项，但有 ${failures.length} 项失败：${failures.slice(0, 2).join('；')}`, 'error');
      } else {
        notify(deleted === 1 ? `已删除：${entries[0].name}` : `已删除 ${deleted} 个项目`, 'success');
      }
    } finally {
      setBusy(null);
    }
  }

  function multipleLabel(entries: TreeEntry[]): string {
    return entries.length === 1 ? `正在删除“${entries[0].name}”…` : `正在删除 ${entries.length} 个项目…`;
  }

  async function downloadTab(tab: OpenTab): Promise<void> {
    try {
      const file = await tab.handle.getFile();
      downloadFile(file, tab.name);
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    }
  }

  async function downloadEntry(entry: TreeEntry): Promise<void> {
    if (entry.kind !== 'file') return;
    try {
      const file = await (entry.handle as FileSystemFileHandle).getFile();
      downloadFile(file, entry.name);
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    }
  }

  async function copyPath(path: string): Promise<void> {
    try {
      await navigator.clipboard.writeText(`/${path}`);
      notify('已复制相对路径到剪贴板', 'success');
    } catch {
      notify('无法写入剪贴板；浏览器可能要求页面处于焦点状态。', 'error');
    }
  }

  function copyToInternalClipboard(mode: 'copy' | 'move', entry: TreeEntry): void {
    setClipboard({ mode, path: entry.path, isDir: entry.kind === 'directory' });
    notify(mode === 'move' ? `已剪切“${entry.name}”，请到目标文件夹右键粘贴` : `已复制“${entry.name}”到内部剪贴板，请到目标文件夹右键粘贴`, 'info');
  }

  async function pasteInto(destDirPath: string): Promise<void> {
    const target = workspaceRef.current;
    if (!target || !clipboard) return;
    setBusy('正在粘贴…');
    try {
      const sourcePath = clipboard.path;
      const source = await getEntryAt(target.handle, sourcePath);
      if (!source) {
        notify('剪贴板里的项目已不存在，请重新复制。', 'error');
        return;
      }
      const sourceParent = dirname(sourcePath);
      if (clipboard.mode === 'move') {
        if (destDirPath === sourceParent) {
          notify('源文件和目标文件夹相同，无需移动。', 'info');
          return;
        }
        const result = await moveEntry(target.handle, sourcePath, destDirPath);
        setClipboard(null);
        await handlePathChange(sourcePath, result.path);
        notify(`已移动到：/${result.path}`, 'success');
      } else {
        if (destDirPath === sourceParent) {
          const result = await duplicateEntry(target.handle, sourcePath);
          await refreshWithPath(destDirPath);
          notify(`已在同一文件夹创建副本：${basename(result.path)}`, 'success');
        } else {
          if (
            clipboard.isDir &&
            (destDirPath === sourcePath || destDirPath.startsWith(`${sourcePath}/`))
          ) {
            throw new Error('不能把文件夹复制到它自身或它的子文件夹中');
          }
          const destDir = await getDirectoryAt(target.handle, destDirPath);
          await copyEntry(source, destDir);
          await refreshWithPath(destDirPath);
          notify(`已粘贴副本到：/${destDirPath || ''}`, 'success');
        }
      }
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    } finally {
      setBusy(null);
    }
  }

  async function openContext(entry: TreeEntry, event: ReactMouseEvent, openDirectory?: () => void): Promise<void> {
    event.preventDefault();
    event.stopPropagation();
    const targetDir = entry.kind === 'directory' ? entry.path : dirname(entry.path);
    const isDirectory = entry.kind === 'directory';
    const isExpanded = isDirectory && expandedRef.current.has(entry.path);
    const items: ContextMenuItem[] = [
      isDirectory && openDirectory
        ? {
            label: '打开',
            icon: <FolderOpen size={15} />,
            onClick: openDirectory,
          }
        : isDirectory
        ? {
            label: isExpanded ? '折叠文件夹' : '展开文件夹',
            icon: isExpanded ? <ChevronDown size={15} /> : <ChevronRight size={15} />,
            onClick: () => void toggleDirectory(entry.path),
          }
        : {
            label: '打开',
            icon: <FileKindIcon name={entry.name} />,
            onClick: () => void openFile(entry.path, entry.handle as FileSystemFileHandle),
          },
      {
        label: '新建文件',
        icon: <FilePlus2 size={15} />,
        onClick: () => openNewFilePrompt(targetDir),
      },
      {
        label: '新建文件夹',
        icon: <FolderPlus size={15} />,
        onClick: () => openNewFolderPrompt(targetDir),
      },
    ];
    if (isDirectory && clipboard) {
      items.push({
        label: clipboard.mode === 'copy' ? '粘贴到此文件夹' : '移动到此文件夹',
        icon: <ClipboardPaste size={15} />,
        onClick: () => void pasteInto(entry.path),
      });
    }
    items.push(
      { label: '', },
      {
        label: '重命名',
        icon: <Pencil size={15} />,
        onClick: () => openRenamePrompt(entry),
      },
      {
        label: '创建副本',
        icon: <Copy size={15} />,
        onClick: () => void duplicateWithRefresh(entry),
      },
      {
        label: '复制到内部剪贴板',
        icon: <Copy size={15} />,
        onClick: () => copyToInternalClipboard('copy', entry),
      },
      {
        label: '剪切',
        icon: <Scissors size={15} />,
        onClick: () => copyToInternalClipboard('move', entry),
      },
      {
        label: '复制相对路径',
        icon: <span className="menu-path-icon">/</span>,
        onClick: () => void copyPath(entry.path),
      },
    );
    if (!isDirectory) {
      items.push({
        label: '下载副本',
        icon: <Download size={15} />,
        onClick: () => void downloadEntry(entry),
      });
    }
    items.push(
      { label: '', },
      {
        label: '刷新目录',
        icon: <RefreshCw size={15} />,
        onClick: () => void refreshTree(),
      },
      {
        label: '删除',
        icon: <Trash2 size={15} />,
        danger: true,
        onClick: () => void deleteWithConfirm(entry),
      },
    );
    setContextMenu({ x: event.clientX, y: event.clientY, items });
  }

  function openRootContext(event: ReactMouseEvent): void {
    event.preventDefault();
    const items: ContextMenuItem[] = [
      { label: '新建文件', icon: <FilePlus2 size={15} />, onClick: () => openNewFilePrompt('') },
      { label: '新建文件夹', icon: <FolderPlus size={15} />, onClick: () => openNewFolderPrompt('') },
    ];
    if (clipboard) {
      items.push({
        label: clipboard.mode === 'copy' ? '粘贴到工作区根目录' : '移动到工作区根目录',
        icon: <ClipboardPaste size={15} />,
        onClick: () => void pasteInto(''),
      });
    }
    items.push(
      { label: '' },
      { label: '刷新目录', icon: <RefreshCw size={15} />, onClick: () => void refreshTree() },
      { label: '全部折叠', icon: <ChevronDown size={15} />, onClick: collapseTree },
    );
    setContextMenu({ x: event.clientX, y: event.clientY, items });
  }

  async function importDropIntoNewTab(handles: FileSystemHandle[]): Promise<void> {
    setBusy('正在准备新标签页…');
    try {
      if (handles.length === 1 && handles[0].kind === 'directory') {
        const directory = handles[0] as FileSystemDirectoryHandle;
        setBusy(`正在授权并打开原文件夹“${directory.name}”…`);
        let permission = await queryWorkspacePermission(directory);
        if (permission !== 'granted') {
          const granted = await requestWorkspacePermission(directory);
          if (!granted) {
            notify('浏览器没有授予该文件夹的读写权限，无法作为可编辑工作区打开。可改用“覆盖工作区”或系统选择框重新授权。', 'error');
            return;
          }
        }
        const record = await saveWorkspaceRecord(directory);
        await chrome.tabs.create({
          url: `${chrome.runtime.getURL('app.html')}?openWorkspace=${encodeURIComponent(record.id)}`,
          active: true,
        });
        notify(`已在新标签页打开原文件夹：${record.name}（可直接修改）`, 'success');
        return;
      }
      const top = handles.filter((handle) => handle.kind === 'file' || handle.kind === 'directory');
      if (top.length === 0) throw new Error('拖放没有提供文件或文件夹句柄');
      setBusy('正在建立文件索引（不复制文件）…');
      const record = await saveIndexWorkspace(
        top,
        top.length === 1 ? top[0].name : `${top.length} 项`,
        top.length === 1 && top[0].kind === 'file' ? top[0].name : null,
      );
      await chrome.tabs.create({
        url: `${chrome.runtime.getURL('app.html')}?indexWorkspace=${encodeURIComponent(record.id)}`,
        active: true,
      });
      notify('已在新标签页打开文件索引（不复制文件；打开时才读取原文件）', 'success');
    } catch (reason) {
      notify(`无法在新标签页打开：${describeFsError(reason)}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function importDropIntoCurrentDirectory(handles: FileSystemHandle[]): Promise<void> {
    const target = workspaceRef.current;
    if (!target) {
      notify('请先打开一个工作区，再把文件拖到文件资源管理器。', 'error');
      return;
    }
    const destinationPath = explorerDirRef.current;
    setBusy(destinationPath ? `正在复制到 /${destinationPath}…` : '正在复制到工作区根目录…');
    try {
      const destDir = await getDirectoryAt(target.handle, destinationPath);
      const summary = await copyDropHandlesIntoDirectory(handles, destDir);
      if (workspaceRef.current?.id === target.id) await refreshWithPath(destinationPath);
      notify(
        `已复制 ${summary.copied} 项到${destinationPath ? ` /${destinationPath}` : '工作区根目录'}${
          summary.renamed ? `；${summary.renamed} 项同名，已自动另存为副本` : ''
        }`,
        'success',
      );
    } catch (reason) {
      notify(`复制到当前文件夹失败：${describeFsError(reason)}`, 'error');
    } finally {
      setBusy(null);
    }
  }

  async function handleDrop(event: DragEvent, zone: DropZone): Promise<void> {
    const items = Array.from(event.dataTransfer?.items ?? []);
    const pending: Array<Promise<FileSystemHandle | null>> = [];
    for (const item of items) {
      if (item.kind !== 'file') continue;
      const getter = (item as DataTransferItem & {
        getAsFileSystemHandle?: () => Promise<FileSystemHandle | null>;
      }).getAsFileSystemHandle;
      if (typeof getter === 'function') pending.push(getter.call(item));
    }
    if (pending.length === 0) {
      notify('当前拖放没有提供文件系统句柄。请使用“打开文件夹”按钮（需要较新的 Edge）。', 'error');
      return;
    }
    let handles: Array<FileSystemHandle | null>;
    try {
      handles = await Promise.all(pending);
    } catch (reason) {
      notify(`无法读取拖入的项目：${describeFsError(reason)}`, 'error');
      return;
    }
    const validHandles = handles.filter((handle): handle is FileSystemHandle => handle !== null);
    if (validHandles.length === 0) {
      notify('当前拖放没有提供可读取的文件或文件夹句柄。', 'error');
      return;
    }
    if (zone === 'newTab') {
      await importDropIntoNewTab(validHandles);
      return;
    }
    if (zone === 'import') {
      await importDropIntoCurrentDirectory(validHandles);
      return;
    }
    const directories = validHandles.filter(
      (handle): handle is FileSystemDirectoryHandle => handle.kind === 'directory',
    );
    if (directories.length === 0) {
      notify(
        zone === 'replace'
          ? '“覆盖工作区”需要拖入文件夹；单个文件可拖到“打开新标签页”或“文件资源管理器”区域。'
          : '请拖入一个文件夹（不是单个文件）。要打开文件，请先打开它所在的文件夹，或把文件拖到其他拖放区域。',
        'info',
      );
      return;
    }
    if (directories.length > 1) notify('一次只能打开一个工作区，已使用第一个拖入的文件夹。', 'info');
    const directory = directories[0];
    if (!(await confirmLeaveWorkspace(`拖入的文件夹“${directory.name}”`))) return;
    setBusy(`正在打开拖入的文件夹“${directory.name}”…`);
    try {
      let permission = await queryWorkspacePermission(directory);
      if (permission !== 'granted') {
        const granted = await requestWorkspacePermission(directory);
        if (!granted) {
          notify('浏览器没有授予拖入文件夹的读写权限。可改用“打开文件夹”按钮重新授权。', 'error');
          return;
        }
      }
      const record = await saveWorkspaceRecord(directory);
      await adoptWorkspace({ id: record.id, name: record.name, kind: 'local', handle: directory });
      notify(`已打开工作区：${record.name}`, 'success');
    } catch (reason) {
      notify(describeFsError(reason), 'error');
    } finally {
      setBusy(null);
    }
  }
  dropHandlerRef.current = (event, zone) => {
    void handleDrop(event, zone);
  };

  async function saveSettingsFromDialog(next: Settings): Promise<Settings> {
    const saved = await saveSettings(next);
    setSettings(saved);
    notify('设置已保存并立即生效', 'success');
    // Saving must never wait for content-script registration or injection into
    // arbitrary (possibly sleeping/hung) tabs. Apply the drop-script toggle in
    // the background; registration itself is a quick browser API call.
    void syncDropScripts(saved.browserFileDrop, saved.browserFileDrop)
      .then((active) => {
        if (saved.browserFileDrop && !active) {
          notify('网页拖放脚本注册失败；请检查扩展的网站访问权限后重新加载扩展。', 'error');
        }
      })
      .catch((reason) => {
        notify(`网页拖放脚本同步失败：${reason instanceof Error ? reason.message : String(reason)}`, 'error');
      });
    return saved;
  }

  const recentProps = {
    recent,
    onOpenLocal: () => {
      setChooserOpen(false);
      void openLocalFolder();
    },
    onOpenDemo: () => {
      setChooserOpen(false);
      void openDemo();
    },
    onReconnect: (record: WorkspaceRecord) => {
      setChooserOpen(false);
      void reconnectRecent(record);
    },
    onRemoveRecent: (record: WorkspaceRecord) => void removeRecent(record),
  };
  const statusDirtyCount = tabs.filter((tab) => tab.dirty).length;

  return (
    <div className="app-root">
      <header className="topbar">
        <div className="brand">
          <img className="brand-icon" src={chrome.runtime.getURL('icons/icon-48.png')} alt="" />
          <div className="brand-copy">
            <span className="brand-name">Folio Desk</span>
            <span className="brand-tag">LOCAL WORKSPACE · v{appVersion}</span>
          </div>
        </div>
        <div className="topbar-context">
          <span className="topbar-path">
            {workspace ? (
              <>
                <span className="topbar-pill">
                  {workspace.kind === 'demo'
                    ? '示例'
                    : workspace.kind === 'import'
                      ? '拖放副本'
                      : workspace.kind === 'index'
                        ? '文件索引'
                        : '本机'}
                </span>
                <span>{workspace.name}</span>
                {showExplorer ? (
                  <><span className="topbar-slash">/</span><span className="topbar-file">文件资源管理器</span></>
                ) : activeTab && (
                  <><span className="topbar-slash">/</span><span className="topbar-file">{activeTab.path}</span></>
                )}
              </>
            ) : (
              <span>一个标签页，整理你的本机文件</span>
            )}
          </span>
        </div>
        <div className="topbar-actions">
          {workspace && !showExplorer && (
            <button className="btn btn-outline btn-sm topbar-explorer" title="打开独占全屏文件资源管理器" onClick={() => setExplorerMode(true)}>
              <FolderTree size={15} /> 资源管理器
            </button>
          )}
          <button className="btn btn-outline btn-sm topbar-open" onClick={() => void openLocalFolder()}>
            <FolderOpen size={15} /> 打开文件夹
          </button>
          <button className="icon-btn topbar-settings" title="设置" aria-label="设置" onClick={() => setSettingsOpen(true)}>
            <SettingsIcon size={18} />
          </button>
        </div>
      </header>

      <div className={`app-main ${showExplorer ? 'is-full-explorer' : ''}`}>
        {!showExplorer && (
          <Explorer
            workspace={workspace}
            childrenByPath={childrenByPath}
            expanded={expanded}
            activePath={activeTab?.path ?? null}
            onOpenFile={(entry) => void openFile(entry.path, entry.handle as FileSystemFileHandle)}
            onToggleDirectory={(path) => void toggleDirectory(path)}
            onEntryContextMenu={(event, entry) => void openContext(entry, event)}
            onRootContextMenu={openRootContext}
            onNewFile={() => openNewFilePrompt('')}
            onNewFolder={() => openNewFolderPrompt('')}
            onRefresh={() => void refreshTree()}
            onCollapseAll={collapseTree}
            onOpenChooser={() => setChooserOpen(true)}
          />
        )}

        <main className="workspace-main">
          {showExplorer ? (
            <ExplorerView
              key={workspace!.id}
              workspace={workspace!}
              revision={fsRevision}
              hasOpenTabs={tabs.length > 0}
              clipboard={clipboard ? { mode: clipboard.mode, path: clipboard.path } : null}
              onOpenFile={(path, handle) => { void openFile(path, handle); }}
              onReturnToEditor={() => setExplorerMode(false)}
              onOpenChooser={() => setChooserOpen(true)}
              onNewFile={(directory) => openNewFilePrompt(directory)}
              onNewFolder={(directory) => openNewFolderPrompt(directory)}
              onRename={(entry) => openRenamePrompt(entry)}
              onDuplicate={(entry) => void duplicateWithRefresh(entry)}
              onDownload={(entry) => void downloadEntry(entry)}
              onCopyPath={(path) => void copyPath(path)}
              onClipboard={(mode, entry) => copyToInternalClipboard(mode, entry)}
              onPaste={(directory) => void pasteInto(directory)}
              onDelete={(entries) => void deleteEntriesWithConfirm(entries)}
              onRefresh={() => void refreshTree()}
              onEntryContextMenu={(event, entry, openDirectory) => void openContext(entry, event, openDirectory)}
              onDirectoryChange={setExplorerDirValue}
            />
          ) : (
            <>
          {tabs.length > 0 && (
            <div className="tabbar" role="tablist" aria-label="打开的文件">
              <div className="tabs-scroll">
                {tabs.map((tab) => (
                  <div
                    key={tab.id}
                    className={`tab ${tab.id === activeTabId ? 'is-active' : ''}`}
                    title="中键点击关闭标签页"
                    onMouseDown={(event) => {
                      if (event.button === 1) {
                        event.preventDefault();
                        void requestCloseTab(tab.id);
                      }
                    }}
                    onAuxClick={(event) => {
                      if (event.button === 1) event.preventDefault();
                    }}
                  >
                    <button
                      role="tab"
                      aria-selected={tab.id === activeTabId}
                      className="tab-main"
                      title={tab.path}
                      onClick={() => setActiveTabValue(tab.id)}
                    >
                      <FileKindIcon name={tab.name} size={15} />
                      <span className="tab-name">{tab.name}</span>
                      {tab.dirty && <span className="tab-dirty" title="未保存" />}
                    </button>
                    <button
                      className="tab-close"
                      title="关闭标签页"
                      aria-label={`关闭 ${tab.name}`}
                      onClick={(event) => {
                        event.stopPropagation();
                        void requestCloseTab(tab.id);
                      }}
                    >
                      <X size={14} />
                    </button>
                  </div>
                ))}
              </div>
              <span className="tabbar-count">{tabs.length} 个标签</span>
            </div>
          )}

          {activeTab ? (
            <>
              <div className="file-toolbar">
                <div className="file-identity">
                  <span className="file-identity-icon"><FileKindIcon name={activeTab.name} size={19} /></span>
                  <div className="file-title-block">
                    <div className="file-title">
                      <span>{activeTab.name}</span>
                      {activeTab.dirty && <span className="dirty-badge" title="有未保存的修改">未保存</span>}
                    </div>
                    <div className="file-subtitle">
                      /{activeTab.path}
                      <span>·</span>{describeKind(activeTab.kind)}
                      <span>·</span>{formatBytes(activeTab.size)}
                    </div>
                  </div>
                </div>
                <div className="file-toolbar-actions">
                  {canToggleMode(activeTab.kind) && (
                    <div className="segmented" role="group" aria-label="查看模式">
                      {(['read', 'edit'] as ViewMode[]).map((mode) => (
                        <button
                          key={mode}
                          className={activeTab.mode === mode ? 'is-active' : ''}
                          aria-pressed={activeTab.mode === mode}
                          onClick={() => changeMode(activeTab.id, mode)}
                        >
                          {modeLabels(activeTab.kind)[mode]}
                        </button>
                      ))}
                    </div>
                  )}
                  <button className="icon-btn" title="下载副本" aria-label="下载副本" onClick={() => void downloadTab(activeTab)}>
                    <Download size={17} />
                  </button>
                  <button
                    className={`btn btn-primary btn-sm save-btn ${activeTab.dirty ? '' : 'is-clean'}`}
                    title="保存 (Ctrl+S)"
                    disabled={!activeTab.dirty}
                    onClick={() => void saveTab(activeTab.id)}
                  >
                    <Save size={15} /> {activeTab.dirty ? '保存' : '已保存'}
                  </button>
                </div>
              </div>
              <div className="viewer-area">
                <ViewerHost
                  tab={activeTab}
                  workspaceHandle={workspace!.handle}
                  settings={settings}
                  resolvedTheme={resolvedTheme}
                  onTextChange={(value) => updateTabText(activeTab.id, value)}
                  onDraftChange={(draft, dirty) => updateTabDraft(activeTab.id, draft, dirty)}
                  onOpenLink={(path) => { void openFile(path); }}
                  onNotify={notify}
                />
              </div>
            </>
          ) : (
            <div className="welcome-scroll">
              <WorkspaceStart variant="welcome" {...recentProps} />
            </div>
          )}
            </>
          )}
        </main>
      </div>

      <footer className="statusbar">
        <div className="status-left">
          <span className="status-pill"><span className="local-dot" /> 本机处理</span>
          <span className="status-item">{workspace ? workspace.name : '尚未打开工作区'}</span>
          {activeTab && !showExplorer && <span className="status-item">/{activeTab.path}</span>}
        </div>
        <div className="status-right">
          {statusDirtyCount > 0 && <span className="status-unsaved"><AlertTriangle size={13} /> {statusDirtyCount} 个未保存</span>}
          <span className="status-item status-muted">{settingsReady ? '设置已加载' : '正在读取设置…'} · 无上传</span>
          <span className="status-version">v{appVersion}</span>
          <button className="status-settings" onClick={() => setSettingsOpen(true)}>设置</button>
        </div>
      </footer>

      {dragOver && (
        <div className={`drop-overlay ${workspace ? 'has-zones' : ''}`}>
          {workspace ? (
            <div className="drop-zone-grid">
              <div
                data-drop-zone="replace"
                className={`drop-zone ${hoverDropZone === 'replace' ? 'is-hover' : ''}`}
              >
                <span className="drop-zone-icon"><FolderDown size={30} /></span>
                <span className="drop-zone-kicker">Workspace</span>
                <strong>覆盖工作区</strong>
                <span className="drop-zone-desc">拖入文件夹：作为工作区打开并替换当前工作区</span>
                <span className="drop-zone-note">直接编辑原文件夹 · 有未保存修改会先确认</span>
              </div>
              <div
                data-drop-zone="newTab"
                className={`drop-zone ${hoverDropZone === 'newTab' ? 'is-hover' : ''}`}
              >
                <span className="drop-zone-icon"><FolderPlus size={30} /></span>
                <span className="drop-zone-kicker">New tab</span>
                <strong>打开新标签页</strong>
                <span className="drop-zone-desc">拖入文件夹：新标签页直接编辑原文件夹；拖入文件/多项：建立文件索引，不复制，打开时才读取原文件</span>
                <span className="drop-zone-note">不复制任何文件 · 仅索引句柄</span>
              </div>
              <div
                data-drop-zone="import"
                className={`drop-zone ${hoverDropZone === 'import' ? 'is-hover' : ''}`}
              >
                <span className="drop-zone-icon"><FolderOpen size={30} /></span>
                <span className="drop-zone-kicker">Explorer</span>
                <strong>文件资源管理器</strong>
                <span className="drop-zone-desc">
                  复制到当前文件夹：{explorerDir ? `/${explorerDir}` : '工作区根目录'}
                </span>
                <span className="drop-zone-note">同名自动另存副本 · 不覆盖现有文件</span>
              </div>
            </div>
          ) : (
            <div className="drop-card">
              <span className="drop-icon"><FolderDown size={46} /></span>
              <strong>释放以打开文件夹</strong>
              <span>文件只会在本机浏览器中处理，不会上传</span>
            </div>
          )}
        </div>
      )}
      {busy && (
        <div className="busy-indicator" role="status">
          <span className="spinner" /> {busy}
        </div>
      )}
      <Toasts toasts={toasts} onDismiss={(id) => setToasts((current) => current.filter((toast) => toast.id !== id))} />
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          items={contextMenu.items}
          onClose={() => setContextMenu(null)}
        />
      )}
      {settingsOpen && (
        <SettingsDialog
          settings={settings}
          onClose={() => setSettingsOpen(false)}
          onSave={saveSettingsFromDialog}
        />
      )}
      {chooserOpen && (
        <Modal title="工作区" size="lg" onClose={() => setChooserOpen(false)}>
          <WorkspaceStart variant="chooser" {...recentProps} />
        </Modal>
      )}
      {prompt && <PromptDialog state={prompt} onClosed={() => setPrompt(null)} />}
      {choice && <ChoiceDialog state={choice} onClosed={() => setChoice(null)} />}
      {confirm && <ConfirmDialog state={confirm} onClosed={() => setConfirm(null)} />}
    </div>
  );
}
