import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { ChevronLeft, ChevronRight, Info, RotateCcw } from 'lucide-react';
import type { OfficeDraft, OpenTab } from '../types';
import type { ViewMode } from '../lib/fileKinds';
import { loadPptxModel, pptxEditKey, type PptxModel, type PptxShape, type PptxSlide } from '../office/pptxOps';

interface Props {
  tab: OpenTab;
  mode: ViewMode;
  onDraftChange: (draft: OfficeDraft, dirty: boolean) => void;
}

function shapePosition(shape: PptxShape, model: PptxModel) {
  return {
    left: `${(shape.left / model.widthEmu) * 100}%`,
    top: `${(shape.top / model.heightEmu) * 100}%`,
    width: `${(shape.width / model.widthEmu) * 100}%`,
    height: `${(shape.height / model.heightEmu) * 100}%`,
    backgroundColor: shape.fill,
  } as CSSProperties;
}

function SlideCanvas({
  slide,
  model,
  edits,
}: {
  slide: PptxSlide;
  model: PptxModel;
  edits: Record<string, string>;
}) {
  const slideWidthPt = model.widthEmu / 12700;
  return (
    <div
      className="pptx-canvas"
      style={{ background: slide.background, aspectRatio: `${model.widthEmu} / ${model.heightEmu}` }}
      aria-label={`幻灯片 ${slide.index + 1} 近似预览`}
    >
      {slide.shapes.map((shape, shapeIndex) => (
        <div
          key={shapeIndex}
          className={`pptx-shape anchor-${shape.anchor}`}
          style={shapePosition(shape, model)}
        >
          {shape.paragraphs.map((paragraph, paragraphIndex) => (
            <div key={paragraphIndex} className={`pptx-paragraph align-${paragraph.align}`}>
              {paragraph.runs.map((run) => {
                const text = edits[pptxEditKey(slide.path, run.index)] ?? run.text;
                return (
                  <span
                    key={run.index}
                    className="pptx-run"
                    style={{
                      color: run.color,
                      fontWeight: run.bold ? 700 : 400,
                      fontStyle: run.italic ? 'italic' : 'normal',
                      fontSize: `${((run.fontPt / slideWidthPt) * 100).toFixed(4)}cqw`,
                    }}
                  >
                    {text || '\u00a0'}
                  </span>
                );
              })}
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

/**
 * Basic PPTX viewer/editor. Text and solid backgrounds are approximated on a
 * DOM canvas; complex OOXML objects (charts, animations, SmartArt, images) are
 * left untouched in the saved package but are not rendered here.
 */
export default function PptxViewer({ tab, mode, onDraftChange }: Props) {
  const editsRef = useRef<Record<string, string>>({});
  const [model, setModel] = useState<PptxModel | null>(null);
  const [active, setActive] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const initialEdits = tab.draft?.kind === 'pptx' ? tab.draft.edits : {};
    editsRef.current = { ...initialEdits };
    setLoading(true);
    setError('');
    (async () => {
      try {
        const nextModel = await loadPptxModel(tab.bytes!);
        if (cancelled) return;
        setModel(nextModel);
        setActive((current) => Math.min(current, Math.max(0, nextModel.slides.length - 1)));
        setLoading(false);
      } catch (reason) {
        if (!cancelled) {
          setLoading(false);
          setError(reason instanceof Error ? reason.message : '演示文稿解析失败');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.bytes]);

  if (error) {
    return (
      <div className="office-viewer">
        <div className="viewer-error-box">
          <strong>演示文稿无法打开</strong>
          <p>{error}</p>
        </div>
      </div>
    );
  }
  if (loading || !model) {
    return <div className="office-viewer"><div className="viewer-overlay-note">正在按需解析演示文稿（JSZip + OOXML）…</div></div>;
  }
  if (model.slides.length === 0) {
    return <div className="office-viewer"><div className="viewer-error-box">演示文稿里没有幻灯片。</div></div>;
  }

  const slide = model.slides[Math.min(active, model.slides.length - 1)];
  const runRows = slide.shapes.flatMap((shape, shapeIndex) =>
    shape.paragraphs.flatMap((paragraph, paragraphIndex) =>
      paragraph.runs.map((run) => ({ shapeIndex, paragraphIndex, run })),
    ),
  );
  const slideKeys = runRows.map(({ run }) => pptxEditKey(slide.path, run.index));
  const slideHasEdits = slideKeys.some((key) => key in editsRef.current);

  function editRun(key: string, original: string, value: string): void {
    if (value === original) delete editsRef.current[key];
    else editsRef.current[key] = value;
    onDraftChange({ kind: 'pptx', edits: { ...editsRef.current } }, Object.keys(editsRef.current).length > 0);
  }

  function resetSlide(): void {
    for (const key of slideKeys) delete editsRef.current[key];
    onDraftChange({ kind: 'pptx', edits: { ...editsRef.current } }, Object.keys(editsRef.current).length > 0);
  }

  return (
    <div className="office-viewer pptx-viewer">
      <div className="office-banner office-banner-warning">
        <Info size={15} />
        <span>
          近似版式预览：仅重建纯色背景与文本框，图片、图表、动画、SmartArt、母版主题效果不会完整显示。
          {mode === 'edit'
            ? ' 编辑下方文本框后，只修改对应的 OOXML 文本节点，其他部件原样保留；保存前请备份原件。'
            : ' 切换到“编辑”可修改文字。'}
        </span>
      </div>
      <div className="pptx-workspace">
        <aside className="pptx-thumbs" aria-label="幻灯片列表">
          {model.slides.map((entry, index) => (
            <button
              key={entry.path}
              className={`pptx-thumb ${index === active ? 'is-active' : ''}`}
              onClick={() => setActive(index)}
              title={entry.title}
            >
              <span className="pptx-thumb-index">{String(index + 1).padStart(2, '0')}</span>
              <span className="pptx-thumb-preview" style={{ background: entry.background }}>
                <span>{entry.title}</span>
              </span>
            </button>
          ))}
        </aside>
        <section className="pptx-stage-wrap">
          <div className="pptx-stage">
            <SlideCanvas slide={slide} model={model} edits={editsRef.current} />
          </div>
          <div className="pptx-nav">
            <button
              className="icon-btn"
              title="上一张"
              disabled={active === 0}
              onClick={() => setActive((value) => Math.max(0, value - 1))}
            >
              <ChevronLeft size={17} />
            </button>
            <span>{active + 1} / {model.slides.length} · {slide.title}</span>
            <button
              className="icon-btn"
              title="下一张"
              disabled={active >= model.slides.length - 1}
              onClick={() => setActive((value) => Math.min(model.slides.length - 1, value + 1))}
            >
              <ChevronRight size={17} />
            </button>
          </div>
          {mode === 'edit' && (
            <div className="pptx-edit-panel">
              <div className="pptx-edit-heading">
                <div>
                  <strong>当前页文字片段</strong>
                  <span> 每个输入框对应原始演示文稿里的一个文本节点；修改时保留原文字的其他部件。</span>
                </div>
                <button className="toolbar-chip" disabled={!slideHasEdits} onClick={resetSlide}>
                  <RotateCcw size={14} /> 还原本页文字
                </button>
              </div>
              {runRows.length === 0 ? (
                <div className="office-footnote">这一页没有可编辑的文本节点。</div>
              ) : (
                <div className="pptx-edit-fields">
                  {runRows.map(({ shapeIndex, paragraphIndex, run }) => {
                    const key = pptxEditKey(slide.path, run.index);
                    const value = editsRef.current[key] ?? run.text;
                    return (
                      <label key={key} className="pptx-edit-field">
                        <span>文本框 {shapeIndex + 1} · 段落 {paragraphIndex + 1} · {run.fontPt.toFixed(0)} pt</span>
                        <textarea
                          rows={Math.min(4, Math.max(1, Math.ceil(value.length / 45)))}
                          value={value}
                          spellCheck={false}
                          onChange={(event) => editRun(key, run.text, event.target.value)}
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
