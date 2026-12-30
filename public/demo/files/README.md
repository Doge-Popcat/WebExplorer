# Folio Desk 示例工作区

> 一个小型、完全在浏览器内运行的本地文件工作台。此目录里的文件都由 OPFS 虚拟文件系统保存，不会上传到任何地方。

## 从这里开始

1. 打开后先在**全屏文件资源管理器**里双击 `docs` 进入，再双击 **`guide.md`** 试试目录内的相对链接；顶栏“资源管理器”可回到全屏视图。
2. 打开 **`src/index.html`**，在“阅读 / 编辑”之间切换；开启“HTML 预览允许脚本”后，预览页里的按钮就可以交互。
3. 打开 **`src/hello.js`** 或 **`src/styles.css`** 直接编辑，按 `Ctrl+S` 写回文件。
4. 打开 **`office/`** 里的 Word、Excel、PowerPoint 示例，体验浏览器内的基础编辑。
5. 打开 **`docs/示例报告.pdf`** 体验 PDF 阅读器，并在工具栏切换每行 1 / 2 / 3 页。
6. 打开 **`notebooks/演示.ipynb`** 可离线阅读已有输出；要运行代码单元，先启动可选的 `companion/folio-companion.exe`（本机 Python 需有 `jupyter_client` 与 `ipykernel`）。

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
| PDF | `docs/示例报告.pdf` | 每行 1 / 2 / 3 页布局、缩放/旋转/跳页、按需渲染 |
| Notebook | `notebooks/演示.ipynb` | Jupyter 单元阅读；可选真实 IPython 内核运行 |

## 关于保存

- 编辑器修改后按 **`Ctrl+S`**；未保存的标签页会显示小圆点。
- 全屏 Explorer 和编辑器侧栏的右键菜单都可以新建、重命名、创建副本、下载、删除和复制路径；顶部标签鼠标中键可关闭。
- 删除是真实的文件系统删除，**不进入 Windows 回收站**。在真实文件夹里操作重要文件前，请先备份。

---

*Folio Desk 的阅读、编辑与文件操作都在浏览器内运行；只有可选的 Notebook 内核桥 Companion 会在你手动启动后监听本机 127.0.0.1 的一个回环端口。*
