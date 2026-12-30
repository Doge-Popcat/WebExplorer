#![forbid(unsafe_code)]
//! Folio Desk's Markdown → HTML engine.
//!
//! All parsing and HTML generation happens in safe Rust. Raw HTML is removed
//! unless explicitly enabled, and the final output is always passed through an
//! allow-list HTML sanitizer before it reaches the browser.

use pulldown_cmark::{Event, Options, Parser, html};
use wasm_bindgen::prelude::*;

fn parser_options() -> Options {
    let mut options = Options::empty();
    options.insert(Options::ENABLE_TABLES);
    options.insert(Options::ENABLE_FOOTNOTES);
    options.insert(Options::ENABLE_STRIKETHROUGH);
    options.insert(Options::ENABLE_TASKLISTS);
    options.insert(Options::ENABLE_SMART_PUNCTUATION);
    options.insert(Options::ENABLE_MATH);
    options
}

fn sanitize(dirty: &str) -> String {
    ammonia::Builder::default()
        .add_tags(&["input"])
        .add_tag_attributes("input", &["type", "checked", "disabled"])
        // Fenced code blocks carry `language-*` classes. Class names are inert
        // CSS hooks; allowing them lets highlight.js color code on demand.
        .add_tag_attributes("code", &["class"])
        // pulldown-cmark wraps math in <span class="math math-inline|display">;
        // the browser-side KaTeX pass reads these text-only placeholders.
        .add_tag_attributes("span", &["class"])
        .link_rel(Some("noopener noreferrer"))
        .clean(dirty)
        .to_string()
}

/// Render Markdown with CommonMark + GFM-style tables, task lists and footnotes.
///
/// `breaks`: turn single newlines into hard line breaks.
/// `allow_raw_html`: keep *sanitized* raw HTML from the source. When false,
/// raw HTML events are discarded before reaching the DOM.
#[wasm_bindgen]
pub fn render_markdown(source: &str, breaks: bool, allow_raw_html: bool) -> String {
    let parser = Parser::new_ext(source, parser_options()).filter_map(move |event| {
        if !allow_raw_html && matches!(event, Event::Html(_) | Event::InlineHtml(_)) {
            return None;
        }
        if breaks && matches!(event, Event::SoftBreak) {
            return Some(Event::HardBreak);
        }
        Some(event)
    });
    let mut rendered = String::with_capacity(source.len() + source.len() / 3);
    html::push_html(&mut rendered, parser);
    sanitize(&rendered)
}

#[wasm_bindgen]
pub fn engine_version() -> String {
    env!("CARGO_PKG_VERSION").to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn renders_basic_markdown() {
        let html = render_markdown("# Hello\n\n**bold** and `code`", true, false);
        assert!(html.contains("<h1>Hello</h1>"));
        assert!(html.contains("<strong>bold</strong>"));
        assert!(html.contains("<code>code</code>"));
    }

    #[test]
    fn renders_tables_tasklists_and_links() {
        let source = "| A | B |\n|---|---|\n| 1 | 2 |\n\n- [x] done\n- [ ] todo\n\n[site](https://example.com)";
        let html = render_markdown(source, true, false);
        assert!(html.contains("<table>"));
        assert!(html.contains("type=\"checkbox\""));
        assert!(html.contains("rel=\"noopener noreferrer\""));
    }

    #[test]
    fn keeps_language_classes_on_code_blocks() {
        let html = render_markdown("```typescript\nconst x: number = 1;\n```", true, false);
        assert!(html.contains("<pre><code class=\"language-typescript\">"));
    }

    #[test]
    fn strips_raw_html_when_disabled() {
        let source = "<script>alert('x')</script><img src=x onerror=alert(1)>\n\nHello";
        let html = render_markdown(source, true, false);
        assert!(!html.contains("<script"));
        assert!(!html.contains("onerror"));
        assert!(html.contains("Hello"));
    }

    #[test]
    fn sanitizes_raw_html_when_enabled() {
        let source = "<b onclick=\"alert(1)\">safe</b><script>alert(1)</script><img src=x onerror=alert(2)>";
        let html = render_markdown(source, true, true);
        assert!(html.contains("<b>safe</b>"));
        assert!(!html.contains("script"));
        assert!(!html.contains("onerror"));
        assert!(!html.contains("onclick"));
    }

    #[test]
    fn removes_javascript_links() {
        let html = render_markdown("[click](javascript:alert(1))", true, true);
        assert!(!html.to_lowercase().contains("javascript:"));
    }

    #[test]
    fn optional_hard_breaks() {
        let html = render_markdown("line one\nline two", false, false);
        assert!(!html.contains("<br"));
        let broken = render_markdown("line one\nline two", true, false);
        assert!(broken.contains("<br"));
    }

    #[test]
    fn renders_math_placeholders_and_skips_code() {
        let source = "Inline $a^2 + b^2 = c^2$ and `$not math$`.\n\n$$\n\\frac{a}{b}\n$$";
        let html = render_markdown(source, true, false);
        assert!(html.contains(r#"<span class="math math-inline">a^2 + b^2 = c^2</span>"#));
        assert!(html.contains(r#"<span class="math math-display">"#));
        assert!(html.contains(r#"<code>$not math$</code>"#));
        assert!(html.contains("\\frac{a}{b}"));
    }
}
