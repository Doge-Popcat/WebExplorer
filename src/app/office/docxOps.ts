type DocxModule = typeof import('docx');

let docxLibPromise: Promise<DocxModule> | null = null;

async function loadDocxLib(): Promise<DocxModule> {
  if (!docxLibPromise) docxLibPromise = import('docx');
  return docxLibPromise;
}

export const DOCX_EDIT_WARNING =
  '基础编辑模式会把文档重新构造成一个简化的 Word 文件：字体、页边距、图片、页眉页脚、复杂表格与修订等可能丢失。保存前请用“下载副本”备份原件。';

interface MammothResult {
  value: string;
  messages: Array<{ type?: string; message?: string }>;
}

interface MammothGlobal {
  convertToHtml(input: { arrayBuffer: ArrayBuffer }): Promise<MammothResult>;
}

let mammothPromise: Promise<MammothGlobal> | null = null;

/**
 * Load mammoth's official browser bundle from the extension package on demand.
 * Using its UMD browser build avoids Node polyfills leaking into the bundle.
 */
function loadMammoth(): Promise<MammothGlobal> {
  if (!mammothPromise) {
    mammothPromise = new Promise<MammothGlobal>((resolve, reject) => {
      const script = document.createElement('script');
      script.src = chrome.runtime.getURL('vendor/mammoth.browser.min.js');
      script.async = true;
      script.onload = () => {
        const mammoth = (window as unknown as { mammoth?: MammothGlobal }).mammoth;
        if (mammoth?.convertToHtml) resolve(mammoth);
        else reject(new Error('mammoth 浏览器包加载后未找到 convertToHtml'));
      };
      script.onerror = () => reject(new Error('无法加载 mammoth 浏览器包'));
      document.head.appendChild(script);
    });
  }
  return mammothPromise;
}

export async function convertDocxToHtml(bytes: ArrayBuffer): Promise<string> {
  const mammoth = await loadMammoth();
  const result = await mammoth.convertToHtml({ arrayBuffer: bytes.slice(0) });
  return result.value;
}

type RunFlags = { bold?: boolean; italics?: boolean; underline?: boolean; strike?: boolean; code?: boolean };
type DocxTextRun = InstanceType<DocxModule['TextRun']>;
type DocxParagraph = InstanceType<DocxModule['Paragraph']>;

function collectRuns(node: Node, flags: RunFlags, lib: DocxModule, output: DocxTextRun[]): void {
  if (node.nodeType === Node.TEXT_NODE) {
    const text = node.textContent ?? '';
    if (text) {
      output.push(
        new lib.TextRun({
          text,
          bold: flags.bold || undefined,
          italics: flags.italics || undefined,
          underline: flags.underline ? { type: lib.UnderlineType.SINGLE } : undefined,
          strike: flags.strike || undefined,
          font: flags.code ? 'Consolas' : undefined,
        }),
      );
    }
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;
  const element = node as HTMLElement;
  const tag = element.tagName.toLowerCase();
  if (tag === 'br') {
    output.push(new lib.TextRun({ break: 1 }));
    return;
  }
  if (tag === 'img') {
    const alt = element.getAttribute('alt');
    if (alt) output.push(new lib.TextRun({ text: `[图片：${alt}]`, italics: true }));
    return;
  }
  const next: RunFlags =
    tag === 'strong' || tag === 'b'
      ? { ...flags, bold: true }
        : tag === 'em' || tag === 'i'
          ? { ...flags, italics: true }
          : tag === 'u' || tag === 'ins'
            ? { ...flags, underline: true }
          : tag === 's' || tag === 'del' || tag === 'strike'
            ? { ...flags, strike: true }
          : tag === 'code'
            ? { ...flags, code: true }
            : flags;
  for (const child of Array.from(element.childNodes)) collectRuns(child, next, lib, output);
}

function runsFor(node: ParentNode, flags: RunFlags, lib: DocxModule): DocxTextRun[] {
  const runs: DocxTextRun[] = [];
  collectRuns(node as Node, flags, lib, runs);
  return runs.length > 0 ? runs : [new lib.TextRun({ text: '' })];
}

function paragraphsFromHtml(root: HTMLElement, lib: DocxModule): DocxParagraph[] {
  const result: DocxParagraph[] = [];
  const headingLevels: Record<string, (typeof lib.HeadingLevel)[keyof typeof lib.HeadingLevel]> = {
    h1: lib.HeadingLevel.HEADING_1,
    h2: lib.HeadingLevel.HEADING_2,
    h3: lib.HeadingLevel.HEADING_3,
    h4: lib.HeadingLevel.HEADING_4,
    h5: lib.HeadingLevel.HEADING_5,
    h6: lib.HeadingLevel.HEADING_6,
  };

  function walkList(list: HTMLElement, level: number): void {
    const ordered = list.tagName.toLowerCase() === 'ol';
    let index = 1;
    for (const li of Array.from(list.children)) {
      if (li.tagName.toLowerCase() !== 'li') continue;
      const runs: DocxTextRun[] = [];
      if (ordered) runs.push(new lib.TextRun({ text: `${index}. ` }));
      const nested: HTMLElement[] = [];
      for (const child of Array.from(li.childNodes)) {
        if (child.nodeType === Node.ELEMENT_NODE) {
          const tag = (child as HTMLElement).tagName.toLowerCase();
          if (tag === 'ul' || tag === 'ol') {
            nested.push(child as HTMLElement);
            continue;
          }
        }
        collectRuns(child, {}, lib, runs);
      }
      if (runs.length === 0) runs.push(new lib.TextRun({ text: '' }));
      result.push(
        new lib.Paragraph({
          children: runs,
          ...(ordered ? { indent: { left: 720 * (level + 1), hanging: 360 } } : { bullet: { level } }),
        }),
      );
      index += 1;
      for (const nestedList of nested) walkList(nestedList, level + 1);
    }
  }

  function walk(node: Node): void {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = node.textContent ?? '';
      if (text.trim()) result.push(new lib.Paragraph({ children: [new lib.TextRun({ text })] }));
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    const tag = element.tagName.toLowerCase();
    if (headingLevels[tag]) {
      result.push(new lib.Paragraph({ heading: headingLevels[tag], children: runsFor(element, {}, lib) }));
      return;
    }
    if (tag === 'p') {
      result.push(new lib.Paragraph({ children: runsFor(element, {}, lib) }));
      return;
    }
    if (tag === 'ul' || tag === 'ol') {
      walkList(element, 0);
      return;
    }
    if (tag === 'table') {
      for (const row of Array.from(element.querySelectorAll('tr'))) {
        const cells = Array.from(row.querySelectorAll(':scope > th, :scope > td')).map((cell) =>
          (cell.textContent ?? '').trim(),
        );
        result.push(new lib.Paragraph({ children: [new lib.TextRun({ text: cells.join('  |  ') })] }));
      }
      return;
    }
    if (tag === 'blockquote') {
      result.push(
        new lib.Paragraph({
          children: runsFor(element, { italics: true }, lib),
          indent: { left: 480 },
        }),
      );
      return;
    }
    if (tag === 'pre') {
      for (const line of (element.textContent ?? '').split('\n')) {
        result.push(new lib.Paragraph({ children: [new lib.TextRun({ text: line, font: 'Consolas' })] }));
      }
      return;
    }
    if (tag === 'div' || tag === 'section' || tag === 'article' || tag === 'main') {
      const hasBlockChildren = Array.from(element.children).some((child) =>
        /^(p|div|ul|ol|table|h[1-6]|blockquote|pre|section|article|main)$/i.test(child.tagName),
      );
      if (hasBlockChildren) {
        for (const child of Array.from(element.childNodes)) walk(child);
      } else {
        result.push(new lib.Paragraph({ children: runsFor(element, {}, lib) }));
      }
      return;
    }
    if (/^(span|strong|b|em|i|u|s|code|a|br)$/i.test(tag)) {
      result.push(new lib.Paragraph({ children: runsFor(element, {}, lib) }));
      return;
    }
    // Unknown wrapper: recurse to avoid dropping visible text.
    for (const child of Array.from(element.childNodes)) walk(child);
  }

  for (const child of Array.from(root.childNodes)) walk(child);
  if (result.length === 0) result.push(new lib.Paragraph({ text: '' }));
  return result;
}

/** Rebuild a basic .docx from the editable rich-text HTML. */
export async function buildDocxFromHtml(html: string): Promise<Uint8Array> {
  const lib = await loadDocxLib();
  const parsed = new DOMParser().parseFromString(`<div id="folio-docx-root">${html}</div>`, 'text/html');
  const root = parsed.getElementById('folio-docx-root') ?? parsed.body;
  const children = paragraphsFromHtml(root, lib);
  const document = new lib.Document({
    creator: 'Folio Desk',
    title: 'Folio Desk 基础编辑文档',
    description: 'Rebuilt by Folio Desk basic editor. Complex original formatting is not preserved.',
    sections: [{ properties: {}, children }],
  });
  const blob = await lib.Packer.toBlob(document);
  return new Uint8Array(await blob.arrayBuffer());
}
