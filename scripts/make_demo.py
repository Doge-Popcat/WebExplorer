"""Create the built-in demo workspace files copied to public/demo/files.

Run with the bundled runtime Python (python-docx, python-pptx, openpyxl, Pillow).
"""
from pathlib import Path
import json
from PIL import Image, ImageDraw, ImageFont
import math

from docx import Document
from docx.shared import Pt as DocxPt, RGBColor as DocxRGB
from openpyxl import Workbook
from openpyxl.styles import Font as XlFont, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.text import PP_ALIGN

ROOT = Path(__file__).resolve().parent.parent
FILES = ROOT / "public" / "demo" / "files"
FILES.mkdir(parents=True, exist_ok=True)

for d in ["docs", "src", "data", "assets", "office"]:
    (FILES / d).mkdir(parents=True, exist_ok=True)


def write(rel: str, content: str) -> None:
    target = FILES / rel
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_text(content, encoding="utf-8", newline="\n")


write(
    "README.md",
    """# Folio Desk 示例工作区

> 一个小型、完全在浏览器内运行的本地文件工作台。此目录里的文件都由 OPFS 虚拟文件系统保存，不会上传到任何地方。

## 从这里开始

1. 在左侧目录树里点击 **`docs/guide.md`**，试试目录内的相对链接。
2. 打开 **`src/index.html`**，在“阅读 / 编辑”之间切换；开启“HTML 预览允许脚本”后，预览页里的按钮就可以交互。
3. 打开 **`src/hello.js`** 或 **`src/styles.css`** 直接编辑，按 `Ctrl+S` 写回文件。
4. 打开 **`office/`** 里的 Word、Excel、PowerPoint 示例，体验浏览器内的基础编辑。

![Folio Desk 的插画](assets/风景插画.png)

## 这个示例包含

| 类型 | 示例文件 | 可以做什么 |
| --- | --- | --- |
| Markdown | `README.md`、`docs/guide.md` | 阅读、编辑、跳转相对链接 |
| HTML | `src/index.html` | 阅读 / 源码编辑、隔离预览 |
| 代码 | `src/hello.js`、`src/styles.css` | 语法高亮、括号闭合、自动缩进 |
| 图片 | `assets/风景插画.png`、`assets/folio-mark.svg` | 缩放、旋转、适应窗口 |
| Office | `office/` 下的 docx / xlsx / pptx | 基础查看与编辑 |
| 数据 | `data/sample.json`、`data/notes.txt` | 文本编辑与保存 |

## 关于保存

- 编辑器修改后按 **`Ctrl+S`**；未保存的标签页会显示小圆点。
- 右键点击文件或文件夹可以新建、重命名、创建副本、下载、删除和复制路径。
- 删除是真实的文件系统删除，**不进入 Windows 回收站**。在真实文件夹里操作重要文件前，请先备份。

---

*Folio Desk 的所有功能都在一个浏览器标签页内运行，没有额外窗口、没有端口服务。*
""",
)

write(
    "docs/guide.md",
    """# 使用指南

返回 [示例首页](../README.md) · 查看 [Markdown 功能展示](markdown-lab.md)

## 打开自己的文件夹

把 Windows 资源管理器里的**文件夹**拖到 Folio Desk 页面中，或在欢迎页点击“打开文件夹”。浏览器会询问文件夹访问权限，授权后左侧会显示目录树。

> 浏览器不会把本机绝对路径交给网页，所以 Folio Desk 能编辑你授权的文件夹，却不能偷偷地把文件路径交给外部程序。

## 编辑与保存

- 文本和代码使用 CodeMirror 编辑器，支持语法高亮、括号自动闭合、自动缩进和多光标等基础能力。
- Markdown 和 HTML 可以点击右上角的 **阅读 / 编辑** 切换。
- 按 `Ctrl+S` 保存；在设置里可以开启自动保存。
- 关闭有未保存修改的标签页时，会先询问你。

## 快捷操作

| 快捷键 | 作用 |
| --- | --- |
| `Ctrl+S` | 保存当前文件 |
| `Ctrl+F` | 在当前代码文件内搜索 |
| `Esc` | 关闭菜单或对话框 |
| 右键文件 | 打开上下文菜单 |

## 同一工作区的其他文件

- [HTML 交互演示](../src/index.html)
- [JavaScript 示例](../src/hello.js)
- [季度预算表示例](../office/预算表.xlsx)
- [示例矢量图](../assets/folio-mark.svg)

## 注意事项

1. 文件夹的访问授权由浏览器管理，重启后可能需要再次确认。
2. Office 示例是**基础编辑器**，不是桌面 Office 的完整替代品；复杂格式请在保存前备份。
3. 编辑真实文件夹前，建议先复制一份测试。
""",
)

write(
    "docs/markdown-lab.md",
    """# Markdown 实验室

Markdown 由 **Rust / WebAssembly** 引擎（`pulldown-cmark` + `ammonia`）渲染。[返回指南](guide.md)

## 文本格式

这里有 **加粗**、*斜体*、~~删除线~~、`inline code` 和 [外部链接](https://developer.mozilla.org/zh-CN/docs/Web) 。

> 一段引用：好的工具应该安静、快速，并且把数据留在用户手中。

## 任务列表

- [x] 递归读取工作区目录
- [x] 用 CodeMirror 编辑文本和代码
- [x] 用 pulldown-cmark 渲染 Markdown
- [ ] 把本机绝对路径交给 PotPlayer（受浏览器沙箱限制）

## 代码块

```typescript
interface FileNode {
  name: string;
  kind: 'file' | 'directory';
}

function greet(node: FileNode): string {
  return `Hello, ${node.name}!`;
}
```

```rust
fn is_safe(tag: &str) -> bool {
    !tag.contains("script") && !tag.contains("iframe")
}
```

## 表格

| 格式 | 阅读 | 编辑 | 说明 |
| :--- | :---: | :---: | :--- |
| Markdown | ✅ | ✅ | Rust 引擎渲染 |
| HTML | ✅ | ✅ | sandbox iframe |
| 图片 | ✅ | — | 缩放与旋转 |
| Office | ✅ | 基础 | 浏览器纯 JS 库 |

## 本地图片

![Folio Desk 矢量图](../assets/folio-mark.svg)

## 原始 HTML 测试

默认情况下这段原始 HTML 不会生效：<span style="color:#b45309" onclick="alert('xss')">原始 HTML</span>。

在设置中开启“Markdown 原始 HTML”后，安全的白名单标签会显示，但事件处理器与脚本仍会被 Rust 端的 ammonia 清洗掉。
""",
)

write(
    "data/sample.json",
    """{
  "name": "Folio Desk",
  "version": "0.1.0",
  "localFirst": true,
  "features": ["explorer", "editor", "markdown", "office-basic"],
  "memoryPolicy": { "loadOnDemand": true, "disposeOnTabSwitch": true }
}
""",
)

write(
    "data/notes.txt",
    """读书笔记
========

1. 把文件留在本机。
2. 打开才加载，关闭就释放。
3. 修改前先备份，删除前要确认。

小提示：在这里随便改点文字，然后按 Ctrl+S。
""",
)

write(
    "src/hello.js",
    """// 一个可以随意试验的小脚本
const workspace = {
  name: 'Folio Desk',
  localFirst: true,
  capabilities: ['explorer', 'editor', 'preview', 'office'],
};

function summarize({ name, capabilities }) {
  return `${name} 支持：${capabilities.join('、')}`;
}

export function boot() {
  const title = summarize(workspace);
  console.log(title);
  return title;
}

boot();
""",
)

write(
    "src/styles.css",
    """:root {
  --accent: #4f46e5;
  --surface: #ffffff;
  --text: #1f2937;
}

.card {
  border: 1px solid color-mix(in srgb, var(--accent) 25%, transparent);
  border-radius: 18px;
  background: linear-gradient(145deg, #eef2ff, #ecfeff);
  padding: 28px;
  color: var(--text);
  box-shadow: 0 18px 45px rgb(79 70 229 / 12%);
}

.card h1 {
  margin: 0 0 8px;
  letter-spacing: -0.03em;
}
""",
)

write(
    "src/index.html",
    """<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Folio Desk · HTML 预览示例</title>
<style>
  :root { color-scheme: light; font-family: "Segoe UI", "Microsoft YaHei", sans-serif; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: radial-gradient(circle at 15% 10%, #e0e7ff, transparent 45%), linear-gradient(135deg, #f8fafc, #ecfeff); color: #172033; }
  .card { width: min(620px, 88vw); padding: 38px; border-radius: 28px; background: #ffffffee; box-shadow: 0 30px 75px #0f172a1c; border: 1px solid #ffffff; }
  .eyebrow { font-size: 12px; letter-spacing: .18em; text-transform: uppercase; color: #4f46e5; font-weight: 700; }
  h1 { margin: 10px 0 12px; font-size: clamp(32px, 7vw, 54px); letter-spacing: -0.04em; line-height: 1.05; }
  p { line-height: 1.75; color: #475569; }
  button { margin-top: 18px; border: 0; border-radius: 999px; padding: 12px 22px; background: #4f46e5; color: white; font: inherit; font-weight: 600; cursor: pointer; box-shadow: 0 10px 24px #4f46e544; }
  button:hover { background: #4338ca; }
  #status { min-height: 1.6em; margin-top: 14px; font-size: 14px; color: #0f766e; font-weight: 600; }
</style>
</head>
<body>
  <main class="card">
    <div class="eyebrow">FOLIO DESK · LOCAL DEMO</div>
    <h1>这份 HTML 在浏览器里运行。</h1>
    <p>切换到编辑模式可以修改源码；预览在隔离的 sandbox 页面中渲染。默认不执行脚本，你可以在“设置 → 渲染”里明确允许后再次预览。</p>
    <button id="action" type="button">点我一下</button>
    <div id="status">脚本尚未运行（如果按钮没有反应，请到设置开启 HTML 预览脚本）。</div>
  </main>
  <script>
    const button = document.getElementById('action');
    const status = document.getElementById('status');
    let count = 0;
    button.addEventListener('click', () => {
      count += 1;
      status.textContent = `脚本运行成功：你点了 ${count} 次。`;
    });
  </script>
</body>
</html>
""",
)

write(
    "assets/folio-mark.svg",
    """<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 720 420" role="img" aria-label="Folio Desk 标志">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stop-color="#312e81"/>
      <stop offset="1" stop-color="#0891b2"/>
    </linearGradient>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="140%">
      <feDropShadow dx="0" dy="18" stdDeviation="18" flood-color="#0f172a" flood-opacity=".28"/>
    </filter>
  </defs>
  <rect x="20" y="20" width="680" height="380" rx="48" fill="url(#bg)"/>
  <circle cx="90" cy="64" r="150" fill="#ffffff" opacity=".08"/>
  <circle cx="658" cy="356" r="180" fill="#ffffff" opacity=".07"/>
  <g filter="url(#shadow)">
    <rect x="186" y="126" width="140" height="56" rx="18" fill="#ffffff" opacity=".9"/>
    <rect x="168" y="158" width="390" height="188" rx="28" fill="#ffffff"/>
    <rect x="200" y="190" width="326" height="124" rx="14" fill="#eef2ff"/>
    <rect x="228" y="214" width="170" height="12" rx="6" fill="#4f46e5"/>
    <rect x="228" y="241" width="232" height="12" rx="6" fill="#6366f1" opacity=".72"/>
    <rect x="228" y="268" width="126" height="12" rx="6" fill="#06b6d4" opacity=".8"/>
  </g>
  <text x="360" y="383" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Microsoft YaHei, sans-serif" font-size="20" font-weight="600" letter-spacing="2">FOLIO DESK</text>
</svg>
""",
)


def make_png() -> None:
    w, h = 1280, 800
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        for x in range(w):
            t = x / w
            u = y / h
            r = int(30 + 70 * t + 40 * (1 - u))
            g = int(50 + 120 * (1 - t) + 50 * u)
            b = int(130 + 95 * t)
            px[x, y] = (min(r, 255), min(g, 255), min(b, 255))
    overlay = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    d = ImageDraw.Draw(overlay)
    for i in range(9):
        cx = 170 + i * 128
        cy = 520 - int(140 * math.sin(i * 0.85) ** 2)
        r = 180 - i * 7
        d.ellipse((cx - r, cy - r, cx + r, cy + r), fill=(255, 255, 255, 14 + i * 3))
    d.ellipse((850, 110, 1120, 380), fill=(255, 218, 132, 195))
    d.polygon([(0, 610), (290, 330), (510, 560), (740, 300), (1040, 600), (1280, 420), (1280, 800), (0, 800)], fill=(18, 48, 95, 235))
    d.polygon([(0, 690), (330, 455), (590, 660), (890, 430), (1280, 690), (1280, 800), (0, 800)], fill=(10, 31, 68, 245))
    img = Image.alpha_composite(img.convert("RGBA"), overlay)
    d2 = ImageDraw.Draw(img)
    try:
        font = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 66)
        small = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 26)
    except OSError:
        font = ImageFont.load_default()
        small = ImageFont.load_default()
    d2.text((76, 64), "把想法留在本机", font=font, fill=(255, 255, 255, 255))
    d2.text((82, 160), "FOLIO DESK · LOCAL-FIRST WORKSPACE", font=small, fill=(224, 242, 255, 235))
    img.convert("RGB").save(FILES / "assets" / "风景插画.png", optimize=True)


def make_docx() -> None:
    doc = Document()
    styles = doc.styles
    normal = styles["Normal"]
    normal.font.name = "Microsoft YaHei"
    normal.font.size = DocxPt(11)
    title = doc.add_heading("Folio Desk 示例文档", level=0)
    doc.add_paragraph("一份可以在浏览器中阅读与基础编辑的 Word 文档。")
    doc.add_heading("这是一个标题", level=1)
    doc.add_paragraph("这份文档用来验证 docx-preview 的阅读效果，以及“基础编辑模式”的文字往返。")
    p = doc.add_paragraph("支持")
    run = p.add_run("粗体、斜体与下划线")
    run.bold = True
    run.italic = True
    run.underline = True
    doc.add_heading("编辑清单", level=2)
    for item in ["阅读模式保留段落与基础样式", "编辑模式可修改文字", "保存前会提示复杂格式可能被简化"]:
        doc.add_paragraph(item, style="List Bullet")
    table = doc.add_table(rows=1, cols=3)
    table.style = "Light Shading Accent 1"
    for i, text in enumerate(["格式", "浏览器内处理", "备注"]):
        table.rows[0].cells[i].text = text
    for row in [("DOCX", "docx-preview / mammoth / docx", "基础编辑"), ("XLSX", "ExcelJS", "单元格"), ("PPTX", "JSZip + OOXML", "文本近似预览")]:
        cells = table.add_row().cells
        for i, text in enumerate(row):
            cells[i].text = text
    doc.add_paragraph("提示：保存真实的重要文档前请先备份原件。编辑模式会重建文档结构。")
    doc.core_properties.title = "Folio Desk 示例文档"
    doc.save(FILES / "office" / "项目说明.docx")


def make_xlsx() -> None:
    wb = Workbook()
    ws = wb.active
    ws.title = "季度预算"
    headers = ["类别", "一月", "二月", "三月", "合计"]
    for c, header in enumerate(headers, 1):
        cell = ws.cell(row=1, column=c, value=header)
        cell.font = XlFont(bold=True, color="FFFFFF")
        cell.fill = PatternFill("solid", fgColor="4F46E5")
        cell.alignment = Alignment(horizontal="center")
    rows = [
        ("设计", 12000, 15000, 13000),
        ("开发", 28000, 30000, 32500),
        ("测试", 8000, 8500, 9000),
        ("运营", 5000, 6000, 5500),
    ]
    for r, row in enumerate(rows, 2):
        for c, value in enumerate(row, 1):
            ws.cell(row=r, column=c, value=value)
            if c > 1:
                ws.cell(row=r, column=c).number_format = '#,##0'
        ws.cell(row=r, column=5, value=f"=SUM(B{r}:D{r})").number_format = '#,##0'
    ws.cell(row=6, column=1, value="总计").font = XlFont(bold=True)
    for c in range(2, 6):
        col = get_column_letter(c)
        ws.cell(row=6, column=c, value=f"=SUM({col}2:{col}5)").number_format = '#,##0'
        ws.cell(row=6, column=c).font = XlFont(bold=True)
    ws.column_dimensions["A"].width = 14
    for col in "BCDE":
        ws.column_dimensions[col].width = 15
    thin = Side(style="thin", color="D9D9E8")
    for row in ws.iter_rows(min_row=1, max_row=6, min_col=1, max_col=5):
        for cell in row:
            cell.border = Border(left=thin, right=thin, top=thin, bottom=thin)
    ws2 = wb.create_sheet("说明")
    ws2["A1"] = "Folio Desk 预算工作簿"
    ws2["A1"].font = XlFont(bold=True, size=14)
    ws2["A3"] = "尝试修改 B2 单元格的数值，然后按保存；公式由 Excel/WPS 打开时重新计算。"
    ws2.column_dimensions["A"].width = 90
    wb.save(FILES / "office" / "预算表.xlsx")


def make_pptx() -> None:
    prs = Presentation()
    prs.slide_width = Inches(13.333)
    prs.slide_height = Inches(7.5)
    blank = prs.slide_layouts[6]

    def add_bg(slide, color):
        fill = slide.background.fill
        fill.solid()
        fill.fore_color.rgb = RGBColor.from_string(color)

    def textbox(slide, l, t, w, h, text, size, color, bold=False):
        box = slide.shapes.add_textbox(Inches(l), Inches(t), Inches(w), Inches(h))
        tf = box.text_frame
        tf.word_wrap = True
        p = tf.paragraphs[0]
        p.text = text
        p.font.size = Pt(size)
        p.font.bold = bold
        p.font.color.rgb = RGBColor.from_string(color)
        p.font.name = "Microsoft YaHei"
        return box

    s = prs.slides.add_slide(blank)
    add_bg(s, "172554")
    textbox(s, 0.9, 2.1, 11.5, 1.1, "Folio Desk", 60, "FFFFFF", True)
    textbox(s, 1.0, 3.55, 11.0, 0.9, "浏览器里的本地文件工作台", 32, "A5F3FC")
    textbox(s, 1.0, 5.75, 11.0, 0.6, "LOCAL-FIRST · PRIVATE BY DEFAULT", 18, "93C5FD")

    s = prs.slides.add_slide(blank)
    add_bg(s, "F8FAFC")
    textbox(s, 0.9, 0.65, 11.2, 1.0, "一个标签页，完成这些事", 38, "1E1B4B", True)
    bullets = [
        "拖入文件夹，像资源管理器一样浏览",
        "编辑代码、Markdown、HTML，按需加载高亮引擎",
        "查看图片与浏览器原生支持的电影/视频",
        "在浏览器中基础编辑 docx / xlsx / pptx",
    ]
    for i, bullet in enumerate(bullets):
        box = s.shapes.add_textbox(Inches(1.1), Inches(2.0 + i * 0.92), Inches(11.0), Inches(0.7))
        p = box.text_frame.paragraphs[0]
        p.text = f"0{i + 1}   {bullet}"
        p.font.size = Pt(25)
        p.font.color.rgb = RGBColor.from_string("334155")
        p.font.name = "Microsoft YaHei"

    s = prs.slides.add_slide(blank)
    add_bg(s, "0F766E")
    textbox(s, 1.0, 2.2, 11.0, 1.0, "少即是多。", 54, "FFFFFF", True)
    textbox(s, 1.0, 3.5, 11.0, 1.2, "只有被打开的能力才加载。\n文件不离开你的电脑。", 28, "CCFBF1")
    textbox(s, 1.0, 6.0, 11.0, 0.5, "编辑模式：直接点击文本修改；保存前请备份原始演示文稿。", 16, "99F6E4")

    prs.core_properties.title = "Folio Desk 示例演示"
    prs.save(FILES / "office" / "产品介绍.pptx")


def make_pdf() -> None:
    """Small six-page image PDF for the offline PDF.js demo and E2E tests."""
    pages = []
    palette = [("4F46E5", "EEF2FF"), ("0D9488", "DDFBF5"), ("B45309", "FFF2DD"),
               ("BE185D", "FFE8F2"), ("1D4ED8", "E6F0FF"), ("111827", "EEF1F6")]
    for index, (ink, paper) in enumerate(palette):
        w, h = 900, 1270
        img = Image.new("RGB", (w, h), f"#{paper}")
        d = ImageDraw.Draw(img)
        d.rectangle((0, 0, w, 22), fill=f"#{ink}")
        d.rounded_rectangle((72, 96, 828, 1174), radius=32, fill="#ffffff")
        try:
            big = ImageFont.truetype(r"C:\Windows\Fonts\msyhbd.ttc", 62)
            mid = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 30)
            small = ImageFont.truetype(r"C:\Windows\Fonts\msyh.ttc", 23)
        except OSError:
            big = ImageFont.load_default(); mid = big; small = big
        d.text((124, 156), "Folio Desk 示例报告", font=mid, fill=f"#{ink}")
        d.text((124, 246), f"第 {index + 1} 页 / 共 {len(palette)} 页", font=big, fill="#111827")
        d.text((126, 365), "PDF 阅读器 · 每行 1 / 2 / 3 页视图", font=mid, fill=f"#{ink}")
        lines = [
            "这一页用于验证浏览器内 PDF 阅读、页面缩略布局与缩放控制。",
            "PDF.js 在扩展页面中按需加载，只有打开 PDF 文件时才会使用。",
            "文本渲染、翻页和高 DPI 画布都在本机浏览器里完成。",
            "",
            "提示：工具栏可以切换每行显示 1、2 或 3 页。",
        ]
        y = 500
        for line in lines:
            d.text((126, y), line, font=small, fill="#334155")
            y += 57
        d.rounded_rectangle((124, 870, 780, 1010), radius=22, fill=f"#{paper}")
        d.text((154, 908), f"SECTION {index + 1:02d}", font=small, fill=f"#{ink}")
        d.text((154, 944), "全部在浏览器内运行", font=mid, fill="#1F2937")
        d.text((126, 1112), "FOLIO DESK · LOCAL-FIRST WORKSPACE", font=small, fill="#94A3B8")
        pages.append(img)
    pages[0].save(FILES / "docs" / "示例报告.pdf", save_all=True, append_images=pages[1:], resolution=110.0)


def make_notebook() -> None:
    nb_dir = FILES / "notebooks"
    nb_dir.mkdir(parents=True, exist_ok=True)
    notebook = {
        "cells": [
            {
                "cell_type": "markdown",
                "metadata": {},
                "source": [
                    "# Jupyter Notebook 示例\n",
                    "\n",
                    "这是一个保存在工作区的 `.ipynb` 文件。**Folio Desk** 使用 Rust 渲染 Markdown 单元、用高亮引擎显示代码单元，并在 Companion 可用时连接本机 IPython 内核。\n",
                    "\n",
                    "> 阅读 Notebook 不需要启动内核；点击代码单元右侧的“运行”才会把代码发送给内核。\n",
                    "\n",
                    "数学公式示例：$E = mc^2$。\n",
                    "\n",
                    "$$\n",
                    "\\int_0^1 x^2 \\, dx = \\frac{1}{3}\n",
                    "$$\n",
                ],
            },
            {
                "cell_type": "code",
                "execution_count": 1,
                "metadata": {},
                "outputs": [
                    {"name": "stdout", "output_type": "stream", "text": ["Hello from the saved notebook output!\n"]},
                    {"data": {"text/plain": ["42"]}, "execution_count": 1, "metadata": {}, "output_type": "execute_result"},
                ],
                "source": ["print(\"Hello from the saved notebook output!\")\n", "6 * 7"],
            },
            {
                "cell_type": "markdown",
                "metadata": {},
                "source": ["## 试试 IPython 内核\n", "\n", "启动 `companion/folio-companion.exe` 后重新打开此文件，Folio Desk 会自动请求启动 IPython 内核。"],
            },
            {
                "cell_type": "code",
                "execution_count": None,
                "metadata": {},
                "outputs": [],
                "source": [
                    "import time\n",
                    "time.sleep(0.35)  # 让执行计时可见\n",
                    "name = \"Folio Desk\"\n",
                    "squares = [i * i for i in range(6)]\n",
                    "print(f\"IPython kernel says hello, {name}! 中文输入输出正常 ✅\")\n",
                    "squares",
                ],
            },
        ],
        "metadata": {
            "kernelspec": {"display_name": "Python 3 (ipykernel)", "language": "python", "name": "python3"},
            "language_info": {"name": "python", "version": "3.10"},
            "title": "Folio Desk Notebook 示例",
        },
        "nbformat": 4,
        "nbformat_minor": 5,
    }
    (nb_dir / "演示.ipynb").write_text(json.dumps(notebook, ensure_ascii=False, indent=1), encoding="utf-8", newline="\n")


if __name__ == "__main__":
    make_png()
    make_docx()
    make_xlsx()
    make_pptx()
    make_pdf()
    make_notebook()
    print("Demo files written:", sum(1 for _ in FILES.rglob("*") if _.is_file()))
