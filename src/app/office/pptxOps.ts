import JSZip from 'jszip';
import { normalizePath } from '../lib/path';

const P_NS = 'http://schemas.openxmlformats.org/presentationml/2006/main';
const A_NS = 'http://schemas.openxmlformats.org/drawingml/2006/main';
const R_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

export interface PptxRun {
  index: number;
  text: string;
  bold: boolean;
  italic: boolean;
  color: string;
  fontPt: number;
}

export interface PptxParagraph {
  align: 'left' | 'center' | 'right' | 'justify';
  runs: PptxRun[];
}

export interface PptxShape {
  left: number;
  top: number;
  width: number;
  height: number;
  fill?: string;
  anchor: 'top' | 'middle' | 'bottom';
  paragraphs: PptxParagraph[];
}

export interface PptxPicture {
  left: number;
  top: number;
  width: number;
  height: number;
  /** Data URL for browser-decodable formats; null means the format is shown as a placeholder. */
  src: string | null;
  name: string;
}

export interface PptxSlide {
  index: number;
  path: string;
  title: string;
  background: string;
  shapes: PptxShape[];
  pictures: PptxPicture[];
}

export interface PptxModel {
  widthEmu: number;
  heightEmu: number;
  slides: PptxSlide[];
}

export function pptxEditKey(slidePath: string, nodeIndex: number): string {
  return `${slidePath}#${nodeIndex}`;
}

export function splitPptxEditKey(key: string): { slidePath: string; nodeIndex: number } | null {
  const hash = key.lastIndexOf('#');
  if (hash < 1) return null;
  const nodeIndex = Number(key.slice(hash + 1));
  if (!Number.isInteger(nodeIndex) || nodeIndex < 0) return null;
  return { slidePath: key.slice(0, hash), nodeIndex };
}

const PICTURE_MIME: Record<string, string> = {
  png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', jfif: 'image/jpeg', gif: 'image/gif',
  webp: 'image/webp', bmp: 'image/bmp', ico: 'image/x-icon', avif: 'image/avif', svg: 'image/svg+xml',
};
const BROWSER_PICTURE_MIME = new Set(Object.values(PICTURE_MIME));
const PICTURE_EXT = new Set([...Object.keys(PICTURE_MIME), 'tif', 'tiff', 'emf', 'wmf']);

function pictureMime(target: string): { mime: string; supported: boolean } | null {
  const ext = target.split('.').pop()?.toLowerCase() ?? '';
  if (!PICTURE_EXT.has(ext)) return null;
  const mime = PICTURE_MIME[ext];
  if (mime && BROWSER_PICTURE_MIME.has(mime)) return { mime, supported: true };
  return { mime: 'application/octet-stream', supported: false };
}

async function slideRelationships(zip: JSZip, slidePath: string): Promise<Map<string, string>> {
  const slash = slidePath.lastIndexOf('/');
  const relPath = `${slidePath.slice(0, slash)}/_rels/${slidePath.slice(slash + 1)}.rels`;
  const xml = await zip.file(relPath)?.async('string');
  const rels = new Map<string, string>();
  if (!xml) return rels;
  const doc = parseXml(xml);
  for (const rel of Array.from(doc.getElementsByTagName('Relationship'))) {
    const id = rel.getAttribute('Id');
    const target = rel.getAttribute('Target');
    if (!id || !target || rel.getAttribute('TargetMode') === 'External') continue;
    const resolved = target.startsWith('/')
      ? normalizePath(target.slice(1))
      : normalizePath(`${slidePath.slice(0, slash)}/${target}`);
    if (PICTURE_EXT.has(resolved.split('.').pop()?.toLowerCase() ?? '')) rels.set(id, resolved);
  }
  return rels;
}

function parseXml(text: string): Document {
  const doc = new DOMParser().parseFromString(text, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length > 0) throw new Error('OOXML 内容无法解析');
  return doc;
}

function firstByNs(parent: Element | Document, ns: string, local: string): Element | undefined {
  return Array.from(parent.getElementsByTagNameNS(ns, local))[0];
}

function solidFillColor(element: Element | undefined | null): string | undefined {
  if (!element) return undefined;
  const fill = firstByNs(element, A_NS, 'solidFill');
  if (!fill) return undefined;
  const rgb = firstByNs(fill, A_NS, 'srgbClr')?.getAttribute('val');
  if (rgb && /^[0-9a-fA-F]{6}$/.test(rgb)) return `#${rgb}`;
  return undefined;
}

function numAttr(element: Element | undefined | null, name: string): number | null {
  if (!element) return null;
  const value = Number(element.getAttribute(name));
  return Number.isFinite(value) ? value : null;
}

async function parseSlide(xmlText: string, index: number, path: string, zip: JSZip): Promise<PptxSlide> {
  const doc = parseXml(xmlText);
  const allTextNodes = Array.from(doc.getElementsByTagNameNS(A_NS, 't'));
  const indexByNode = new Map<Element, number>();
  allTextNodes.forEach((node, i) => indexByNode.set(node, i));
  const background =
    solidFillColor(firstByNs(doc, P_NS, 'bg')) ?? '#ffffff';
  const shapeTree = firstByNs(doc, P_NS, 'spTree');
  const shapes: PptxShape[] = [];
  const pictures: PptxPicture[] = [];
  if (shapeTree) {
    for (const shapeNode of Array.from(shapeTree.getElementsByTagNameNS(P_NS, 'sp'))) {
      const transform = firstByNs(shapeNode, A_NS, 'xfrm');
      const off = transform ? firstByNs(transform, A_NS, 'off') : undefined;
      const ext = transform ? firstByNs(transform, A_NS, 'ext') : undefined;
      const x = numAttr(off, 'x');
      const y = numAttr(off, 'y');
      const cx = numAttr(ext, 'cx');
      const cy = numAttr(ext, 'cy');
      if (x === null || y === null || cx === null || cy === null || cx <= 0 || cy <= 0) continue;
      const textBody = firstByNs(shapeNode, P_NS, 'txBody');
      const paragraphNodes = textBody ? Array.from(textBody.getElementsByTagNameNS(A_NS, 'p')) : [];
      const paragraphs: PptxParagraph[] = [];
      for (const pNode of paragraphNodes) {
        const pProps = Array.from(pNode.children).find(
          (child) => child.namespaceURI === A_NS && child.localName === 'pPr',
        );
        const defaultProps = pProps
          ? Array.from(pProps.getElementsByTagNameNS(A_NS, 'defRPr'))[0]
          : undefined;
        const algn = pProps?.getAttribute('algn');
        const align: PptxParagraph['align'] =
          algn === 'ctr' ? 'center' : algn === 'r' ? 'right' : algn === 'just' ? 'justify' : 'left';
        const runs: PptxRun[] = [];
        for (const textNode of Array.from(pNode.getElementsByTagNameNS(A_NS, 't'))) {
          const idx = indexByNode.get(textNode);
          if (idx === undefined) continue;
          const runParent = textNode.parentElement;
          const runProps =
            runParent?.namespaceURI === A_NS && runParent.localName === 'r'
              ? Array.from(runParent.children).find(
                  (child) => child.namespaceURI === A_NS && child.localName === 'rPr',
                )
              : undefined;
          const sizeFromRun = numAttr(runProps, 'sz');
          const sizeFromDefault = numAttr(defaultProps, 'sz');
          const fontPt = (sizeFromRun ?? sizeFromDefault ?? 1800) / 100;
          const color = solidFillColor(runProps) ?? solidFillColor(defaultProps) ?? '#1f2937';
          runs.push({
            index: idx,
            text: textNode.textContent ?? '',
            bold: runProps?.getAttribute('b') === '1' || runProps?.getAttribute('b') === 'true',
            italic: runProps?.getAttribute('i') === '1' || runProps?.getAttribute('i') === 'true',
            color,
            fontPt: fontPt > 0 ? fontPt : 18,
          });
        }
        if (runs.length > 0) paragraphs.push({ align, runs });
      }
      const props = Array.from(shapeNode.children).find(
        (child) => child.namespaceURI === P_NS && child.localName === 'spPr',
      );
      const bodyProps = textBody ? firstByNs(textBody, A_NS, 'bodyPr') : undefined;
      const anchorAttr = bodyProps?.getAttribute('anchor');
      const anchor = anchorAttr === 'ctr' ? 'middle' : anchorAttr === 'b' ? 'bottom' : 'top';
      const fill = solidFillColor(props);
      if (paragraphs.length === 0 && !fill) continue;
      shapes.push({
        left: x,
        top: y,
        width: cx,
        height: cy,
        fill,
        anchor,
        paragraphs,
      });
    }
    const rels = await slideRelationships(zip, path);
    for (const pictureNode of Array.from(shapeTree.getElementsByTagNameNS(P_NS, 'pic'))) {
      const props = Array.from(pictureNode.children).find(
        (child) => child.namespaceURI === P_NS && child.localName === 'spPr',
      );
      const transform = props ? firstByNs(props, A_NS, 'xfrm') : undefined;
      const off = transform ? firstByNs(transform, A_NS, 'off') : undefined;
      const ext = transform ? firstByNs(transform, A_NS, 'ext') : undefined;
      const x = numAttr(off, 'x');
      const y = numAttr(off, 'y');
      const cx = numAttr(ext, 'cx');
      const cy = numAttr(ext, 'cy');
      if (x === null || y === null || cx === null || cy === null || cx <= 0 || cy <= 0) continue;
      const blip = firstByNs(pictureNode, A_NS, 'blip');
      const rid = blip?.getAttributeNS(R_NS, 'embed') ?? blip?.getAttribute('r:embed');
      const target = rid ? rels.get(rid) : undefined;
      if (!target) continue;
      const mime = pictureMime(target);
      if (!mime) continue;
      const name = firstByNs(pictureNode, P_NS, 'cNvPr')?.getAttribute('name') ?? target.split('/').pop() ?? '图片';
      let src: string | null = null;
      if (mime.supported) {
        const base64 = await zip.file(target)?.async('base64');
        if (base64) src = `data:${mime.mime};base64,${base64}`;
      }
      pictures.push({ left: x, top: y, width: cx, height: cy, src, name });
    }
  }
  const title =
    shapes
      .flatMap((shape) => shape.paragraphs.flatMap((paragraph) => paragraph.runs.map((run) => run.text)))
      .join(' ')
      .trim()
      .slice(0, 48) || `幻灯片 ${index + 1}`;
  return { index, path, title, background, shapes, pictures };
}

async function slidePaths(zip: JSZip): Promise<string[]> {
  const presentation = await zip.file('ppt/presentation.xml')?.async('string');
  const relationships = await zip.file('ppt/_rels/presentation.xml.rels')?.async('string');
  if (presentation && relationships) {
    try {
      const presDoc = parseXml(presentation);
      const relDoc = parseXml(relationships);
      const rels = new Map<string, string>();
      for (const rel of Array.from(relDoc.getElementsByTagName('Relationship'))) {
        const id = rel.getAttribute('Id');
        const target = rel.getAttribute('Target');
        if (id && target) rels.set(id, target);
      }
      const paths: string[] = [];
      for (const entry of Array.from(presDoc.getElementsByTagNameNS(P_NS, 'sldId'))) {
        const rid = entry.getAttributeNS(R_NS, 'id') ?? entry.getAttribute('r:id');
        const target = rid ? rels.get(rid) : undefined;
        if (!target) continue;
        const path = target.startsWith('/')
          ? normalizePath(target.slice(1))
          : normalizePath(`ppt/${target}`);
        if (zip.file(path)) paths.push(path);
      }
      if (paths.length > 0) return paths;
    } catch {
      // Fall through to a numeric fallback for slightly unusual presentations.
    }
  }
  return Object.keys(zip.files)
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/.test(name))
    .sort((a, b) => Number(a.match(/(\d+)\.xml$/)![1]) - Number(b.match(/(\d+)\.xml$/)![1]));
}

/** Parse slide size, backgrounds and text shapes. This is a deliberately approximate text/layout preview. */
export async function loadPptxModel(bytes: ArrayBuffer): Promise<PptxModel> {
  const zip = await JSZip.loadAsync(bytes.slice(0));
  const presentationXml = await zip.file('ppt/presentation.xml')?.async('string');
  if (!presentationXml) throw new Error('不是有效的 PPTX：缺少 ppt/presentation.xml');
  const presDoc = parseXml(presentationXml);
  const size = firstByNs(presDoc, P_NS, 'sldSz');
  const widthEmu = numAttr(size, 'cx') ?? 12192000;
  const heightEmu = numAttr(size, 'cy') ?? 6858000;
  const paths = await slidePaths(zip);
  if (paths.length === 0) throw new Error('找不到幻灯片内容');
  const slides: PptxSlide[] = [];
  for (let i = 0; i < paths.length; i += 1) {
    const xml = await zip.file(paths[i])!.async('string');
    slides.push(await parseSlide(xml, i, paths[i], zip));
  }
  return { widthEmu, heightEmu, slides };
}

/**
 * Only the `<a:t>` text nodes referenced by edit keys are changed. Every other
 * part of the .pptx package (media, layouts, notes, charts) is passed through.
 */
export async function savePptxEdits(
  bytes: ArrayBuffer,
  edits: Record<string, string>,
): Promise<Uint8Array> {
  if (Object.keys(edits).length === 0) return new Uint8Array(bytes.slice(0));
  const zip = await JSZip.loadAsync(bytes.slice(0));
  const editsBySlide = new Map<string, Map<number, string>>();
  for (const [key, text] of Object.entries(edits)) {
    const parsed = splitPptxEditKey(key);
    if (!parsed) continue;
    if (!editsBySlide.has(parsed.slidePath)) editsBySlide.set(parsed.slidePath, new Map());
    editsBySlide.get(parsed.slidePath)!.set(parsed.nodeIndex, text);
  }
  for (const [path, slideEdits] of editsBySlide) {
    const file = zip.file(path);
    if (!file) continue;
    const doc = parseXml(await file.async('string'));
    const nodes = Array.from(doc.getElementsByTagNameNS(A_NS, 't'));
    let changed = false;
    for (const [index, text] of slideEdits) {
      if (nodes[index]) {
        nodes[index].textContent = text;
        changed = true;
      }
    }
    if (changed) zip.file(path, new XMLSerializer().serializeToString(doc));
  }
  return zip.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
}
