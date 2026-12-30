export type ParsedCellInput = { formula: string } | number | string | null;

export function columnLetter(column: number): string {
  if (!Number.isInteger(column) || column < 1) throw new Error('列号必须是从 1 开始的整数');
  let n = column;
  let result = '';
  while (n > 0) {
    const rem = (n - 1) % 26;
    result = String.fromCharCode(65 + rem) + result;
    n = Math.floor((n - 1) / 26);
  }
  return result;
}

export function cellEditKey(sheetId: number, row: number, column: number): string {
  return `${sheetId}:${row}:${column}`;
}

export function parseCellEditKey(key: string): { sheetId: number; row: number; column: number } | null {
  const [sheet, row, column] = key.split(':').map(Number);
  if (![sheet, row, column].every(Number.isInteger) || row < 1 || column < 1) return null;
  return { sheetId: sheet, row, column };
}

/** Convert any ExcelJS cell value into a plain, editable string. */
export function formatCellValue(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) return '';
    return value.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    const object = value as Record<string, unknown>;
    if (typeof object.formula === 'string' || typeof object.sharedFormula === 'string') {
      return `=${(object.formula ?? object.sharedFormula) as string}`;
    }
    if (Array.isArray(object.richText)) {
      return (object.richText as Array<{ text?: unknown }>).map((part) => String(part.text ?? '')).join('');
    }
    if (typeof object.text === 'string') return object.text;
    if (typeof object.error === 'string') return object.error;
    if ('result' in object) return formatCellValue(object.result);
  }
  return '';
}

/** Input from a spreadsheet cell becomes a formula, number or plain text. */
export function parseCellInput(raw: string): ParsedCellInput {
  if (raw === '') return null;
  if (raw.startsWith('=')) return { formula: raw.slice(1) };
  const trimmed = raw.trim();
  if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) {
    const value = Number(trimmed);
    if (Number.isFinite(value)) return value;
  }
  return raw;
}
