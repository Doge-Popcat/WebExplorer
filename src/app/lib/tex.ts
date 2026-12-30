/**
 * pulldown-cmark understands `$...$` / `$$...$$` math when ENABLE_MATH is on,
 * but not the LaTeX-style `\(...\)` / `\[...\]` delimiters. Convert those two
 * forms to dollar delimiters without touching fenced code or inline code.
 */

function lineEnd(source: string, from: number): number {
  const newline = source.indexOf('\n', from);
  return newline === -1 ? source.length : newline;
}

interface FenceStart {
  marker: string;
  length: number;
  infoEnd: number;
}

function fenceStart(source: string, lineStart: number): FenceStart | null {
  let index = lineStart;
  let spaces = 0;
  while (index < source.length && source[index] === ' ' && spaces < 4) {
    index += 1;
    spaces += 1;
  }
  if (spaces > 3) return null;
  const marker = source[index];
  if (marker !== '`' && marker !== '~') return null;
  let end = index;
  while (end < source.length && source[end] === marker) end += 1;
  const length = end - index;
  if (length < 3) return null;
  const infoEnd = lineEnd(source, end);
  if (marker === '`' && source.slice(end, infoEnd).includes('`')) return null;
  return { marker, length, infoEnd };
}

function fenceEnd(source: string, start: FenceStart): number | null {
  let position = start.infoEnd < source.length ? start.infoEnd + 1 : source.length;
  while (position <= source.length) {
    const end = lineEnd(source, position);
    let index = position;
    let spaces = 0;
    while (index < end && source[index] === ' ' && spaces < 4) {
      index += 1;
      spaces += 1;
    }
    if (spaces <= 3 && source[index] === start.marker) {
      let markerEnd = index;
      while (markerEnd < end && source[markerEnd] === start.marker) markerEnd += 1;
      if (markerEnd - index >= start.length && source.slice(markerEnd, end).trim() === '') return end;
    }
    if (end === source.length) return null;
    position = end + 1;
  }
  return null;
}

export function normalizeTexDelimiters(source: string): string {
  if (!source.includes('\\(') && !source.includes('\\[')) return source;
  let output = '';
  let index = 0;
  let atLineStart = true;
  while (index < source.length) {
    if (atLineStart) {
      const fence = fenceStart(source, index);
      if (fence) {
        const stop = fenceEnd(source, fence) ?? source.length;
        output += source.slice(index, stop);
        index = stop;
        atLineStart = index === source.length || source[index - 1] === '\n';
        continue;
      }
    }
    const char = source[index];
    if (char === '\n') {
      output += char;
      index += 1;
      atLineStart = true;
      continue;
    }
    if (char === '`') {
      let runEnd = index;
      while (runEnd < source.length && source[runEnd] === '`') runEnd += 1;
      const run = '`'.repeat(runEnd - index);
      let closing = -1;
      let search = runEnd;
      while (search < source.length) {
        const found = source.indexOf(run, search);
        if (found === -1) break;
        if (source[found - 1] !== '`' && source[found + run.length] !== '`') {
          closing = found;
          break;
        }
        search = found + run.length;
      }
      if (closing !== -1) {
        const stop = closing + run.length;
        output += source.slice(index, stop);
        index = stop;
        atLineStart = source[index - 1] === '\n';
        continue;
      }
      output += run;
      index = runEnd;
      atLineStart = false;
      continue;
    }
    if (
      char === '\\'
      && source[index - 1] !== '\\'
      && (source[index + 1] === '(' || source[index + 1] === '[')
    ) {
      const display = source[index + 1] === '[';
      const closer = display ? '\\]' : '\\)';
      const end = source.indexOf(closer, index + 2);
      if (end !== -1 && source.slice(index + 2, end).trim() !== '') {
        const inner = source.slice(index + 2, end);
        output += display ? `$$${inner}$$` : `$${inner}$`;
        index = end + 2;
        atLineStart = false;
        continue;
      }
    }
    output += char;
    index += 1;
    atLineStart = false;
  }
  return output;
}
