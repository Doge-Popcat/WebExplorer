import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import type { PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { ChevronLeft, ChevronRight, Columns3, FileText, Info, RotateCw, ZoomIn, ZoomOut } from 'lucide-react';
import type { OpenTab } from '../types';

interface Props {
  tab: OpenTab;
}

const PAGE_PADDING = 22;
const PAGE_GAP = 16;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** Single lazily rendered PDF page. Only pages near the viewport keep a canvas. */
function PdfPage({
  pdfDoc,
  pageNumber,
  width,
  rotation,
  rootRef,
}: {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  width: number;
  rotation: number;
  rootRef: RefObject<HTMLDivElement | null>;
}) {
  const holderRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [page, setPage] = useState<PDFPageProxy | null>(null);
  const [nearViewport, setNearViewport] = useState(false);

  useEffect(() => {
    let disposed = false;
    let loaded: PDFPageProxy | null = null;
    pdfDoc
      .getPage(pageNumber)
      .then((result) => {
        loaded = result;
        if (disposed) {
          result.cleanup();
          return;
        }
        setPage(result);
      })
      .catch(() => {
        // The document-level error banner is enough for a broken page.
      });
    return () => {
      disposed = true;
      loaded?.cleanup();
    };
  }, [pdfDoc, pageNumber]);

  useEffect(() => {
    const holder = holderRef.current;
    if (!holder) return;
    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (entry) setNearViewport(entry.isIntersecting);
      },
      { root: rootRef.current, rootMargin: '900px 0px', threshold: 0.01 },
    );
    observer.observe(holder);
    return () => observer.disconnect();
  }, [rootRef]);

  const aspect = useMemo(() => {
    if (!page) return null;
    const viewport = page.getViewport({ scale: 1, rotation });
    return viewport.height / viewport.width;
  }, [page, rotation]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!page || !canvas || !nearViewport || width <= 0) return;
    let cancelled = false;
    let task: ReturnType<PDFPageProxy['render']> | null = null;
    try {
      const base = page.getViewport({ scale: 1, rotation });
      const viewport = page.getViewport({ scale: width / base.width, rotation });
      const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(1, Math.floor(viewport.width * pixelRatio));
      canvas.height = Math.max(1, Math.floor(viewport.height * pixelRatio));
      canvas.style.width = `${Math.floor(viewport.width)}px`;
      canvas.style.height = `${Math.floor(viewport.height)}px`;
      const context = canvas.getContext('2d', { alpha: false });
      if (!context) return;
      task = page.render({
        canvas,
        canvasContext: context,
        viewport,
        transform: pixelRatio !== 1 ? [pixelRatio, 0, 0, pixelRatio, 0, 0] : undefined,
      });
      task.promise.catch((reason: unknown) => {
        if (!cancelled && (reason as { name?: string } | undefined)?.name !== 'RenderingCancelledException') {
          console.warn('[Folio Desk] PDF page render failed', reason);
        }
      });
    } catch (reason) {
      console.warn('[Folio Desk] PDF page setup failed', reason);
    }
    return () => {
      cancelled = true;
      task?.cancel();
      // Release the backing store for pages that leave the neighbourhood.
      // (A 1×1 backing store is more predictable than 0 across Chromium builds.)
      canvas.width = 1;
      canvas.height = 1;
    };
  }, [page, nearViewport, width, rotation]);

  return (
    <div
      ref={holderRef}
      className={`pdf-page ${nearViewport ? 'is-near' : ''}`}
      data-page-number={pageNumber}
      style={{
        width: `${Math.round(width)}px`,
        height: aspect ? `${Math.round(width * aspect)}px` : '460px',
      }}
    >
      {nearViewport && <canvas ref={canvasRef} aria-label={`PDF 第 ${pageNumber} 页`} />}
      {!nearViewport && <span className="pdf-page-placeholder">{pageNumber}</span>}
      <span className="pdf-page-label" aria-hidden="true">{pageNumber}</span>
    </div>
  );
}

/**
 * Local PDF reader powered by pdf.js. Pages are rendered to canvas only while
 * near the viewport; 1 / 2 / 3 pages per row is a real layout switch.
 */
export default function PdfViewer({ tab }: Props) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const pageRefs = useRef(new Map<number, HTMLDivElement>());
  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [columns, setColumns] = useState<1 | 2 | 3>(1);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [availableWidth, setAvailableWidth] = useState(0);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState('1');

  useEffect(() => {
    let cancelled = false;
    let loadingTask: ReturnType<typeof import('pdfjs-dist')['getDocument']> | null = null;
    setLoading(true);
    setError('');
    setPdfDoc(null);
    setPageNumber(1);
    setPageInput('1');
    (async () => {
      try {
        const pdfjs = await import('pdfjs-dist');
        pdfjs.GlobalWorkerOptions.workerSrc = workerUrl;
        const file = tab.file ?? (await tab.handle.getFile());
        const bytes = new Uint8Array(await file.arrayBuffer());
        if (cancelled) return;
        loadingTask = pdfjs.getDocument({
          data: bytes,
          cMapUrl: chrome.runtime.getURL('pdf/cmaps/'),
          cMapPacked: true,
          standardFontDataUrl: chrome.runtime.getURL('pdf/standard_fonts/'),
          wasmUrl: chrome.runtime.getURL('pdf/wasm/'),
        });
        const document = await loadingTask.promise;
        if (cancelled) {
          void loadingTask.destroy();
          return;
        }
        setPdfDoc(document);
        setLoading(false);
      } catch (reason) {
        if (!cancelled) {
          setLoading(false);
          setError(reason instanceof Error ? reason.message : String(reason));
        }
      }
    })();
    return () => {
      cancelled = true;
      void loadingTask?.destroy();
    };
  }, [tab.id, tab.file, tab.handle]);

  useEffect(() => {
    const element = scrollRef.current;
    if (!element) return;
    const update = () => setAvailableWidth(element.clientWidth);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(element);
    return () => observer.disconnect();
  }, [pdfDoc]);

  const numPages = pdfDoc?.numPages ?? 0;
  const innerWidth = Math.max(240, availableWidth - PAGE_PADDING * 2);
  const baseCellWidth = innerWidth > 0 ? Math.max(180, (innerWidth - PAGE_GAP * (columns - 1)) / columns) : 0;
  const pageWidth = baseCellWidth * zoom;

  function jumpToPage(target: number): void {
    if (numPages === 0) return;
    const next = clamp(Math.round(target), 1, numPages);
    setPageNumber(next);
    setPageInput(String(next));
    const element = pageRefs.current.get(next);
    element?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  return (
    <div className="pdf-viewer">
      <div className="pdf-toolbar">
        <div className="pdf-tool-group pdf-nav" aria-label="PDF 翻页">
          <button className="icon-btn" title="上一页" disabled={pageNumber <= 1} onClick={() => jumpToPage(pageNumber - 1)}>
            <ChevronLeft size={17} />
          </button>
          <form
            className="pdf-page-form"
            onSubmit={(event) => {
              event.preventDefault();
              const parsed = Number(pageInput);
              if (Number.isFinite(parsed)) jumpToPage(parsed);
            }}
          >
            <input
              className="pdf-page-input"
              aria-label="当前页码"
              inputMode="numeric"
              value={pageInput}
              onChange={(event) => setPageInput(event.target.value.replace(/[^\d]/g, ''))}
              onBlur={() => setPageInput(String(pageNumber))}
            />
            <span>/ {numPages || '…'} 页</span>
          </form>
          <button className="icon-btn" title="下一页" disabled={pageNumber >= numPages} onClick={() => jumpToPage(pageNumber + 1)}>
            <ChevronRight size={17} />
          </button>
        </div>

        <div className="pdf-tool-group" aria-label="PDF 缩放">
          <button className="icon-btn" title="缩小" onClick={() => setZoom((value) => clamp(value / 1.18, 0.35, 4))}>
            <ZoomOut size={17} />
          </button>
          <span className="pdf-zoom-readout">{Math.round(zoom * 100)}%</span>
          <button className="icon-btn" title="放大" onClick={() => setZoom((value) => clamp(value * 1.18, 0.35, 4))}>
            <ZoomIn size={17} />
          </button>
          <button className="toolbar-chip" title="适合每行页宽" onClick={() => setZoom(1)}>适应页宽</button>
          <button className="icon-btn" title="旋转 90°" onClick={() => setRotation((value) => (value + 90) % 360)}>
            <RotateCw size={17} />
          </button>
        </div>

        <div className="pdf-layout-switch" role="group" aria-label="每行显示页数">
          <Columns3 size={15} />
          <span>每行</span>
          {([1, 2, 3] as const).map((count) => (
            <button
              key={count}
              className={`pdf-layout-button ${columns === count ? 'is-active' : ''}`}
              aria-pressed={columns === count}
              title={`每行显示 ${count} 页`}
              onClick={() => setColumns(count)}
            >
              {count} 页
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="viewer-error-box">
          <strong>PDF 无法打开</strong>
          <p>{error}</p>
        </div>
      )}
      {loading && !error && <div className="viewer-overlay-note">正在按需加载 PDF.js 并解析文档…</div>}
      <div ref={scrollRef} className="pdf-scroll" tabIndex={0} aria-label="PDF 页面区域">
        {pdfDoc && baseCellWidth > 0 && (
          <div
            className="pdf-grid"
            style={{
              gridTemplateColumns: `repeat(${columns}, ${Math.round(pageWidth)}px)`,
              columnGap: `${PAGE_GAP}px`,
              rowGap: `${PAGE_GAP}px`,
              padding: `${PAGE_PADDING}px`,
            }}
          >
            {Array.from({ length: numPages }, (_, index) => index + 1).map((number) => (
              <div
                key={number}
                ref={(element) => {
                  if (element) pageRefs.current.set(number, element);
                  else pageRefs.current.delete(number);
                }}
                data-pdf-page={number}
              >
                <PdfPage pdfDoc={pdfDoc} pageNumber={number} width={Math.round(pageWidth)} rotation={rotation} rootRef={scrollRef} />
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="pdf-footnote">
        <span><Info size={13} /> 仅渲染屏幕附近的页面，离开视口后释放画布内存。{numPages > 0 ? ` 共 ${numPages} 页。` : ''}</span>
        <span className="pdf-footnote-right"><FileText size={13} /> 本机 PDF.js · 每行 {columns} 页</span>
      </div>
    </div>
  );
}
