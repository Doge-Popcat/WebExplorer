import { useEffect, useReducer, useRef, useState } from 'react';
import type * as ExcelJS from 'exceljs';
import { Info, Table2 } from 'lucide-react';
import type { OfficeDraft, OpenTab } from '../types';
import type { ViewMode } from '../lib/fileKinds';
import { formatCellValue, cellEditKey, columnLetter, parseCellInput } from '../lib/xlsxCells';
import { loadWorkbookWithEdits } from '../office/xlsxOps';

interface Props {
  tab: OpenTab;
  mode: ViewMode;
  onDraftChange: (draft: OfficeDraft, dirty: boolean) => void;
}

const DEFAULT_ROWS = 40;
const DEFAULT_COLS = 12;
const MAX_ROWS = 200;
const MAX_COLS = 40;

interface SheetInfo {
  id: number;
  name: string;
  rowCount: number;
  columnCount: number;
}

/** Spreadsheet editor: ExcelJS handles OOXML; this view edits cell values/formulas in place. */
export default function XlsxViewer({ tab, mode, onDraftChange }: Props) {
  const workbookRef = useRef<ExcelJS.Workbook | null>(null);
  const editsRef = useRef<Record<string, string>>({});
  const [sheets, setSheets] = useState<SheetInfo[]>([]);
  const [activeSheet, setActiveSheet] = useState<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [visibleRows, setVisibleRows] = useState(DEFAULT_ROWS);
  const [visibleCols, setVisibleCols] = useState(DEFAULT_COLS);
  const [revision, bumpRevision] = useReducer((value: number) => value + 1, 0);
  const [loadGeneration, setLoadGeneration] = useState(0);

  useEffect(() => {
    let cancelled = false;
    const initialEdits = tab.draft?.kind === 'xlsx' ? tab.draft.edits : {};
    editsRef.current = { ...initialEdits };
    setLoading(true);
    setError('');
    (async () => {
      try {
        const workbook = await loadWorkbookWithEdits(tab.bytes!, editsRef.current);
        if (cancelled) return;
        workbookRef.current = workbook;
        const list: SheetInfo[] = workbook.worksheets.map((sheet) => ({
          id: sheet.id,
          name: sheet.name,
          rowCount: sheet.rowCount,
          columnCount: sheet.columnCount,
        }));
        if (list.length === 0) throw new Error('这个 Excel 工作簿里没有工作表');
        setSheets(list);
        setActiveSheet((current) =>
          current !== null && list.some((sheet) => sheet.id === current) ? current : list[0].id,
        );
        setLoadGeneration((value) => value + 1);
        setVisibleRows(DEFAULT_ROWS);
        setVisibleCols(DEFAULT_COLS);
        setLoading(false);
      } catch (reason) {
        if (!cancelled) {
          setLoading(false);
          setError(reason instanceof Error ? reason.message : 'Excel 工作簿加载失败');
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
          <strong>Excel 工作簿无法打开</strong>
          <p>{error}</p>
        </div>
      </div>
    );
  }
  if (loading || activeSheet === null) {
    return <div className="office-viewer"><div className="viewer-overlay-note">正在按需加载 Excel 引擎并读取工作表…</div></div>;
  }

  const workbook = workbookRef.current;
  const worksheet = workbook?.getWorksheet(activeSheet);
  if (!workbook || !worksheet) {
    return <div className="office-viewer"><div className="viewer-error-box">找不到当前工作表</div></div>;
  }
  const rowLimit = Math.min(MAX_ROWS, Math.max(visibleRows, Math.min(worksheet.rowCount, MAX_ROWS)));
  const colLimit = Math.min(MAX_COLS, Math.max(visibleCols, Math.min(worksheet.columnCount, MAX_COLS)));
  const rows = Array.from({ length: rowLimit }, (_, i) => i + 1);
  const cols = Array.from({ length: colLimit }, (_, i) => i + 1);
  const truncated = worksheet.rowCount > MAX_ROWS || worksheet.columnCount > MAX_COLS;

  function handleChange(row: number, column: number, raw: string): void {
    if (!worksheet) return;
    const key = cellEditKey(activeSheet!, row, column);
    worksheet.getCell(row, column).value = parseCellInput(raw) as ExcelJS.CellValue;
    editsRef.current[key] = raw;
    onDraftChange({ kind: 'xlsx', edits: { ...editsRef.current } }, Object.keys(editsRef.current).length > 0);
  }

  return (
    <div className="office-viewer xlsx-viewer">
      <div className="office-banner">
        <Info size={15} />
        <span>
          Excel 基础编辑器：修改单元格的值或公式，保存后由 Excel/WPS 重新计算。图表、条件格式、宏等复杂内容可能不被保留；
          大型工作表仅显示前 {MAX_ROWS} 行 × {MAX_COLS} 列，未显示的部分保持原样。
        </span>
      </div>
      <div className="xlsx-toolbar">
        <div className="sheet-tabs" role="tablist" aria-label="工作表">
          {sheets.map((sheet) => (
            <button
              key={sheet.id}
              role="tab"
              aria-selected={sheet.id === activeSheet}
              className={`sheet-tab ${sheet.id === activeSheet ? 'is-active' : ''}`}
              onClick={() => setActiveSheet(sheet.id)}
            >
              <Table2 size={14} /> {sheet.name}
            </button>
          ))}
        </div>
        <div className="xlsx-tools">
          <button className="toolbar-chip" disabled={visibleRows >= MAX_ROWS} onClick={() => setVisibleRows((v) => Math.min(MAX_ROWS, v + 20))}>+ 显示行</button>
          <button className="toolbar-chip" disabled={visibleCols >= MAX_COLS} onClick={() => setVisibleCols((v) => Math.min(MAX_COLS, v + 5))}>+ 显示列</button>
          <span className="xlsx-status">
            {worksheet.rowCount} 行 × {worksheet.columnCount} 列 · {mode === 'read' ? '只读' : '可编辑'}
            {truncated ? ' · 已截断显示' : ''}
          </span>
        </div>
      </div>
      <div className="xlsx-grid-scroll">
        <table className="xlsx-grid">
          <thead>
            <tr>
              <th className="xlsx-corner" aria-label="行号列" />
              {cols.map((column) => (
                <th key={column} scope="col">{columnLetter(column)}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row}>
                <th scope="row">{row}</th>
                {cols.map((column) => {
                  const display = formatCellValue(worksheet.getCell(row, column).value);
                  return (
                    <td key={column}>
                      <input
                        key={`${tab.id}-${loadGeneration}-${activeSheet}-${row}-${column}-${revision}`}
                        className="xlsx-cell-input"
                        defaultValue={display}
                        readOnly={mode === 'read'}
                        spellCheck={false}
                        autoComplete="off"
                        aria-label={`${worksheet.name} ${columnLetter(column)}${row}`}
                        onChange={(event) => handleChange(row, column, event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.preventDefault();
                            const next = event.currentTarget.closest('td')?.nextElementSibling?.querySelector('input');
                            (next as HTMLInputElement | null)?.focus();
                          } else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
                            event.preventDefault();
                            const row = event.currentTarget.closest('tr');
                            const sibling = event.key === 'ArrowDown' ? row?.nextElementSibling : row?.previousElementSibling;
                            const target = sibling?.querySelectorAll('input')[column - 1] as HTMLInputElement | undefined;
                            target?.focus();
                          }
                        }}
                      />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="office-footnote">
        双击单元格即可输入；公式以 <code>=</code> 开头。上方“+ 显示行/列”只扩大可视网格，空白单元格被编辑后才会写入工作簿。
        <button className="link-btn" onClick={bumpRevision}>刷新表格视图</button>
      </div>
    </div>
  );
}
