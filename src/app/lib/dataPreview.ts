export interface DelimitedPreview {
  rows: string[][];
  columns: number;
  truncatedRows: boolean;
  truncatedColumns: boolean;
}

/** Parse CSV/TSV text with quoting support, capped for safe read-only preview. */
export function parseDelimitedPreview(
  source: string,
  delimiter: string,
  rowLimit = 500,
  columnLimit = 80,
): DelimitedPreview {
  const text = source.replace(/^\uFEFF/, '');
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let truncatedRows = false;
  for (let index = 0; index < text.length; index += 1) {
    const char = text[index];
    if (inQuotes) {
      if (char === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') {
      inQuotes = true;
    } else if (char === delimiter) {
      row.push(field);
      field = '';
    } else if (char === '\r' || char === '\n') {
      if (char === '\r' && text[index + 1] === '\n') index += 1;
      row.push(field);
      field = '';
      if (row.some((cell) => cell !== '')) rows.push(row);
      row = [];
      if (rows.length >= rowLimit) {
        truncatedRows = true;
        break;
      }
    } else {
      field += char;
    }
  }
  if (!truncatedRows && (field.length > 0 || row.length > 0)) {
    row.push(field);
    if (row.some((cell) => cell !== '')) rows.push(row);
  }
  const columns = rows.reduce((max, current) => Math.max(max, current.length), 0);
  const truncatedColumns = columns > columnLimit;
  return {
    rows: truncatedColumns ? rows.map((current) => current.slice(0, columnLimit)) : rows,
    columns: Math.min(columns, columnLimit),
    truncatedRows,
    truncatedColumns,
  };
}
