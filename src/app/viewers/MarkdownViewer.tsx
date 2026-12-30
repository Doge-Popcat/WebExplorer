import { useEffect, useRef, useState } from 'react';
import type { Settings } from '../../shared/settings';
import { highlightCodeBlocks } from '../lib/highlight';
import { renderMarkdown } from '../lib/markdown';
import { renderMathElements } from '../lib/math';
import { parseHref } from '../lib/path';
import type { OpenTab } from '../types';
import { getFileAt } from '../workspace/fs';

interface Props {
  tab: OpenTab;
  workspaceHandle: FileSystemDirectoryHandle;
  settings: Settings;
  onOpenLink: (path: string) => void;
  onNotify: (message: string, tone?: 'info' | 'success' | 'error') => void;
}

const MIME_BY_EXT: Record<string, string> = {
  svg: 'image/svg+xml', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', bmp: 'image/bmp', ico: 'image/x-icon',
};

function slugifyHeading(text: string): string {
  return text
    .trim()
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s_-]/gu, '')
    .trim()
    .replace(/\s+/g, '-');
}

function addHeadingIds(fragment: DocumentFragment): void {
  const used = new Map<string, number>();
  fragment.querySelectorAll('h1,h2,h3,h4,h5,h6').forEach((heading, index) => {
    if (heading.id) return;
    let slug = slugifyHeading(heading.textContent ?? '') || `section-${index + 1}`;
    const count = used.get(slug) ?? 0;
    used.set(slug, count + 1);
    if (count > 0) slug = `${slug}-${count}`;
    heading.id = slug;
  });
}

/**
 * Renders Markdown through Rust/WASM, then rewrites relative images and links
 * using handles from the active workspace. No network access is needed for
 * local images, and user content never gets access to extension APIs.
 */
export default function MarkdownViewer({ tab, workspaceHandle, settings, onOpenLink, onNotify }: Props) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const localObjectUrls: string[] = [];
    const source = tab.text ?? '';
    setLoading(true);
    setError('');

    (async () => {
      try {
        const raw = await renderMarkdown(source, {
          breaks: settings.markdownBreaks,
          allowRawHtml: settings.markdownRawHtml,
        });
        if (cancelled) return;

        const template = document.createElement('template');
        template.innerHTML = raw;
        addHeadingIds(template.content);

        for (const image of Array.from(template.content.querySelectorAll('img'))) {
          const rawSrc = image.getAttribute('src') ?? '';
          if (!rawSrc || /^(?:[a-zA-Z][a-zA-Z0-9+.-]*:|\/\/)/.test(rawSrc)) continue;
          try {
            const parsed = parseHref(tab.path, rawSrc);
            if (!parsed.path) continue;
            const handle = await getFileAt(workspaceHandle, parsed.path);
            const file = await handle.getFile();
            const ext = parsed.path.split('.').pop()?.toLowerCase() ?? '';
            const typed = file.type ? file : new Blob([file], { type: MIME_BY_EXT[ext] ?? 'application/octet-stream' });
            const url = URL.createObjectURL(typed);
            localObjectUrls.push(url);
            image.setAttribute('src', url);
            image.setAttribute('loading', 'lazy');
            image.setAttribute('decoding', 'async');
          } catch {
            image.classList.add('md-image-error');
            const alt = image.getAttribute('alt') ?? '';
            image.setAttribute('alt', `${alt}（无法加载本地图片：${rawSrc}）`);
            image.removeAttribute('src');
          }
        }

        if (cancelled || !containerRef.current) {
          localObjectUrls.forEach((url) => URL.revokeObjectURL(url));
          return;
        }
        containerRef.current.replaceChildren(template.content);
        setLoading(false);
        if (settings.markdownHighlight) {
          await highlightCodeBlocks(containerRef.current);
          if (cancelled) return;
        }
        await renderMathElements(containerRef.current);
        if (cancelled) return;
        containerRef.current.classList.add('markdown-ready');
      } catch (reason) {
        if (!cancelled) {
          setLoading(false);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      }
    })();

    return () => {
      cancelled = true;
      localObjectUrls.forEach((url) => URL.revokeObjectURL(url));
    };
  }, [
    tab.path,
    tab.text,
    workspaceHandle,
    settings.markdownBreaks,
    settings.markdownRawHtml,
    settings.markdownHighlight,
  ]);

  function handleClick(event: React.MouseEvent<HTMLDivElement>): void {
    const target = event.target as Element | null;
    const anchor = target?.closest('a');
    if (!anchor || !containerRef.current?.contains(anchor)) return;
    const href = anchor.getAttribute('href');
    if (!href) return;
    event.preventDefault();
    if (href.startsWith('#')) {
      const id = (() => {
        try {
          return decodeURIComponent(href.slice(1));
        } catch {
          return href.slice(1);
        }
      })();
      const targetEl = Array.from(containerRef.current.querySelectorAll('[id]')).find((el) => el.id === id);
      targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    if (/^https?:/i.test(href) || /^mailto:/i.test(href)) {
      window.open(href, '_blank', 'noopener,noreferrer');
      return;
    }
    try {
      const parsed = parseHref(tab.path, href);
      if (parsed.external) {
        onNotify(`已阻止不安全的链接协议：${href.slice(0, 80)}`, 'info');
        return;
      }
      if (parsed.path && parsed.path !== tab.path) {
        onOpenLink(parsed.path);
      } else if (parsed.path === tab.path && parsed.hash) {
        const targetEl = Array.from(containerRef.current.querySelectorAll('[id]')).find(
          (el) => el.id === parsed.hash.slice(1),
        );
        targetEl?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    } catch (reason) {
      onNotify(reason instanceof Error ? reason.message : '无法打开该链接', 'error');
    }
  }

  return (
    <div className="markdown-shell">
      {loading && <div className="viewer-overlay-note">正在用 Rust/WASM 渲染 Markdown…</div>}
      {error && (
        <div className="viewer-error-box">
          <strong>Markdown 渲染失败</strong>
          <p>{error}</p>
        </div>
      )}
      <div
        ref={containerRef}
        className="markdown-body"
        aria-busy={loading}
        onClick={handleClick}
      />
    </div>
  );
}
