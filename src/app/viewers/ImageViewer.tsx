import { useEffect, useMemo, useRef, useState } from 'react';
import { Image as ImageIcon, Maximize2, RotateCcw, RotateCw, Scan, ZoomIn, ZoomOut } from 'lucide-react';
import type { OpenTab } from '../types';
import { formatBytes } from '../lib/path';

interface Props {
  tab: OpenTab;
}

const MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', jpe: 'image/jpeg', pjp: 'image/jpeg',
  apng: 'image/apng', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon',
  avif: 'image/avif', svg: 'image/svg+xml',
};

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export default function ImageViewer({ tab }: Props) {
  const [url, setUrl] = useState('');
  const [fit, setFit] = useState(true);
  const [scale, setScale] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [checker, setChecker] = useState(true);
  const [dimensions, setDimensions] = useState<{ width: number; height: number } | null>(null);
  const [loadError, setLoadError] = useState('');
  const urlRef = useRef('');
  const stageRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let cancelled = false;
    setLoadError('');
    setDimensions(null);
    setFit(true);
    setScale(1);
    setRotation(0);
    (async () => {
      try {
        const ext = tab.name.split('.').pop()?.toLowerCase() ?? '';
        // SVG doubles as an editable text file. In image mode prefer the live
        // text buffer so switching from source editing to image shows the edit.
        const typed: Blob = ext === 'svg' && tab.text !== undefined
          ? new Blob([tab.text], { type: 'image/svg+xml' })
          : (() => {
              const source = tab.file;
              return source && source.type ? source : new Blob([tab.file ?? new Uint8Array()], { type: MIME[ext] ?? 'application/octet-stream' });
            })();
        if (!tab.file && (ext !== 'svg' || tab.text === undefined)) {
          const file = await tab.handle.getFile();
          if (cancelled) return;
          const nextUrl = URL.createObjectURL(file.type ? file : new Blob([file], { type: MIME[ext] ?? 'application/octet-stream' }));
          urlRef.current = nextUrl;
          setUrl(nextUrl);
          return;
        }
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(typed);
        urlRef.current = nextUrl;
        setUrl(nextUrl);
      } catch (reason) {
        if (!cancelled) setLoadError(reason instanceof Error ? reason.message : '图片读取失败');
      }
    })();
    return () => {
      cancelled = true;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = '';
      }
    };
  }, [tab.id, tab.handle, tab.file, tab.name]);

  const zoomLabel = useMemo(() => (fit ? '适应' : `${Math.round(scale * 100)}%`), [fit, scale]);

  function zoomBy(factor: number): void {
    setFit(false);
    setScale((current) => clamp(current * factor, 0.05, 32));
  }

  useEffect(() => {
    const stage = stageRef.current;
    if (!stage) return;
    function onWheel(event: WheelEvent): void {
      if (!event.ctrlKey && !event.metaKey) return;
      event.preventDefault();
      zoomBy(event.deltaY < 0 ? 1.12 : 1 / 1.12);
    }
    // Non-passive native listener so Ctrl+wheel zooms the image without also
    // zooming the whole browser page.
    stage.addEventListener('wheel', onWheel, { passive: false });
    return () => stage.removeEventListener('wheel', onWheel);
  }, []);

  return (
    <div className="image-viewer">
      <div className="viewer-subtoolbar">
        <div className="tool-group">
          <button className="icon-btn" title="缩小（Ctrl + 滚轮）" onClick={() => zoomBy(1 / 1.2)}><ZoomOut size={17} /></button>
          <span className="zoom-readout">{zoomLabel}</span>
          <button className="icon-btn" title="放大（Ctrl + 滚轮）" onClick={() => zoomBy(1.2)}><ZoomIn size={17} /></button>
        </div>
        <div className="tool-group">
          <button className={`toolbar-chip ${fit ? 'is-active' : ''}`} onClick={() => setFit(true)}><Maximize2 size={15} /> 适应窗口</button>
          <button className={`toolbar-chip ${!fit && scale === 1 ? 'is-active' : ''}`} onClick={() => { setFit(false); setScale(1); }}><Scan size={15} /> 1:1</button>
        </div>
        <div className="tool-group">
          <button className="icon-btn" title="向左旋转" onClick={() => setRotation((r) => (r + 270) % 360)}><RotateCcw size={17} /></button>
          <button className="icon-btn" title="向右旋转" onClick={() => setRotation((r) => (r + 90) % 360)}><RotateCw size={17} /></button>
          <button className={`toolbar-chip ${checker ? 'is-active' : ''}`} onClick={() => setChecker((v) => !v)}>透明网格</button>
        </div>
        <div className="image-info">
          {dimensions ? `${dimensions.width} × ${dimensions.height} px` : '读取尺寸…'}
          <span className="dot-sep">·</span>
          {formatBytes(tab.size)}
        </div>
      </div>
      <div
        className={`image-stage ${checker ? 'checker' : ''}`}
        ref={stageRef}
      >
        {loadError && (
          <div className="viewer-error-box"><strong>图片无法打开</strong><p>{loadError}</p></div>
        )}
        {!url && !loadError && <div className="viewer-overlay-note">正在读取图片…</div>}
        {url && (
          <img
            key={url}
            className={`image-content ${fit ? 'is-fit' : ''}`}
            src={url}
            alt={tab.name}
            draggable={false}
            style={!fit ? { transform: `scale(${scale}) rotate(${rotation}deg)` } : { transform: `rotate(${rotation}deg)` }}
            onLoad={(event) => {
              setDimensions({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight });
            }}
            onError={() => setLoadError('浏览器无法解码这张图片（可能格式不受支持或文件已损坏）')}
          />
        )}
      </div>
      <div className="image-caption"><ImageIcon size={14} /> 原图只从本机读取，不会上传。<kbd>Ctrl</kbd> + 滚轮缩放</div>
    </div>
  );
}
