import init, { render_markdown } from '../../generated/md-engine/folio_md_engine';
import { normalizeTexDelimiters } from './tex';

let engineReady: Promise<unknown> | null = null;

/** Loads the tiny Rust/WASM module once and reuses the instance. */
export async function renderMarkdown(
  source: string,
  options: { breaks: boolean; allowRawHtml: boolean },
): Promise<string> {
  if (!engineReady) engineReady = init();
  await engineReady;
  return render_markdown(normalizeTexDelimiters(source), options.breaks, options.allowRawHtml);
}
