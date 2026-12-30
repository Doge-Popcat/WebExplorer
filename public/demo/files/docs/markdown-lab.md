# Markdown 实验室

Markdown 由 **Rust / WebAssembly** 引擎（`pulldown-cmark` + `ammonia`）渲染。[返回指南](guide.md)

## 文本格式

这里有 **加粗**、*斜体*、~~删除线~~、`inline code` 和 [外部链接](https://developer.mozilla.org/zh-CN/docs/Web) 。

> 一段引用：好的工具应该安静、快速，并且把数据留在用户手中。

## 数学公式

行内公式：$E = mc^2$、$\alpha + \beta = \gamma$，也可以写成 \(a^2 + b^2 = c^2\)。

带空格定界符的导出写法也会渲染：($\alpha $ 为实数)。

行内公式里的对齐环境也会自动转换为 KaTeX 可渲染的形式：$\left\{ \begin{align} & x=\varphi (t) \\ & y=\psi (t) \\ \end{align} \right.$。

裸 `\mathop` 运算符与尾部空格的导出公式：${{A}_{i}}\bigcap {{A}_{j}}=\varnothing, i\ne j ,\underset{i=1}{\overset{n}{\mathop \bigcup }}\,=\Omega $。

$$

\int_0^1 x^2 \, dx = \frac{1}{3}

$$

\[
\sum_{i=1}^{n} i = \frac{n(n+1)}{2}
\]

代码里的 `$x$` 和 `\(x\)` 不会被渲染。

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
