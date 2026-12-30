import {
  Clock3,
  FolderOpen,
  FolderPlus,
  HardDrive,
  ShieldCheck,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type { WorkspaceRecord } from '../workspace/recent';

interface Props {
  variant: 'welcome' | 'chooser';
  recent: WorkspaceRecord[];
  onOpenLocal: () => void;
  onOpenDemo: () => void;
  onReconnect: (record: WorkspaceRecord) => void;
  onRemoveRecent?: (record: WorkspaceRecord) => void;
}

export default function WorkspaceStart({
  variant,
  recent,
  onOpenLocal,
  onOpenDemo,
  onReconnect,
  onRemoveRecent,
}: Props) {
  return (
    <div className={`workspace-start workspace-start-${variant}`}>
      {variant === 'welcome' && (
        <div className="welcome-hero">
          <div className="welcome-badge"><Sparkles size={15} /> LOCAL-FIRST WORKSPACE</div>
          <h1>你的文件，<br /><span>在浏览器里展开。</span></h1>
          <p>
            Folio Desk 把资源管理器、代码编辑器、Markdown/HTML 阅读器和图片、媒体、Office 基础编辑器放进一个 Edge 标签页。
            文件留在本机，能力按需加载。
          </p>
        </div>
      )}
      <div className="workspace-actions-grid">
        <button className="workspace-action-card workspace-action-primary" onClick={onOpenLocal}>
          <span className="workspace-action-icon"><FolderOpen size={24} /></span>
          <span className="workspace-action-copy">
            <strong>打开本机文件夹</strong>
            <span>通过系统选择框授权读写；或直接把文件夹拖到本页面</span>
          </span>
          <span className="workspace-action-arrow">→</span>
        </button>
        <button className="workspace-action-card" onClick={onOpenDemo}>
          <span className="workspace-action-icon workspace-action-icon-soft"><Sparkles size={22} /></span>
          <span className="workspace-action-copy">
            <strong>进入示例工作区</strong>
            <span>内置 OPFS 虚拟文件夹：16 个示例文件（含 PDF 与 Notebook），不影响本机文件</span>
          </span>
          <span className="workspace-action-arrow">→</span>
        </button>
      </div>
      {variant === 'welcome' && (
        <div className="welcome-privacy">
          <ShieldCheck size={15} /> 不上传文件 · Notebook 内核可选 · 无遥测
        </div>
      )}

      <div className="recent-section">
        <div className="recent-heading">
          <span><Clock3 size={15} /> 最近工作区</span>
          <span className="recent-hint">文件夹访问权限由 Edge 管理</span>
        </div>
        {recent.length === 0 ? (
          <div className="recent-empty">
            <HardDrive size={20} />
            <span>还没有最近工作区。打开一个本机文件夹后，它会出现在这里。</span>
          </div>
        ) : (
          <div className="recent-list">
            {recent.map((record) => (
              <div key={record.id} className="recent-item">
                <button className="recent-main" onClick={() => onReconnect(record)} title="重新连接（如权限过期会请你确认）">
                  <span className="recent-icon"><FolderOpen size={18} /></span>
                  <span className="recent-meta">
                    <strong>{record.name}</strong>
                    <span>上次打开：{new Date(record.lastOpenedAt).toLocaleString('zh-CN', { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })}</span>
                  </span>
                  <span className="recent-reconnect">连接</span>
                </button>
                {onRemoveRecent && (
                  <button className="icon-btn recent-remove" title="仅从最近列表移除记录（不删除文件）" onClick={() => onRemoveRecent(record)}>
                    <Trash2 size={15} />
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
