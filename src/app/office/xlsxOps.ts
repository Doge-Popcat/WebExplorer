import type * as ExcelJS from 'exceljs';
import { cellEditKey, parseCellEditKey, parseCellInput } from '../lib/xlsxCells';

let excelModule: Promise<typeof ExcelJS> | null = null;

async function loadExcel(): Promise<typeof ExcelJS> {
  if (!excelModule) {
    excelModule = import('exceljs').then((module) => {
      const interop = module as unknown as { default?: typeof ExcelJS };
      return (interop.default ?? module) as typeof ExcelJS;
    });
  }
  return excelModule;
}

function applyEdits(workbook: ExcelJS.Workbook, edits: Record<string, string>): void {
  for (const [key, raw] of Object.entries(edits)) {
    const parsed = parseCellEditKey(key);
    if (!parsed) continue;
    const sheet = workbook.getWorksheet(parsed.sheetId);
    if (!sheet) continue;
    sheet.getCell(parsed.row, parsed.column).value = parseCellInput(raw) as ExcelJS.CellValue;
  }
}

/** Load the workbook engine on demand and merge the serializable cell edits. */
export async function loadWorkbookWithEdits(
  bytes: ArrayBuffer,
  edits: Record<string, string>,
): Promise<ExcelJS.Workbook> {
  const ExcelJSModule = await loadExcel();
  const workbook = new ExcelJSModule.Workbook();
  await workbook.xlsx.load(bytes.slice(0) as Parameters<typeof workbook.xlsx.load>[0]);
  applyEdits(workbook, edits);
  return workbook;
}

function toUint8Array(buffer: unknown): Uint8Array {
  if (buffer instanceof Uint8Array) return new Uint8Array(buffer);
  if (buffer instanceof ArrayBuffer) return new Uint8Array(buffer.slice(0));
  if (ArrayBuffer.isView(buffer)) {
    const view = buffer as ArrayBufferView;
    return new Uint8Array(view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength));
  }
  throw new Error('ExcelJS 返回了未知的缓冲区类型');
}

export async function writeWorkbook(workbook: ExcelJS.Workbook): Promise<Uint8Array> {
  const output = await workbook.xlsx.writeBuffer();
  return toUint8Array(output);
}

/** Rebuild a workbook from the original bytes plus edits, for saving any time. */
export async function buildXlsxWithEdits(
  bytes: ArrayBuffer,
  edits: Record<string, string>,
): Promise<Uint8Array> {
  const workbook = await loadWorkbookWithEdits(bytes, edits);
  return writeWorkbook(workbook);
}

export function makeBlankCellEdit(sheetId: number, row: number, column: number): string {
  return cellEditKey(sheetId, row, column);
}
