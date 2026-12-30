import { useEffect, useRef, useState } from 'react';
import { AlertTriangle, Film, Music } from 'lucide-react';
import type { OpenTab } from '../types';
import { formatBytes } from '../lib/path';

interface Props {
  tab: OpenTab;
  autoplay: boolean;
}

export default function MediaViewer({ tab, autoplay }: Props) {
  const [url, setUrl] = useState('');
  const [failed, setFailed] = useState(false);
  const urlRef = useRef('');
  const isAudio = tab.kind === 'audio';

  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    (async () => {
      try {
        const file = tab.file ?? (await tab.handle.getFile());
        if (cancelled) return;
        const nextUrl = URL.createObjectURL(file);
        urlRef.current = nextUrl;
        setUrl(nextUrl);
      } catch {
        if (!cancelled) setFailed(true);
      }
    })();
    return () => {
      cancelled = true;
      if (urlRef.current) {
        URL.revokeObjectURL(urlRef.current);
        urlRef.current = '';
      }
    };
  }, [tab.id, tab.handle, tab.file]);

  return (
    <div className={`media-viewer ${isAudio ? 'is-audio' : ''}`}>
      {failed ? (
        <div className="media-fallback">
          {isAudio ? <Music size={44} /> : <Film size={44} />}
          <strong>浏览器无法播放这个媒体文件</strong>
          <p>
            Edge 只能解码它内置支持的封装与编码。MKV、AVI、HEVC/H.265、部分 AC-3/DTS 音频等通常会失败；
            Folio Desk 当前不会自动调用 PotPlayer 或 ffmpeg。
          </p>
          <p className="media-fallback-hint">
            可先用本机 PotPlayer 手动打开该文件；自动外部播放器联动因浏览器路径权限限制，列在后续路线图中。
          </p>
        </div>
      ) : (
        <>
          {url ? (
            isAudio ? (
              <div className="audio-card">
                <div className="audio-art"><Music size={54} /></div>
                <div className="audio-title">{tab.name}</div>
                <audio
                  src={url}
                  controls
                  autoPlay={autoplay}
                  preload="metadata"
                  onError={() => setFailed(true)}
                />
              </div>
            ) : (
              <div className="video-frame">
                <video
                  src={url}
                  controls
                  autoPlay={autoplay}
                  preload="metadata"
                  playsInline
                  onError={() => setFailed(true)}
                >
                  您的浏览器不支持 HTML5 视频。
                </video>
              </div>
            )
          ) : (
            <div className="viewer-overlay-note">正在准备媒体…</div>
          )}
        </>
      )}
      <div className="media-info">
        <span>{isAudio ? '音频' : '视频'} · {formatBytes(tab.size)}</span>
        <span className="media-info-right"><AlertTriangle size={13} /> 播放能力取决于 Edge 原生编解码器；不支持时会提示。</span>
      </div>
    </div>
  );
}
