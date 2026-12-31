import { useEffect, useId, useState, type ReactNode } from 'react';
import {
  Code2,
  Cpu,
  DatabaseBackup,
  Eye,
  Monitor,
  Moon,
  Palette,
  Rocket,
  RotateCcw,
  Save,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
} from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  normalizeSettings,
  type Accent,
  type Settings,
} from '../../shared/settings';
import { hasDropHostAccess, requestDropHostAccess, revokeDropHostAccess } from '../../shared/dropAccess';
import Modal from '../components/Modal';

interface Props {
  settings: Settings;
  onClose: () => void;
  onSave: (settings: Settings) => Promise<Settings | void>;
}

type SectionId = 'startup' | 'appearance' | 'editor' | 'render' | 'companion' | 'safety';

const SECTIONS: Array<{ id: SectionId; label: string; icon: ReactNode }> = [
  { id: 'startup', label: '启动', icon: <Rocket size={16} /> },
  { id: 'appearance', label: '外观', icon: <Palette size={16} /> },
  { id: 'editor', label: '编辑器', icon: <Code2 size={16} /> },
  { id: 'render', label: '渲染与媒体', icon: <Eye size={16} /> },
  { id: 'companion', label: 'Notebook 内核', icon: <Cpu size={16} /> },
  { id: 'safety', label: '安全与交互', icon: <ShieldCheck size={16} /> },
];

function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  description?: string;
  disabled?: boolean;
}) {
  return (
    <label className={`setting-toggle ${disabled ? 'is-disabled' : ''}`}>
      <span className="setting-toggle-text">
        <span className="setting-label">{label}</span>
        {description && <span className="setting-desc">{description}</span>}
      </span>
      <input
        type="checkbox"
        className="switch-input"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="switch-track" aria-hidden="true"><span className="switch-thumb" /></span>
    </label>
  );
}

function ChoiceGroup<T extends string | number>({
  value,
  options,
  onChange,
  label,
}: {
  value: T;
  options: Array<{ value: T; label: ReactNode; title?: string }>;
  onChange: (value: T) => void;
  label: string;
}) {
  return (
    <div className="choice-group" role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          title={option.title}
          aria-pressed={value === option.value}
          className={`choice-pill ${value === option.value ? 'is-active' : ''}`}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

export default function SettingsDialog({ settings, onClose, onSave }: Props) {
  // Draft copy: nothing here touches chrome.storage or workspace files until Save.
  const [draft, setDraft] = useState<Settings>({ ...settings });
  const [section, setSection] = useState<SectionId>('startup');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [dropAccessGranted, setDropAccessGranted] = useState<boolean | null>(null);
  const [dropAccessRequesting, setDropAccessRequesting] = useState(false);
  const [dropAccessMessage, setDropAccessMessage] = useState('');
  const inputId = useId();
  const dirty = JSON.stringify(draft) !== JSON.stringify(settings);
  const changedCount = (Object.keys(DEFAULT_SETTINGS) as Array<keyof Settings>).filter(
    (key) => draft[key] !== settings[key],
  ).length;

  function update<K extends keyof Settings>(key: K, value: Settings[K]): void {
    setDraft((current) => ({ ...current, [key]: value }));
    setError('');
  }

  useEffect(() => {
    let alive = true;
    void hasDropHostAccess().then((granted) => {
      if (alive) setDropAccessGranted(granted);
    });
    return () => {
      alive = false;
    };
  }, []);

  async function authorizeDropAccess(): Promise<void> {
    if (dropAccessRequesting) return;
    setDropAccessRequesting(true);
    setDropAccessMessage('请查看 Edge 弹出的权限提示（通常在地址栏下方/工具栏附近），并点击“允许”。');
    try {
      const granted = await requestDropHostAccess(30_000);
      setDropAccessGranted(granted);
      if (granted) {
        setError('');
        setDropAccessMessage('已授权。现在点击“保存设置”即可启用网页拖放。');
      } else {
        setDropAccessMessage('未收到授权。请在 Edge 的权限提示中点击“允许”；若看不到提示，请检查浏览器界面后重试。');
      }
    } finally {
      setDropAccessRequesting(false);
    }
  }

  async function closeDialog(): Promise<void> {
    if (busy || dropAccessRequesting) return;
    // Granting permission before Save is only a prerequisite. If the user
    // cancels (original setting still off), do not leave broad host access on.
    if (!settings.browserFileDrop) {
      try {
        if (await hasDropHostAccess()) await revokeDropHostAccess();
      } catch {
        // Closing must still succeed even if the browser refuses revocation.
      }
    }
    onClose();
  }

  async function save(): Promise<void> {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await onSave(normalizeSettings(draft));
      onClose();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : '保存设置失败');
      setBusy(false);
    }
  }

  return (
    <Modal
      title="设置"
      size="lg"
      onClose={() => {
        void closeDialog();
      }}
      busy={busy || dropAccessRequesting}
      footer={
        <div className="settings-footer">
          <span className="settings-draft-state">
            {dirty ? `草稿有 ${changedCount} 项修改，尚未保存` : '当前未修改任何设置'}
          </span>
          <div className="settings-footer-actions">
            <button className="btn btn-ghost" onClick={() => void closeDialog()} disabled={busy || dropAccessRequesting}>取消</button>
            <button className="btn btn-primary" onClick={() => void save()} disabled={busy || dropAccessRequesting}>
              <Save size={15} /> {busy ? '正在保存…' : '保存设置'}
            </button>
          </div>
        </div>
      }
    >
      <div className="settings-layout">
        <nav className="settings-nav" aria-label="设置分类">
          {SECTIONS.map((item) => (
            <button
              key={item.id}
              className={`settings-nav-item ${section === item.id ? 'is-active' : ''}`}
              onClick={() => setSection(item.id)}
            >
              {item.icon}<span>{item.label}</span>
            </button>
          ))}
          <div className="settings-nav-note">
            <SlidersHorizontal size={15} />
            <span>只有点击“保存设置”才会写入。关闭、取消或按 Esc 都不会生效，也不会修改工作区文件。</span>
          </div>
        </nav>
        <div className="settings-content">
          {section === 'startup' && (
            <div className="settings-section">
              <h3><Rocket size={17} /> 启动</h3>
              <p className="settings-intro">扩展的 Service Worker 很轻量，由浏览器按需唤醒，不依赖固定端口或后台 HTTP 服务。</p>
              <Toggle
                label="浏览器启动时自动打开 Folio Desk"
                description="由 chrome.runtime.onStartup 触发；已有工作台标签时不会重复创建，而是聚焦它。"
                checked={draft.autoOpenOnStartup}
                onChange={(value) => update('autoOpenOnStartup', value)}
              />
              <Toggle
                label="启动时尝试恢复上次工作区"
                description="示例工作区可直接恢复；本机文件夹若能确认已有读写权限则自动打开；若浏览器要求重新授权，会要你手动点击，无法绕过。"
                checked={draft.restoreLastWorkspace}
                onChange={(value) => update('restoreLastWorkspace', value)}
              />
            </div>
          )}
          {section === 'appearance' && (
            <div className="settings-section">
              <h3><Palette size={17} /> 外观与编辑器排版</h3>
              <div className="setting-row">
                <div><div className="setting-label">主题</div><div className="setting-desc">跟随系统时会即时响应系统明暗变化。</div></div>
                <ChoiceGroup
                  label="主题"
                  value={draft.theme}
                  onChange={(value) => update('theme', value)}
                  options={[
                    { value: 'system', label: <><Monitor size={14} /> 系统</> },
                    { value: 'light', label: <><Sun size={14} /> 浅色</> },
                    { value: 'dark', label: <><Moon size={14} /> 深色</> },
                  ]}
                />
              </div>
              <div className="setting-row">
                <div><div className="setting-label">强调色</div><div className="setting-desc">用于按钮、选中状态与链接。</div></div>
                <div className="accent-choices" role="group" aria-label="强调色">
                  {(['ink', 'teal', 'amber', 'rose'] as Accent[]).map((accent) => (
                    <button
                      key={accent}
                      className={`accent-swatch accent-${accent} ${draft.accent === accent ? 'is-active' : ''}`}
                      aria-label={`强调色 ${accent}`}
                      aria-pressed={draft.accent === accent}
                      onClick={() => update('accent', accent)}
                    ><span /></button>
                  ))}
                </div>
              </div>
              <div className="setting-row">
                <label htmlFor={`${inputId}-font`} className="setting-label">
                  编辑器字号：<strong>{draft.editorFontSize}px</strong>
                  <div className="setting-desc">只影响编辑器，不改变浏览器网页缩放。</div>
                </label>
                <input
                  id={`${inputId}-font`}
                  type="range"
                  min={11}
                  max={24}
                  step={1}
                  value={draft.editorFontSize}
                  onChange={(event) => update('editorFontSize', Number(event.target.value))}
                />
              </div>
              <div className="setting-row">
                <div><div className="setting-label">缩进宽度</div><div className="setting-desc">Tab 键与自动缩进按空格数计算。</div></div>
                <ChoiceGroup
                  label="缩进宽度"
                  value={draft.tabSize}
                  onChange={(value) => update('tabSize', value as Settings['tabSize'])}
                  options={[
                    { value: 2, label: '2 空格' },
                    { value: 4, label: '4 空格' },
                    { value: 8, label: '8 空格' },
                  ]}
                />
              </div>
              <Toggle label="自动换行" description="长代码行在编辑器宽度内折行。" checked={draft.wordWrap} onChange={(value) => update('wordWrap', value)} />
              <Toggle label="显示行号" checked={draft.lineNumbers} onChange={(value) => update('lineNumbers', value)} />
              <Toggle label="高亮当前行" checked={draft.highlightActiveLine} onChange={(value) => update('highlightActiveLine', value)} />
            </div>
          )}
          {section === 'editor' && (
            <div className="settings-section">
              <h3><Code2 size={17} /> 编辑器</h3>
              <Toggle
                label="括号 / 引号自动闭合"
                description="同时启用语言包提供的自动补全提示；可用 Esc 关闭提示。"
                checked={draft.closeBrackets}
                onChange={(value) => update('closeBrackets', value)}
              />
              <Toggle
                label="空闲时自动保存"
                description="仅对文本、代码、Markdown、HTML、SVG 生效，停止输入约 1.2 秒后写回原文件。Office 文档仍需手动保存。"
                checked={draft.autoSave}
                onChange={(value) => update('autoSave', value)}
              />
              <div className="settings-tip">
                语法高亮、缩进、括号匹配、搜索和撤销/重做始终可用；语言包按文件扩展名动态加载。输入 `Ctrl+S` 可随时保存。
              </div>
            </div>
          )}
          {section === 'render' && (
            <div className="settings-section">
              <h3><Eye size={17} /> 渲染与媒体</h3>
              <Toggle label="Markdown：单个换行转为换行" description="模仿 GFM 的硬换行行为；关闭则使用标准 CommonMark 规则。" checked={draft.markdownBreaks} onChange={(value) => update('markdownBreaks', value)} />
              <Toggle label="Markdown：允许原始 HTML（经消毒）" description="由 Rust 端 ammonia 白名单清洗后输出；脚本、事件处理器和 javascript: 链接始终被移除。" checked={draft.markdownRawHtml} onChange={(value) => update('markdownRawHtml', value)} />
              <Toggle label="Markdown：代码块语法高亮" description="仅在文档包含带语言标注的代码围栏时加载 highlight.js。" checked={draft.markdownHighlight} onChange={(value) => update('markdownHighlight', value)} />
              <Toggle label="HTML：允许预览运行脚本" description="默认关闭。开启时预览在 Manifest V3 sandbox 页面中运行：独立 opaque origin，没有扩展 API 权限，但仍可执行该 HTML 的脚本。" checked={draft.htmlScripts} onChange={(value) => update('htmlScripts', value)} />
              <Toggle label="视频 / 音频自动播放" description="受浏览器自动播放策略限制；默认关闭，点击播放更可靠。" checked={draft.videoAutoplay} onChange={(value) => update('videoAutoplay', value)} />
            </div>
          )}
          {section === 'companion' && (
            <div className="settings-section">
              <h3><Cpu size={17} /> Notebook 与本地 Companion</h3>
              <p className="settings-intro">
                Folio Desk 可以离线阅读 <code>.ipynb</code>。要运行代码单元，需要一个可选的本地伴随程序
                <code> companion/folio-companion.exe</code>：它仅监听回环地址，并用安全 Rust 提供小型 HTTP API，
                再启动本机 Python 中的真实 IPython 内核。浏览器插件只调用这个固定 API，不需要常驻端口服务。
              </p>
              <Toggle
                label="打开 Notebook 时自动启动 IPython 内核"
                description="开启后打开 .ipynb 会请求 Companion 启动 ipykernel；Companion 未运行时仅显示离线阅读与连接提示，不会影响阅读。"
                checked={draft.notebookAutoStartKernel}
                onChange={(value) => update('notebookAutoStartKernel', value)}
              />
              <div className="setting-row">
                <label htmlFor={`${inputId}-companion-port`} className="setting-label">
                  Companion 端口
                  <div className="setting-desc">
                    默认 17321，需与 <code>companion/config.json</code> 中的 <code>listen</code> 保持一致。
                    修改后请同时更新两侧配置。
                  </div>
                </label>
                <input
                  id={`${inputId}-companion-port`}
                  className="companion-port-input"
                  type="number"
                  min={1024}
                  max={65535}
                  value={draft.companionPort}
                  onChange={(event) => update('companionPort', Number(event.target.value) || 17321)}
                />
              </div>
              <div className="settings-tip">
                <Cpu size={15} />
                <span>
                  使用方式：双击运行 <code>companion/folio-companion.exe</code>（保持窗口开启），重新打开 Notebook；
                  插件会先请求 <code>/api/kernel/start</code>，随后在运行代码单元时调用 <code>/api/kernel/execute</code>。
                  Companion 与 Notebook 的“关闭内核”按钮均可释放内核进程。它不会自动执行未点击的代码。
                </span>
              </div>
              <div className="settings-tip">
                <ShieldCheck size={15} />
                <span>
                  Companion 仅接受来自本 Folio Desk 扩展 ID 的请求并只监听 <code>127.0.0.1</code>；
                  不开放远程访问。Python/内核工作目录由 <code>companion/config.json</code> 中的
                  <code> python</code>、<code>workdir</code> 字段控制。
                </span>
              </div>
            </div>
          )}
          {section === 'safety' && (
            <div className="settings-section">
              <h3><ShieldCheck size={17} /> 安全与交互</h3>
              <Toggle
                label="在网页上拖入文件时用 Folio Desk 打开副本（推荐）"
                description="推荐经常把文件从系统资源管理器拖进浏览器查看时开启。把文件或文件夹拖到任意 http/https 网页并松开，会由 Folio Desk 接管并打开新标签页中的 OPFS 副本，代替浏览器默认打开/导航行为。原文件不会被修改。按住 Shift 可临时交给网页默认处理；浏览器内部页面、PDF 阅读器、file:// 与 iframe 内的拖放不在接管范围。"
                checked={draft.browserFileDrop}
                onChange={(value) => {
                  update('browserFileDrop', value);
                  setDropAccessMessage('');
                }}
                disabled={busy || dropAccessRequesting}
              />
              {draft.browserFileDrop && (
                <div className="setting-row drop-permission-row">
                  <div>
                    <div className="setting-label">网站访问权限</div>
                    <div className="setting-desc">
                      {dropAccessGranted === null && '正在检查当前授权…'}
                      {dropAccessGranted === true && '已授权访问 http/https 网站。保存设置后立即生效，已打开的网页也会被注入接管脚本。'}
                      {dropAccessGranted === false && '尚未授权。请先点击右侧按钮，在 Edge 弹出的提示中点击“允许”，再点击“保存设置”。'}
                      {dropAccessMessage && <span className="drop-permission-message">{dropAccessMessage}</span>}
                    </div>
                  </div>
                  {dropAccessGranted === false && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => void authorizeDropAccess()}
                      disabled={busy || dropAccessRequesting}
                    >
                      {dropAccessRequesting ? '等待浏览器确认…' : '授权访问网站…'}
                    </button>
                  )}
                  {dropAccessGranted === true && <span className="drop-permission-badge">已授权</span>}
                </div>
              )}
              <div className="settings-tip">
                <strong>拖放副本：</strong>导入的内容会复制到浏览器私有的 OPFS 工作区，标题栏显示“拖放副本”。对副本的重命名、修改和保存不会写回原文件，不同次导入也互不覆盖，避免和原工作区或其他标签页争用同一文件。
              </div>
              <Toggle label="删除前要求确认" description="关闭后右键删除会立即执行。文件系统 API 的删除不进回收站，强烈建议保持开启。" checked={draft.confirmDelete} onChange={(value) => update('confirmDelete', value)} />
              <div className="settings-tip settings-tip-warn">
                <strong>关于数据安全：</strong>所有文件都在本机处理，没有任何上传。项目没有遥测、账号或远程脚本。删除、重命名会直接作用于你授权的工作区文件夹，请先备份重要文件。
              </div>
              <div className="settings-reset-card">
                <div>
                  <strong>恢复默认值</strong>
                  <p>只会修改这份设置草稿；点击“取消”仍然不生效。若确定恢复，还需点击“保存设置”。</p>
                </div>
                <button
                  className="btn btn-ghost btn-sm"
                  onClick={() => setDraft({ ...DEFAULT_SETTINGS })}
                >
                  <RotateCcw size={14} /> 填入默认值
                </button>
              </div>
              <div className="settings-tip">
                <DatabaseBackup size={15} /> 设置保存在 chrome.storage.local 的独立记录中，不写入工作区内的文件；最近工作区句柄另存于 IndexedDB。
              </div>
            </div>
          )}
          {error && <div className="dialog-error settings-error">{error}</div>}
        </div>
      </div>
    </Modal>
  );
}
