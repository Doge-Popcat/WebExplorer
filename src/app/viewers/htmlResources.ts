import { dirname, parseHref } from '../lib/path';
import { getFileAt } from '../workspace/fs';

export interface PreparedHtmlPreview {
  html: string;
  loaded: string[];
  missing: string[];
}

function resolveLocal(fromFile: string, rawHref: string): { path: string } | null {
  const href = rawHref.trim();
  if (!href || href.startsWith('#') || /^(?:data:|blob:|javascript:|mailto:|tel:)/i.test(href)) return null;
  try {
    const parsed = parseHref(fromFile, href);
    if (parsed.external || !parsed.path) return null;
    return { path: parsed.path };
  } catch {
    return null;
  }
}

function blobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('无法读取本地资源'));
    reader.readAsDataURL(blob);
  });
}

async function readTextResource(workspace: FileSystemDirectoryHandle, path: string): Promise<string> {
  const handle = await getFileAt(workspace, path);
  return await (await handle.getFile()).text();
}

async function readDataUrlResource(workspace: FileSystemDirectoryHandle, path: string): Promise<string> {
  const handle = await getFileAt(workspace, path);
  return await blobAsDataUrl(await handle.getFile());
}

async function inlineCss(
  css: string,
  cssPath: string,
  workspace: FileSystemDirectoryHandle,
  loaded: Set<string>,
  missing: Set<string>,
  depth: number,
): Promise<string> {
  if (depth > 4) return css;
  let output = css;
  // Resolve simple @import statements before url(...) references. Nested imports
  // are capped by depth and external/data imports are left alone.
  const imports = Array.from(css.matchAll(/@import\s+(?:url\(\s*)?(["']?)([^'");\s]+)\1\s*\)?\s*([^;]*);/gi));
  for (const match of imports) {
    const resolved = resolveLocal(cssPath, match[2]);
    if (!resolved) continue;
    try {
      const nested = await inlineCss(
        await readTextResource(workspace, resolved.path),
        resolved.path,
        workspace,
        loaded,
        missing,
        depth + 1,
      );
      const media = match[3].trim();
      const replacement = media ? `@media ${media} {\n${nested}\n}` : nested;
      output = output.replace(match[0], () => replacement);
      loaded.add(resolved.path);
    } catch {
      missing.add(resolved.path);
      output = output.replace(match[0], '');
    }
  }
  const urls = Array.from(output.matchAll(/url\(\s*(["']?)([^'")]+)\1\s*\)/gi));
  for (const match of urls) {
    const href = match[2].trim();
    if (!href || /^(?:data:|blob:|#)/i.test(href)) continue;
    const resolved = resolveLocal(cssPath, href);
    if (!resolved) continue;
    try {
      const dataUrl = await readDataUrlResource(workspace, resolved.path);
      output = output.replace(match[0], () => `url("${dataUrl}")`);
      loaded.add(resolved.path);
    } catch {
      missing.add(resolved.path);
    }
  }
  return output;
}

/**
 * Turn a workspace-relative HTML document into a self-contained srcdoc string:
 * linked stylesheets and their url() assets become inline/data URLs, as do
 * images/audio/video/poster references. This is what makes local CSS show up
 * in the sandboxed HTML preview, where relative URLs cannot resolve by themselves.
 */
export async function prepareHtmlPreview(
  source: string,
  htmlPath: string,
  workspace: FileSystemDirectoryHandle,
): Promise<PreparedHtmlPreview> {
  const doc = new DOMParser().parseFromString(source, 'text/html');
  const loaded = new Set<string>();
  const missing = new Set<string>();

  for (const link of Array.from(doc.querySelectorAll<HTMLLinkElement>('link[href]'))) {
    const rel = link.getAttribute('rel')?.toLowerCase().split(/\s+/) ?? [];
    if (!rel.includes('stylesheet')) continue;
    const resolved = resolveLocal(htmlPath, link.getAttribute('href') ?? '');
    if (!resolved) continue;
    try {
      const css = await readTextResource(workspace, resolved.path);
      const inlined = await inlineCss(css, resolved.path, workspace, loaded, missing, 0);
      const style = doc.createElement('style');
      if (link.media) style.media = link.media;
      style.dataset.folioFrom = resolved.path;
      style.textContent = inlined;
      link.replaceWith(style);
      loaded.add(resolved.path);
    } catch {
      missing.add(resolved.path);
      link.remove();
    }
  }

  for (const style of Array.from(doc.querySelectorAll<HTMLStyleElement>('style'))) {
    if (style.dataset.folioFrom) continue;
    style.textContent = await inlineCss(style.textContent ?? '', htmlPath, workspace, loaded, missing, 0);
  }

  const urlAttributes = ['src', 'poster', 'srcset'];
  for (const element of Array.from(doc.querySelectorAll('*'))) {
    for (const attribute of urlAttributes) {
      const raw = element.getAttribute(attribute);
      if (!raw) continue;
      const candidates = attribute === 'srcset'
        ? raw.split(',').map((part) => part.trim().split(/\s+/)[0]).filter(Boolean)
        : [raw];
      for (const candidate of candidates) {
        const resolved = resolveLocal(htmlPath, candidate);
        if (!resolved) continue;
        try {
          const dataUrl = await readDataUrlResource(workspace, resolved.path);
          if (attribute === 'srcset') {
            element.setAttribute('srcset', raw.replace(candidate, () => dataUrl));
          } else {
            element.setAttribute(attribute, dataUrl);
          }
          loaded.add(resolved.path);
          if (attribute === 'srcset') break;
        } catch {
          missing.add(resolved.path);
        }
      }
    }
    const inlineStyle = element.getAttribute('style');
    if (inlineStyle && /url\(/i.test(inlineStyle)) {
      element.setAttribute(
        'style',
        await inlineCss(inlineStyle, htmlPath, workspace, loaded, missing, 0),
      );
    }
  }

  return {
    html: `<!doctype html>\n${doc.documentElement.outerHTML}`,
    loaded: Array.from(loaded),
    missing: Array.from(missing),
  };
}
