import { useEffect, useRef, useState } from 'react';
import { FileText, Info } from 'lucide-react';
import type { OfficeDraft, OpenTab } from '../types';
import type { ViewMode } from '../lib/fileKinds';
import { convertDocxToHtml, DOCX_EDIT_WARNING } from '../office/docxOps';

interface Props {
  tab: OpenTab;
  mode: ViewMode;
  onDraftChange: (draft: OfficeDraft, dirty: boolean) => void;
}

function DocxEditable({
  tabId,
  initialHtml,
  onInput,
}: {
  tabId: string;
  initialHtml: string;
  onInput: (html: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (ref.current) ref.current.innerHTML = initialHtml;

    // The editable DOM is intentionally initialized once; React must not reset
    // the caret while the user types. A new tab gets a new keyed instance.
  }, [tabId]);
  return (
    <div
      ref={ref}
      className="docx-edit-area"
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      role="textbox"
      aria-multiline="true"
      aria-label="Word 文档基础编辑器"
      onInput={(event) => onInput(event.currentTarget.innerHTML)}
    />
  );
}

/** DOCX reading uses docx-preview; editing uses a simplified, explicitly-warned rich-text model. */
export default function DocxViewer({ tab, mode, onDraftChange }: Props) {
  const previewRef = useRef<HTMLDivElement>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [converting, setConverting] = useState(false);
  const convertingRef = useRef(false);
  const draft = tab.draft?.kind === 'docx' ? tab.draft : undefined;

  useEffect(() => {
    if (mode !== 'read') return;
    let cancelled = false;
    const container = previewRef.current;
    if (!container || !tab.bytes) return;
    setLoading(true);
    setError('');
    container.replaceChildren();
    (async () => {
      try {
        const { renderAsync } = await import('docx-preview');
        if (cancelled) return;
        await renderAsync(tab.bytes!.slice(0), container, undefined, {
          className: 'docx',
          inWrapper: true,
          ignoreWidth: false,
          ignoreHeight: false,
          breakPages: true,
          renderHeaders: true,
          renderFooters: true,
          renderFootnotes: true,
          renderEndnotes: true,
          useBase64URL: true,
        });
        if (!cancelled) setLoading(false);
      } catch (reason) {
        if (!cancelled) {
          setLoading(false);
          setError(reason instanceof Error ? reason.message : 'Word 文档渲染失败');
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [tab.id, tab.bytes, mode]);

  useEffect(() => {
    if (mode !== 'edit' || draft || !tab.bytes || convertingRef.current) return;
    let cancelled = false;
    convertingRef.current = true;
    setConverting(true);
    setError('');
    convertDocxToHtml(tab.bytes)
      .then((html) => {
        if (!cancelled) onDraftChange({ kind: 'docx', html, edited: false }, false);
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(reason instanceof Error ? reason.message : '无法进入编辑模式');
      })
      .finally(() => {
        setConverting(false);
      });
    return () => {
      cancelled = true;
      convertingRef.current = false;
    };
  }, [mode, draft, tab.bytes, tab.id]);

  if (error) {
    return (
      <div className="office-viewer">
        <div className="viewer-error-box">
          <strong>Word 文档无法打开</strong>
          <p>{error}</p>
        </div>
      </div>
    );
  }

  if (mode === 'read') {
    return (
      <div className="office-viewer docx-viewer">
        <div className="office-banner">
          <Info size={15} />
          <span>
            只读预览由 docx-preview 渲染，版式是浏览器近似结果。要修改基础文字，请切换到“编辑”。
            {tab.dirty && draft?.edited ? ' 当前有未保存的编辑草稿，阅读模式显示的是磁盘版本。' : ''}
          </span>
        </div>
        <div className="office-scroll">
          {loading && <div className="viewer-overlay-note">正在渲染 Word 版式…</div>}
          <div ref={previewRef} className="docx-preview-host" />
        </div>
      </div>
    );
  }

  return (
    <div className="office-viewer docx-viewer">
      <div className="office-banner office-banner-warning">
        <Info size={15} />
        <span>{DOCX_EDIT_WARNING}</span>
      </div>
      {converting && !draft && <div className="viewer-overlay-note">正在把文档转换成可编辑的富文本…</div>}
      {draft && (
        <div className="office-scroll docx-edit-scroll">
          <div className="docx-edit-paper">
            <DocxEditable
              key={tab.id}
              tabId={tab.id}
              initialHtml={draft.html}
              onInput={(html) => onDraftChange({ kind: 'docx', html, edited: true }, true)}
            />
          </div>
          <div className="office-footnote">
            <FileText size={14} /> 修改会暂存在内存中，按 Ctrl+S 或点击“保存”写回文件。
          </div>
        </div>
      )}
    </div>
  );
}
