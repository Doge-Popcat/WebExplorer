import { useMemo } from 'react';
import { Braces, FileSpreadsheet, FileText, Info } from 'lucide-react';
import type { OpenTab } from '../types';
import { parseDelimitedPreview } from '../lib/dataPreview';

function extensionOf(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? '';
}

export default function DataViewer({ tab }: { tab: OpenTab }) {
  const ext = extensionOf(tab.name);
  const source = tab.text ?? '';
  const isCsv = ext === 'csv' || ext === 'tsv';
  const preview = useMemo(
    () => (isCsv ? parseDelimitedPreview(source, ext === 'tsv' ? '\t' : ',') : null),
    [isCsv, ext, source],
  );
  const json = useMemo(() => {
    if (ext !== 'json') return null;
    try {
      const parsed: unknown = JSON.parse(source);
      const kind = Array.isArray(parsed) ? `数组 · ${parsed.length} 项` : parsed && typeof parsed === 'object'
        ? `对象 · ${Object.keys(parsed).length} 个键`
        : typeof parsed;
      return { ok: true as const, text: JSON.stringify(parsed, null, 2), summary: `JSON ${kind}` };
    } catch (reason) {
      return {
        ok: false as const,
        text: source,
        summary: `JSON 解析失败：${reason instanceof Error ? reason.message : String(reason)}`,
      };
    }
  }, [ext, source]);

  if (isCsv && preview) {
    const [header, ...body] = preview.rows;
    return (
      <div className="data-viewer">
        <div className="data-toolbar">
          <span className="data-badge"><FileSpreadsheet size={14} /> {ext.toUpperCase()}</span>
          <span className="data-summary">
            只读表格预览 · {preview.rows.length} 行 × {preview.columns} 列
            {preview.truncatedRows ? '（仅显示前 500 行）' : ''}
            {preview.truncatedColumns ? '（仅显示前 80 列）' : ''}
          </span>
          <span className="data-hint"><Info size={13} /> 切换到“源码”可编辑保存</span>
        </div>
        <div className="data-table-wrap">
          {header ? (
            <table className="data-table">
              <thead><tr>{header.map((cell, index) => <th key={index}>{cell || `列 ${index + 1}`}</th>)}</tr></thead>
              <tbody>
                {body.map((row, rowIndex) => (
                  <tr key={rowIndex}>
                    {Array.from({ length: Math.max(header.length, row.length) }, (_, cellIndex) => (
                      <td key={cellIndex}>{row[cellIndex] ?? ''}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          ) : <div className="data-empty">这个文件没有可显示的数据行。</div>}
        </div>
      </div>
    );
  }

  const content = json ? json.text : source;
  const label = json ? json.summary : `${ext.toUpperCase() || 'TEXT'} · 只读源码预览`;
  return (
    <div className="data-viewer">
      <div className="data-toolbar">
        <span className="data-badge">
          {json ? <Braces size={14} /> : <FileText size={14} />} {ext.toUpperCase() || 'TEXT'}
        </span>
        <span className={`data-summary ${json && !json.ok ? 'is-error' : ''}`}>{label}</span>
        <span className="data-hint"><Info size={13} /> 切换到“源码”可编辑保存</span>
      </div>
      <div className="data-content">
        {json && !json.ok && (
          <div className="data-warning">JSON 无法解析，以下按原文只读显示；可切换到“源码”修复。</div>
        )}
        <pre className="data-pre">{content}</pre>
      </div>
    </div>
  );
}
