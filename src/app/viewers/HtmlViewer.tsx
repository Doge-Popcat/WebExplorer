import { useEffect, useMemo, useRef, useState } from 'react';
import type { OpenTab } from '../types';
import { prepareHtmlPreview } from './htmlResources';

interface Props {
  tab: OpenTab;
  workspaceHandle: FileSystemDirectoryHandle;
  scriptsEnabled: boolean;
}

/** Static preview: strip script elements so the sandboxed iframe stays quiet in DevTools. */
function withoutScripts(source: string): string {
  try {
    const doc = new DOMParser().parseFromString(source, 'text/html');
    doc.querySelectorAll('script').forEach((node) => node.remove());
    return `<!doctype html>\n${doc.documentElement.outerHTML}`;
  } catch {
    return source;
  }
}

/**
 * Static HTML is rendered in a fully sandboxed srcdoc iframe (scripts disabled).
 * When scripts are explicitly enabled in settings, a Manifest V3 sandbox page
 * is used instead so arbitrary inline scripts cannot touch extension APIs.
 */
export default function HtmlViewer({ tab, workspaceHandle, scriptsEnabled }: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const html = tab.text ?? '';
  const sandboxErrorRef = useRef<string>('');
  const [preparedHtml, setPreparedHtml] = useState<string | null>(null);
  const [resourceNote, setResourceNote] = useState('');
  const [missingTitle, setMissingTitle] = useState('');

  useEffect(() => {
    let cancelled = false;
    setPreparedHtml(null);
    setResourceNote('正在加载本地 CSS / 图片资源…');
    setMissingTitle('');
    (async () => {
      try {
        const source = scriptsEnabled ? html : withoutScripts(html);
        const prepared = await prepareHtmlPreview(source, tab.path, workspaceHandle);
        if (cancelled) return;
        setPreparedHtml(prepared.html);
        const note = prepared.loaded.length > 0 || prepared.missing.length > 0
          ? `本地资源：内联 ${prepared.loaded.length} 项${prepared.missing.length ? ` · 缺失 ${prepared.missing.length} 项` : ''}`
          : '没有引用相对路径的本地 CSS / 图片';
        setResourceNote(note);
        setMissingTitle(prepared.missing.join('\n'));
      } catch (reason) {
        if (cancelled) return;
        setPreparedHtml(scriptsEnabled ? html : withoutScripts(html));
        setResourceNote(`本地资源处理失败：${reason instanceof Error ? reason.message : String(reason)}`);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [html, scriptsEnabled, tab.path, workspaceHandle]);

  useEffect(() => {
    setReady(false);
    setError('');
    if (!scriptsEnabled) return;
    function onMessage(event: MessageEvent): void {
      if (event.source !== frameRef.current?.contentWindow) return;
      const data = event.data as { channel?: string; type?: string; href?: string } | null;
      if (!data || data.channel !== 'folio-html-preview') return;
      if (data.type === 'ready') setReady(true);
      if (data.type === 'open-external' && typeof data.href === 'string' && /^(?:https?:|mailto:)/i.test(data.href)) {
        window.open(data.href, '_blank', 'noopener,noreferrer');
      }
    }
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [scriptsEnabled, tab.id]);

  useEffect(() => {
    if (!scriptsEnabled || !ready) return;
    if (preparedHtml === null) return;
    frameRef.current?.contentWindow?.postMessage(
      { channel: 'folio-html-preview', type: 'render', html: preparedHtml },
      '*',
    );
  }, [ready, preparedHtml, scriptsEnabled]);

  if (!scriptsEnabled) {
    return (
      <div className="html-preview-shell">
        <div className="preview-note">
          <span className="preview-dot" /> 安全预览：脚本已禁用
          {resourceNote && <span className="preview-resource-note" title={missingTitle}>{resourceNote}</span>}
        </div>
        {preparedHtml === null ? (
          <div className="viewer-loading"><span className="spinner" /> 正在准备 HTML 预览…</div>
        ) : (
          <iframe
            key="folio-html-static"
            className="html-preview-frame"
            title={`HTML 预览：${tab.name}`}
            sandbox=""
            srcDoc={preparedHtml}
            referrerPolicy="no-referrer"
          />
        )}
      </div>
    );
  }

  const sandboxUrl = chrome.runtime.getURL('sandbox-html.html');
  return (
    <div className="html-preview-shell">
      <div className="preview-note preview-note-live">
        <span className="preview-dot" /> 隔离预览：脚本已启用（无扩展权限）
        {resourceNote && <span className="preview-resource-note" title={missingTitle}>{resourceNote}</span>}
        {(!ready || preparedHtml === null) && <span className="preview-loading">正在装载渲染沙箱…</span>}
        {error && <span className="preview-error">{error}</span>}
      </div>
      <iframe
        key="folio-html-sandbox"
        ref={frameRef}
        className="html-preview-frame"
        title={`HTML 脚本预览：${tab.name}`}
        src={sandboxUrl}
        sandbox="allow-scripts allow-forms allow-modals allow-popups"
        referrerPolicy="no-referrer"
        onError={() => setError('沙箱页面加载失败')}
        // The sandbox module script has already attached its message listener by
        // the time the load event fires. Using onLoad closes the race where the
        // page posts "ready" before React's passive effect subscribes.
        onLoad={() => setReady(true)}
      />
    </div>
  );
}
