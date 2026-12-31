import type { MouseEvent } from 'react';
import {
  ChevronDown,
  ChevronRight,
  ChevronsUpDown,
  FilePlus2,
  Folder,
  FolderKanban,
  FolderOpen,
  FolderPlus,
  ListCollapse,
  RefreshCw,
} from 'lucide-react';
import type { TreeEntry } from '../workspace/fs';
import type { WorkspaceState } from '../types';
import FileKindIcon from './FileKindIcon';

interface Props {
  workspace: WorkspaceState | null;
  childrenByPath: Record<string, TreeEntry[]>;
  expanded: Set<string>;
  activePath: string | null;
  onOpenFile: (entry: TreeEntry) => void;
  onToggleDirectory: (path: string) => void;
  onEntryContextMenu: (event: MouseEvent, entry: TreeEntry) => void;
  onRootContextMenu: (event: MouseEvent) => void;
  onNewFile: () => void;
  onNewFolder: () => void;
  onRefresh: () => void;
  onCollapseAll: () => void;
  onOpenChooser: () => void;
}

function TreeRows({
  entries,
  depth,
  expanded,
  childrenByPath,
  activePath,
  onOpenFile,
  onToggleDirectory,
  onEntryContextMenu,
}: {
  entries: TreeEntry[];
  depth: number;
  expanded: Set<string>;
  childrenByPath: Record<string, TreeEntry[]>;
  activePath: string | null;
  onOpenFile: Props['onOpenFile'];
  onToggleDirectory: Props['onToggleDirectory'];
  onEntryContextMenu: Props['onEntryContextMenu'];
}) {
  return (
    <>
      {entries.map((entry) => {
        const directory = entry.kind === 'directory';
        const isExpanded = directory && expanded.has(entry.path);
        const children = childrenByPath[entry.path];
        return (
          <div key={entry.path} role="none">
            <button
              role="treeitem"
              aria-expanded={directory ? isExpanded : undefined}
              aria-selected={!directory && activePath === entry.path}
              className={`tree-row ${!directory && activePath === entry.path ? 'is-active' : ''}`}
              style={{ paddingLeft: `${10 + depth * 14}px` }}
              title={entry.path}
              onClick={() => (directory ? onToggleDirectory(entry.path) : onOpenFile(entry))}
              onContextMenu={(event) => {
                event.preventDefault();
                event.stopPropagation();
                onEntryContextMenu(event, entry);
              }}
            >
              <span className="tree-chevron">
                {directory ? (isExpanded ? <ChevronDown size={14} /> : <ChevronRight size={14} />) : null}
              </span>
              {directory ? (
                isExpanded ? <FolderOpen size={16} className="kind-folder" /> : <Folder size={16} className="kind-folder" />
              ) : (
                <FileKindIcon name={entry.name} />
              )}
              <span className="tree-name">{entry.name}</span>
            </button>
            {directory && isExpanded && (
              <div role="group">
                {children === undefined ? (
                  <div className="tree-note" style={{ paddingLeft: `${36 + depth * 14}px` }}>正在读取…</div>
                ) : children.length === 0 ? (
                  <div className="tree-note" style={{ paddingLeft: `${36 + depth * 14}px` }}>空文件夹</div>
                ) : (
                  <TreeRows
                    entries={children}
                    depth={depth + 1}
                    expanded={expanded}
                    childrenByPath={childrenByPath}
                    activePath={activePath}
                    onOpenFile={onOpenFile}
                    onToggleDirectory={onToggleDirectory}
                    onEntryContextMenu={onEntryContextMenu}
                  />
                )}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

export default function Explorer({
  workspace,
  childrenByPath,
  expanded,
  activePath,
  onOpenFile,
  onToggleDirectory,
  onEntryContextMenu,
  onRootContextMenu,
  onNewFile,
  onNewFolder,
  onRefresh,
  onCollapseAll,
  onOpenChooser,
}: Props) {
  const rootEntries = childrenByPath[''] ?? [];
  return (
    <aside className="sidebar">
      <div className="sidebar-top">
        <button className="workspace-card" onClick={onOpenChooser} title="切换或打开工作区">
          <span className="workspace-mark"><FolderKanban size={18} /></span>
          <span className="workspace-meta">
            <span className="workspace-eyebrow">
              {workspace
                ? workspace.kind === 'demo'
                  ? '内置示例 · OPFS'
                  : workspace.kind === 'import'
                    ? '拖放导入 · OPFS 副本'
                    : workspace.kind === 'index'
                      ? '文件索引 · 原文件不复制'
                      : '本机文件夹'
                : '本地工作区'}
            </span>
            <span className="workspace-name">{workspace?.name ?? '选择工作区'}</span>
          </span>
          <ChevronsUpDown size={15} className="workspace-switch-icon" />
        </button>
      </div>

      {workspace ? (
        <>
          <div className="explorer-heading">
            <span>资源管理器</span>
            <div className="explorer-tools">
              <button className="icon-btn icon-btn-sm" title="新建文件" onClick={onNewFile}><FilePlus2 size={15} /></button>
              <button className="icon-btn icon-btn-sm" title="新建文件夹" onClick={onNewFolder}><FolderPlus size={15} /></button>
              <button className="icon-btn icon-btn-sm" title="刷新目录" onClick={onRefresh}><RefreshCw size={15} /></button>
              <button className="icon-btn icon-btn-sm" title="全部折叠" onClick={onCollapseAll}><ListCollapse size={15} /></button>
            </div>
          </div>
          <div
            className="tree-scroll"
            role="tree"
            aria-label="工作区文件树"
            onContextMenu={(event) => {
              if ((event.target as Element).closest('.tree-row')) return;
              event.preventDefault();
              onRootContextMenu(event);
            }}
          >
            {rootEntries.length === 0 ? (
              <div className="tree-empty">
                <FolderOpen size={24} />
                <span>这个文件夹是空的</span>
                <button className="link-btn" onClick={onNewFile}>新建一个文件</button>
              </div>
            ) : (
              <TreeRows
                entries={rootEntries}
                depth={0}
                expanded={expanded}
                childrenByPath={childrenByPath}
                activePath={activePath}
                onOpenFile={onOpenFile}
                onToggleDirectory={onToggleDirectory}
                onEntryContextMenu={onEntryContextMenu}
              />
            )}
          </div>
          <div className="sidebar-foot">
            <span className="local-dot" />
            <span>仅在本机处理，不上传任何文件</span>
          </div>
        </>
      ) : (
        <div className="sidebar-placeholder">
          <FolderKanban size={30} />
          <p>拖入或打开一个文件夹，开始浏览和编辑。</p>
          <button className="btn btn-primary btn-sm" onClick={onOpenChooser}>打开工作区</button>
        </div>
      )}
    </aside>
  );
}
