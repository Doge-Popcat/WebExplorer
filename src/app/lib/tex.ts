/**
 * Math delimiter normalization for the pulldown-cmark engine.
 *
 * - pulldown-cmark accepts `$...$` / `$$...$$` with ENABLE_MATH, but not the
 *   LaTeX-style `\(...\)` / `\[...\]` forms; convert those to dollar delimiters.
 * - pulldown-cmark rejects opening `$` followed by whitespace and closing `$`
 *   preceded by whitespace (`$\alpha $` is a common export and would show raw
 *   TeX). Trim only the inner padding of paired dollar math when the remaining
 *   content looks like math, so ordinary currency text is not rewritten.
 * - Fenced code and inline code spans are copied untouched in both passes.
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

/** Apply `transform` only to text outside fenced blocks and inline code spans. */
function transformOutsideCode(source: string, transform: (plain: string) => string): string {
  let output = '';
  let plainStart = 0;
  let index = 0;
  let atLineStart = true;
  while (index < source.length) {
    if (atLineStart) {
      const fence = fenceStart(source, index);
      if (fence) {
        output += transform(source.slice(plainStart, index));
        const stop = fenceEnd(source, fence) ?? source.length;
        output += source.slice(index, stop);
        index = stop;
        plainStart = index;
        atLineStart = index === source.length || source[index - 1] === '\n';
        continue;
      }
    }
    const char = source[index];
    if (char === '\n') {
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
        output += transform(source.slice(plainStart, index));
        const stop = closing + run.length;
        output += source.slice(index, stop);
        index = stop;
        plainStart = index;
        atLineStart = source[index - 1] === '\n';
        continue;
      }
      // An unmatched backtick run is literal text; keep scanning after it.
      index = runEnd;
      atLineStart = false;
      continue;
    }
    index += 1;
    atLineStart = false;
  }
  output += transform(source.slice(plainStart));
  return output;
}

function convertBackslashDelimiters(plain: string): string {
  let output = '';
  let index = 0;
  while (index < plain.length) {
    const char = plain[index];
    if (
      char === '\\'
      && plain[index - 1] !== '\\'
      && (plain[index + 1] === '(' || plain[index + 1] === '[')
    ) {
      const display = plain[index + 1] === '[';
      const closer = display ? '\\]' : '\\)';
      const end = plain.indexOf(closer, index + 2);
      if (end !== -1 && plain.slice(index + 2, end).trim() !== '') {
        const inner = plain.slice(index + 2, end);
        output += display ? `$$${inner}$$` : `$${inner}$`;
        index = end + 2;
        continue;
      }
    }
    output += char;
    index += 1;
  }
  return output;
}

/** Is this padded inner text plausibly a formula rather than currency / prose? */
function isMathCandidate(trimmed: string): boolean {
  if (!trimmed) return false;
  // Commands, scripts, braces, relations and arithmetic are strong signals.
  if (/[\\^_{}=<>+\-*/|]/.test(trimmed)) return true;
  // A single Latin/Greek variable with padding is still math (`$ x $`).
  return /^[A-Za-z\u0370-\u03ff]$/.test(trimmed);
}

/** Trim inner whitespace on `$ ... $` and `$$ ... $$` pairs. */
function trimDollarMathPadding(plain: string): string {
  let output = '';
  let index = 0;
  while (index < plain.length) {
    const char = plain[index];
    if (char === '\\') {
      output += plain.slice(index, Math.min(plain.length, index + 2));
      index += Math.min(2, plain.length - index);
      continue;
    }
    if (char !== '$') {
      output += char;
      index += 1;
      continue;
    }
    let runEnd = index;
    while (runEnd < plain.length && plain[runEnd] === '$') runEnd += 1;
    const runLength = runEnd - index;
    if (runLength > 2) {
      output += plain.slice(index, runEnd);
      index = runEnd;
      continue;
    }
    if (runLength === 2) {
      // Display math already accepts surrounding newlines/spaces in
      // pulldown-cmark. Leave its formatting untouched.
      output += plain.slice(index, runEnd);
      index = runEnd;
      continue;
    }
    let close = -1;
    let search = runEnd;
    while (search < plain.length) {
      const next = plain.indexOf('$', search);
      if (next === -1) break;
      let backslashes = 0;
      for (let cursor = next - 1; cursor >= 0 && plain[cursor] === '\\'; cursor -= 1) backslashes += 1;
      if (backslashes % 2 === 1) {
        search = next + 1;
        continue;
      }
      let nextEnd = next;
      while (nextEnd < plain.length && plain[nextEnd] === '$') nextEnd += 1;
      const nextLength = nextEnd - next;
      if (nextLength === 1) {
        close = next;
        break;
      }
      search = nextEnd;
    }
    if (close === -1) {
      output += plain.slice(index, runEnd);
      index = runEnd;
      continue;
    }
    const inner = plain.slice(runEnd, close);
    const trimmed = inner.trim();
    const stop = close + runLength;
    if (trimmed && inner !== trimmed && isMathCandidate(trimmed)) {
      output += `$${trimmed}$`;
    } else {
      output += plain.slice(index, stop);
    }
    index = stop;
  }
  return output;
}

/**
 * Display math (`$$...$$`) is parsed by pulldown-cmark as an inline construct
 * inside one paragraph. A blank line — common in LLM/TeX exports that put
 * display blocks on their own paragraphs — ends the paragraph and makes the
 * delimiters show up literally. Collapse whitespace-only blank lines inside
 * paired `$$` blocks (outside code) so the whole formula stays one block.
 */
function normalizeDisplayMathBlocks(plain: string): string {
  let output = '';
  let index = 0;
  while (index < plain.length) {
    const char = plain[index];
    if (char === '\\') {
      const take = Math.min(2, plain.length - index);
      output += plain.slice(index, index + take);
      index += take;
      continue;
    }
    if (char !== '$') {
      output += char;
      index += 1;
      continue;
    }
    let runEnd = index;
    while (runEnd < plain.length && plain[runEnd] === '$') runEnd += 1;
    if (runEnd - index !== 2) {
      output += plain.slice(index, runEnd);
      index = runEnd;
      continue;
    }
    let search = runEnd;
    let close = -1;
    while (search < plain.length) {
      const next = plain.indexOf('$$', search);
      if (next === -1) break;
      let backslashes = 0;
      for (let cursor = next - 1; cursor >= 0 && plain[cursor] === '\\'; cursor -= 1) backslashes += 1;
      if (backslashes % 2 === 1) {
        search = next + 1;
        continue;
      }
      let nextEnd = next;
      while (nextEnd < plain.length && plain[nextEnd] === '$') nextEnd += 1;
      if (nextEnd - next === 2) {
        close = next;
        break;
      }
      search = nextEnd;
    }
    if (close === -1) {
      output += '$$';
      index = runEnd;
      continue;
    }
    const inner = plain.slice(runEnd, close);
    const withoutBlankLines = inner.replace(/\r?\n[ \t]*\r?\n(?:[ \t]*\r?\n)*/g, '\n');
    output += `$$${withoutBlankLines}$$`;
    index = close + 2;
  }
  return output;
}

export function normalizeTexDelimiters(source: string): string {
  if (!source.includes('\\(') && !source.includes('\\[') && !source.includes('$')) return source;
  return transformOutsideCode(source, (plain) =>
    normalizeDisplayMathBlocks(trimDollarMathPadding(convertBackslashDelimiters(plain))),
  );
}
