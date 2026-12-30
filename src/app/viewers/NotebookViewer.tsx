import { useEffect, useRef, useState, type ReactNode } from 'react';
import { BookOpenText, CircleAlert, Cpu, Play, PlugZap, RotateCcw, Square } from 'lucide-react';
import type { Settings } from '../../shared/settings';
import { companionHealth, executeKernelCode, startKernel, stopKernel, type KernelOutput } from '../lib/companion';
import { highlightCodeBlocks } from '../lib/highlight';
import { renderMarkdown } from '../lib/markdown';
import { renderMathElements } from '../lib/math';
import type { OpenTab } from '../types';

interface Props {
  tab: OpenTab;
  settings: Settings;
}

interface NotebookCell {
  cell_type: string;
  source: string;
  outputs?: KernelOutput[];
  execution_count?: number | null;
  metadata?: Record<string, unknown>;
  id?: string;
}

interface NotebookDocument {
  cells: NotebookCell[];
  metadata?: {
    title?: string;
    language_info?: { name?: string; version?: string };
    kernelspec?: { language?: string; name?: string; display_name?: string };
  };
  nbformat?: number;
}

type KernelStatus = 'offline' | 'starting' | 'idle' | 'busy' | 'stopping';

const ANSI = /\u001b\[[0-?]*[ -/]*[@-~]/g;
const PYTHON_LANGS = new Set(['python', 'python3', 'py']);

function asText(value: unknown): string {
  if (Array.isArray(value)) return value.map((item) => String(item)).join('');
  if (value === null || value === undefined) return '';
  return String(value);
}

function stripAnsi(text: string): string {
  return text.replace(ANSI, '');
}

function formatDuration(durationMs: number): string {
  if (durationMs < 1000) return `${Math.max(1, Math.round(durationMs))} ms`;
  if (durationMs < 60_000) return `${(durationMs / 1000).toFixed(durationMs < 10_000 ? 2 : 1)} s`;
  const minutes = Math.floor(durationMs / 60_000);
  const seconds = ((durationMs % 60_000) / 1000).toFixed(1);
  return `${minutes}m ${seconds}s`;
}

function parseNotebook(source: string): NotebookDocument {
  const parsed: unknown = JSON.parse(source);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray((parsed as { cells?: unknown }).cells)) {
    throw new Error('不是有效的 Jupyter Notebook：缺少 cells 数组');
  }
  const raw = parsed as { cells: Array<Record<string, unknown>>; metadata?: NotebookDocument['metadata']; nbformat?: number };
  const cells: NotebookCell[] = raw.cells.map((cell, index) => {
    const cellType = typeof cell.cell_type === 'string' ? cell.cell_type : 'raw';
    const outputs = Array.isArray(cell.outputs)
      ? (cell.outputs as KernelOutput[]).map((item) => ({ ...item }))
      : undefined;
    return {
      cell_type: cellType,
      source: asText(cell.source),
      outputs,
      execution_count:
        typeof cell.execution_count === 'number' || cell.execution_count === null
          ? (cell.execution_count as number | null)
          : null,
      metadata: typeof cell.metadata === 'object' && cell.metadata ? (cell.metadata as Record<string, unknown>) : undefined,
      id: typeof cell.id === 'string' ? cell.id : `cell-${index}`,
    };
  });
  return { cells, metadata: raw.metadata, nbformat: raw.nbformat };
}

function OutputView({ output }: { output: KernelOutput }) {
  if (output.output_type === 'stream') {
    return (
      <pre className={`notebook-stream ${output.name === 'stderr' ? 'is-stderr' : ''}`}>
        {stripAnsi(asText(output.text))}
      </pre>
    );
  }
  if (output.output_type === 'error') {
    const text = Array.isArray(output.traceback) && output.traceback.length > 0
      ? output.traceback.map(stripAnsi).join('\n')
      : `${output.ename ?? 'Error'}: ${output.evalue ?? ''}`;
    return <pre className="notebook-error-output">{text}</pre>;
  }
  if (output.output_type === 'execute_result' || output.output_type === 'display_data') {
    const data = output.data ?? {};
    const html = asText(data['text/html']);
    const png = asText(data['image/png']);
    const jpeg = asText(data['image/jpeg']);
    const svg = asText(data['image/svg+xml']);
    if (png) return <img className="notebook-image-output" src={`data:image/png;base64,${png}`} alt="Notebook 输出图像" />;
    if (jpeg) return <img className="notebook-image-output" src={`data:image/jpeg;base64,${jpeg}`} alt="Notebook 输出图像" />;
    if (svg) {
      const url = svg.trim().startsWith('<svg')
        ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
        : `data:image/svg+xml;base64,${svg}`;
      return <img className="notebook-image-output" src={url} alt="Notebook SVG 输出" />;
    }
    if (html) {
      return (
        <iframe
          className="notebook-html-output"
          title="Notebook HTML 输出"
          sandbox=""
          srcDoc={html}
          referrerPolicy="no-referrer"
        />
      );
    }
    const plain = asText(data['text/plain']);
    if (plain) return <pre className="notebook-plain-output">{stripAnsi(plain)}</pre>;
    return null;
  }
  return null;
}

function Outputs({ outputs }: { outputs?: KernelOutput[] }) {
  if (!outputs || outputs.length === 0) return null;
  return (
    <div className="notebook-outputs">
      {outputs.map((output, index) => <OutputView key={index} output={output} />)}
    </div>
  );
}

function MarkdownCell({ source, settings }: { source: string; settings: Settings }) {
  const [html, setHtml] = useState('');
  const markdownRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let cancelled = false;
    renderMarkdown(source, { breaks: settings.markdownBreaks, allowRawHtml: settings.markdownRawHtml })
      .then((result) => { if (!cancelled) setHtml(result); })
      .catch(() => { if (!cancelled) setHtml(''); });
    return () => { cancelled = true; };
  }, [source, settings.markdownBreaks, settings.markdownRawHtml]);
  useEffect(() => {
    if (html) void renderMathElements(markdownRef.current);
  }, [html]);
  return (
    <div
      ref={markdownRef}
      className="markdown-body notebook-markdown"
      onClick={(event) => {
        const anchor = (event.target as Element | null)?.closest('a');
        const href = anchor?.getAttribute('href');
        if (!href) return;
        event.preventDefault();
        if (/^(?:https?:|mailto:)/i.test(href)) window.open(href, '_blank', 'noopener,noreferrer');
      }}
      dangerouslySetInnerHTML={{ __html: html }}
    />
  );
}

export default function NotebookViewer({ tab, settings }: Props) {
  const [notebook, setNotebook] = useState<NotebookDocument | null>(null);
  const [parseError, setParseError] = useState('');
  const [kernelStatus, setKernelStatus] = useState<KernelStatus>('offline');
  const [kernelMessage, setKernelMessage] = useState('');
  const [kernelVersion, setKernelVersion] = useState('');
  const [cellDurations, setCellDurations] = useState<Record<number, number>>({});
  const containerRef = useRef<HTMLDivElement>(null);
  const notebookPort = settings.companionPort;
  const canExecute = kernelStatus === 'idle';
  const languageRaw = notebook?.metadata?.language_info?.name ?? notebook?.metadata?.kernelspec?.language ?? 'python';
  const language = languageRaw.toLowerCase();
  const highlightLanguage = PYTHON_LANGS.has(language) ? 'python' : language || 'plaintext';

  useEffect(() => {
    try {
      const parsed = parseNotebook(tab.text ?? '');
      setNotebook(parsed);
      setParseError('');
      setCellDurations({});
    } catch (reason) {
      setNotebook(null);
      setParseError(reason instanceof Error ? reason.message : 'Notebook JSON 解析失败');
    }
  }, [tab.text]);

  useEffect(() => {
    if (!notebook) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (containerRef.current) void highlightCodeBlocks(containerRef.current);
    }, 0);
    // Clean-up only matters when switching files; highlight.js mutates code DOM
    // in-place and React keeps the same source children.
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [notebook?.cells.length, tab.id, notebook]);

  async function connectKernel(announceStart = true): Promise<void> {
    if (kernelStatus === 'starting' || kernelStatus === 'busy' || kernelStatus === 'stopping') return;
    setKernelStatus('starting');
    setKernelMessage(announceStart ? '正在请求 Companion 启动 IPython 内核…' : '正在检查 Companion…');
    try {
      const health = await companionHealth(notebookPort);
      setKernelVersion(health.version ?? '');
      const started = await startKernel(notebookPort);
      setKernelStatus('idle');
      setKernelMessage('');
      setKernelVersion(started.version ?? health.version ?? '');
    } catch (reason) {
      setKernelStatus('offline');
      setKernelMessage(reason instanceof Error ? reason.message : '无法连接 Companion');
    }
  }

  useEffect(() => {
    if (!notebook || !settings.notebookAutoStartKernel) {
      setKernelMessage(settings.notebookAutoStartKernel ? '' : '自动启动内核已关闭；点击“连接内核”即可使用 IPython。');
      return;
    }
    let cancelled = false;
    (async () => {
      setKernelStatus('starting');
      setKernelMessage('正在请求 Companion 启动 IPython 内核…');
      try {
        const health = await companionHealth(notebookPort);
        if (cancelled) return;
        setKernelVersion(health.version ?? '');
        const started = await startKernel(notebookPort);
        if (cancelled) return;
        setKernelVersion(started.version ?? health.version ?? '');
        setKernelStatus('idle');
        setKernelMessage('');
      } catch (reason) {
        if (cancelled) return;
        setKernelStatus('offline');
        setKernelMessage(reason instanceof Error ? reason.message : '无法连接 Companion');
      }
    })();
    return () => { cancelled = true; };
  }, [tab.id, notebook !== null, notebookPort, settings.notebookAutoStartKernel]);

  async function disconnectKernel(): Promise<void> {
    setKernelStatus('stopping');
    setKernelMessage('正在关闭 IPython 内核…');
    try {
      await stopKernel(notebookPort);
      setKernelStatus('offline');
      setKernelMessage('内核已关闭。点击“连接内核”可重新启动。');
    } catch (reason) {
      setKernelStatus('offline');
      setKernelMessage(reason instanceof Error ? reason.message : '关闭内核失败');
    }
  }

  function updateCell(index: number, patch: Partial<NotebookCell>): void {
    setNotebook((current) => {
      if (!current) return current;
      return {
        ...current,
        cells: current.cells.map((cell, cellIndex) => (cellIndex === index ? { ...cell, ...patch } : cell)),
      };
    });
  }

  async function executeCell(index: number, cell: NotebookCell): Promise<boolean> {
    setKernelStatus('busy');
    setKernelMessage(`正在运行代码单元 ${index + 1}…`);
    const startedAt = performance.now();
    try {
      const result = await executeKernelCode(notebookPort, cell.source);
      const elapsed = Math.max(0, performance.now() - startedAt);
      setCellDurations((current) => ({ ...current, [index]: elapsed }));
      if (!result.ok) {
        setKernelStatus('idle');
        setKernelMessage('');
        updateCell(index, {
          outputs: [{ output_type: 'error', ename: 'ExecutionError', evalue: result.error ?? '执行失败', traceback: [result.error ?? '执行失败'] }],
        });
        return false;
      }
      updateCell(index, {
        outputs: result.outputs ?? [],
        execution_count: result.execution_count ?? cell.execution_count ?? null,
      });
      setKernelStatus('idle');
      setKernelMessage('');
      return true;
    } catch (reason) {
      setKernelStatus('offline');
      setKernelMessage(reason instanceof Error ? reason.message : '内核执行失败');
      return false;
    }
  }

  async function runCell(index: number): Promise<boolean> {
    const cell = notebook?.cells[index];
    if (!cell || cell.cell_type !== 'code' || kernelStatus !== 'idle') return false;
    return executeCell(index, cell);
  }

  async function runAllCells(): Promise<void> {
    if (!notebook || !canExecute) return;
    for (let index = 0; index < notebook.cells.length; index += 1) {
      if (notebook.cells[index].cell_type !== 'code' || notebook.cells[index].source.trim() === '') continue;
      const ok = await executeCell(index, notebook.cells[index]);
      if (!ok) break;
    }
  }

  if (parseError) {
    return (
      <div className="notebook-viewer">
        <div className="viewer-error-box">
          <strong>Notebook 无法读取</strong>
          <p>{parseError}</p>
          <p className="dialog-detail">你可以切换到“JSON 源码”模式检查并修复这个 .ipynb 文件。</p>
        </div>
      </div>
    );
  }

  if (!notebook) {
    return <div className="viewer-loading"><span className="spinner" /> 正在解析 Notebook…</div>;
  }

  const statusLabel: Record<KernelStatus, string> = {
    offline: '内核未连接',
    starting: '正在启动内核…',
    idle: 'IPython 内核空闲',
    busy: '内核运行中…',
    stopping: '正在关闭内核…',
  };
  const codeCount = notebook.cells.filter((cell) => cell.cell_type === 'code').length;
  const title = notebook.metadata?.title || tab.name.replace(/\.ipynb$/i, '');
  const kernelHint: ReactNode = (
    <>
      请先双击运行 <code>companion/folio-companion.exe</code>，保持窗口开启后点击“重试连接”。无需内核也能离线阅读 Notebook。
    </>
  );

  return (
    <div className="notebook-viewer">
      <div className="notebook-toolbar">
        <div className="notebook-identity">
          <span className="notebook-icon"><BookOpenText size={19} /></span>
          <div>
            <strong>{title}</strong>
            <span>{notebook.cells.length} 个单元 · {codeCount} 个代码单元 · nbformat {notebook.nbformat ?? 4}</span>
          </div>
        </div>
        <div className="notebook-kernel-actions">
          <span className={`kernel-pill kernel-${kernelStatus}`} title={kernelMessage || statusLabel[kernelStatus]}>
            <span className="kernel-dot" />
            {statusLabel[kernelStatus]}
            {kernelVersion && <small> · Companion {kernelVersion}</small>}
          </span>
          {kernelStatus === 'offline' && (
            <button className="btn btn-primary btn-sm" onClick={() => void connectKernel()}><PlugZap size={14} /> 连接内核</button>
          )}
          {(kernelStatus === 'idle' || kernelStatus === 'busy') && (
            <>
              <button
                className="btn btn-primary btn-sm"
                onClick={() => void runAllCells()}
                disabled={kernelStatus !== 'idle' || codeCount === 0}
                title={kernelStatus === 'busy' ? '内核正在运行，当前无法再次全部运行' : '依次运行所有代码单元'}
              ><Play size={14} /> 全部运行</button>
              <button
                className="toolbar-chip"
                onClick={() => void disconnectKernel()}
                disabled={kernelStatus === 'busy'}
                title={kernelStatus === 'busy' ? '等待当前代码运行结束或内核恢复后可关闭' : '关闭 IPython 内核'}
              ><Square size={12} /> 关闭内核</button>
            </>
          )}
          {(kernelStatus === 'offline' || kernelStatus === 'idle') && kernelStatus === 'offline' && (
            <button className="toolbar-chip" onClick={() => void connectKernel(false)}><RotateCcw size={13} /> 重试连接</button>
          )}
        </div>
      </div>
      {/* Only persistent offline guidance occupies layout. Starting/busy
          messages live in the fixed-width status pill and its tooltip so
          running a cell never inserts/removes a banner above the document. */}
      {kernelStatus === 'offline' && kernelMessage && (
        <div className="notebook-kernel-banner notebook-kernel-offline">
          <Cpu size={14} />
          <span>{kernelMessage}</span>
          <span className="notebook-kernel-hint">{kernelHint}</span>
        </div>
      )}
      <div className="notebook-scroll">
        <div ref={containerRef} className="notebook-cells">
          {notebook.cells.map((cell, index) => {
            if (cell.cell_type === 'markdown') {
              return <MarkdownCell key={index} source={cell.source} settings={settings} />;
            }
            if (cell.cell_type === 'raw') {
              return <pre key={index} className="notebook-raw-cell">{cell.source}</pre>;
            }
            return (
              <div key={index} className="notebook-cell">
                <div className="notebook-cell-gutter">
                  <div className="notebook-prompt-row">
                    <span className="notebook-prompt">[{cell.execution_count ?? ' '}]</span>
                    {cellDurations[index] !== undefined && (
                      <span
                        className="notebook-duration"
                        title={`本单元执行耗时（含与内核通信）：${formatDuration(cellDurations[index])}`}
                      >
                        {formatDuration(cellDurations[index])}
                      </span>
                    )}
                  </div>
                  <button
                    className="notebook-run-button"
                    title={canExecute ? '把此单元发送到本机 IPython 内核运行' : kernelStatus === 'offline' ? '需要先连接 Companion 内核' : '内核正忙'}
                    disabled={!canExecute || cell.source.trim() === ''}
                    onClick={() => void runCell(index)}
                  >
                    <Play size={12} /> 运行
                  </button>
                </div>
                <div className="notebook-cell-main">
                  <pre className="notebook-code"><code className={`language-${highlightLanguage}`}>{cell.source}</code></pre>
                  <Outputs outputs={cell.outputs} />
                </div>
              </div>
            );
          })}
          {notebook.cells.length === 0 && (
            <div className="notebook-empty"><CircleAlert size={22} /><span>这个 Notebook 没有任何单元。</span></div>
          )}
        </div>
      </div>
      <div className="notebook-footnote">
        <span><Cpu size={13} /> 运行结果只保留在当前页面内存，不会写回 .ipynb；需要保存代码可切换到“JSON 源码”。</span>
        <span>IPython 运行在可选 Companion 的独立进程中；关闭内核按钮 / 退出 Companion 可释放内存。</span>
      </div>
    </div>
  );
}
