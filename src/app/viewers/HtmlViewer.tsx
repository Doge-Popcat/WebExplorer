import { useEffect, useRef, useState } from 'react';
import type { OpenTab } from '../types';

interface Props {
  tab: OpenTab;
  scriptsEnabled: boolean;
}

/**
 * Static HTML is rendered in a fully sandboxed srcdoc iframe (scripts disabled).
 * When scripts are explicitly enabled in settings, a Manifest V3 sandbox page
 * is used instead so arbitrary inline scripts cannot touch extension APIs.
 */
export default function HtmlViewer({ tab, scriptsEnabled }: Props) {
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const html = tab.text ?? '';
  const sandboxErrorRef = useRef<string>('');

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
    frameRef.current?.contentWindow?.postMessage(
      { channel: 'folio-html-preview', type: 'render', html },
      '*',
    );
  }, [ready, html, scriptsEnabled]);

  if (!scriptsEnabled) {
    return (
      <div className="html-preview-shell">
        <div className="preview-note">
          <span className="preview-dot" /> 安全预览：脚本已禁用
        </div>
        <iframe
          className="html-preview-frame"
          title={`HTML 预览：${tab.name}`}
          sandbox=""
          srcDoc={html}
          referrerPolicy="no-referrer"
        />
      </div>
    );
  }

  const sandboxUrl = chrome.runtime.getURL('sandbox-html.html');
  return (
    <div className="html-preview-shell">
      <div className="preview-note preview-note-live">
        <span className="preview-dot" /> 隔离预览：脚本已启用（无扩展权限）
        {!ready && <span className="preview-loading">正在装载渲染沙箱…</span>}
        {error && <span className="preview-error">{error}</span>}
      </div>
      <iframe
        ref={frameRef}
        className="html-preview-frame"
        title={`HTML 脚本预览：${tab.name}`}
        src={sandboxUrl}
        sandbox="allow-scripts allow-forms allow-modals allow-popups"
        referrerPolicy="no-referrer"
        onError={() => setError('沙箱页面加载失败')}
      />
    </div>
  );
}
