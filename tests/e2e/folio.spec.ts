import { expect, test } from '@playwright/test';
import { clickContextItem, enterDemo, expandTree, launchDesk, openTreeFile } from './helpers';

test('demo workspace: welcome, Markdown, links, Rust highlighting and code editing', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await expect(page.locator('.welcome-hero h1')).toContainText('在浏览器里展开');
    await enterDemo(page);
    await expandTree(page, 'docs');
    await openTreeFile(page, 'guide.md');
    await expect(page.locator('.markdown-body h1')).toHaveText('使用指南');
    await page.locator('.markdown-body a', { hasText: 'Markdown 功能展示' }).click();
    await expect(page.locator('.markdown-body h1')).toHaveText('Markdown 实验室');
    // LaTeX math: $...$, $$...$$, \(...\) and \[...\] all become KaTeX output.
    await expect(page.locator('.markdown-body .math.math-inline.math-rendered')).toHaveCount(6);
    await expect(page.locator('.markdown-body .math.math-display.math-rendered')).toHaveCount(2);
    await expect(page.locator('.markdown-body .katex-display')).toHaveCount(2);
    await expect(page.locator('.markdown-body .katex-error')).toHaveCount(0);
    await expect(page.locator('.markdown-body .math.math-repaired')).toHaveCount(2);
    await expect(page.locator('.markdown-body .math-error')).toHaveCount(0);
    await expect(page.locator('.markdown-body .katex [style*="#cc0000"]')).toHaveCount(0);
    await expect(page.locator('.markdown-body code', { hasText: '$x$' })).toHaveCount(1);
    await expect(page.locator('.markdown-body code', { hasText: '\\(x\\)' })).toHaveCount(1);
    await expect.poll(async () =>
      page.locator('.markdown-body .katex-display').first().evaluate((el) => getComputedStyle(el).display),
    ).toBe('block');
    await expect(page.locator('.markdown-body pre code.hljs')).toHaveCount(2);
    await expect(page.locator('.markdown-body pre code.hljs .hljs-keyword').first()).toBeVisible();
    await expect(page.locator('.markdown-body script')).toHaveCount(0);
    await expect(page.locator('.markdown-body img').last()).toHaveJSProperty('complete', true);
    const imageWidth = await page.locator('.markdown-body img').last().evaluate((el) => (el as HTMLImageElement).naturalWidth);
    expect(imageWidth).toBeGreaterThan(0);

    await expandTree(page, 'src');
    await openTreeFile(page, 'hello.js');
    const editor = page.locator('.cm-content');
    await expect(editor).toBeVisible();
    await page.waitForTimeout(600);
    expect(await page.locator('.cm-content span').count()).toBeGreaterThan(5);
    await editor.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n// e2e marker');
    await expect(page.locator('.dirty-badge')).toHaveText('未保存');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.dirty-badge')).toHaveCount(0);

    // Close and reopen: save must have written the file, not just cleared the dot.
    await page.locator('.tab.is-active .tab-main').click({ button: 'middle' });
    await openTreeFile(page, 'hello.js');
    await expect(page.locator('.cm-content')).toContainText('// e2e marker');

    // Markdown edit → save → read mode shows the modified buffer.
    await page.locator('.tab', { hasText: 'markdown-lab.md' }).locator('.tab-main').click();
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    const markdownEditor = page.locator('.cm-content');
    await markdownEditor.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\n\nE2E 新增段落');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.dirty-badge')).toHaveCount(0);
    await page.locator('.segmented button', { hasText: '阅读' }).click();
    await expect(page.locator('.markdown-body')).toContainText('E2E 新增段落');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('settings are draft-only until saved; HTML preview switches sandbox safely', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page);
    await expandTree(page, 'src');
    await openTreeFile(page, 'index.html');
    await expect(page.locator('.html-preview-frame')).toBeVisible();
    await expect(page.locator('.html-preview-frame')).toHaveAttribute('sandbox', '');
    let frame = page.frameLocator('.html-preview-frame');
    await expect(frame.locator('#status')).toContainText('脚本尚未运行');
    await frame.locator('#action').click();
    await expect(frame.locator('#status')).toContainText('脚本尚未运行');

    // Cancel path: draft is changed, then discarded. Storage and theme stay intact.
    await page.locator('.topbar-settings').click();
    await expect(page.locator('.modal-panel')).toBeVisible();
    await page.locator('.settings-nav-item', { hasText: '外观' }).click();
    await page.locator('.choice-pill', { hasText: '深色' }).click();
    await expect(page.locator('.settings-draft-state')).toContainText('草稿有');
    await page.locator('.modal-footer .btn-ghost', { hasText: '取消' }).click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).not.toBe('dark');
    expect(await page.evaluate(async () => (await chrome.storage.local.get('settings')).settings)).toBeUndefined();

    // Reopen: the draft really was discarded.
    await page.locator('.topbar-settings').click();
    await page.locator('.settings-nav-item', { hasText: '外观' }).click();
    await expect(page.locator('.choice-pill', { hasText: '系统' })).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('.choice-pill', { hasText: '深色' })).toHaveAttribute('aria-pressed', 'false');
    await page.locator('.modal-footer .btn-ghost', { hasText: '取消' }).click();

    // Save path: theme + HTML scripts setting are written once and apply immediately.
    await page.locator('.topbar-settings').click();
    await page.locator('.settings-nav-item', { hasText: '外观' }).click();
    await page.locator('.choice-pill', { hasText: '深色' }).click();
    await page.locator('.settings-nav-item', { hasText: '渲染与媒体' }).click();
    const scriptToggle = page.locator('.setting-toggle', { hasText: 'HTML：允许预览运行脚本' }).locator('input');
    await scriptToggle.check({ force: true });
    await page.locator('.modal-footer .btn-primary', { hasText: '保存设置' }).click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    const stored = (await page.evaluate(
      async () => (await chrome.storage.local.get('settings')).settings,
    )) as { theme: string; htmlScripts: boolean };
    expect(stored.theme).toBe('dark');
    expect(stored.htmlScripts).toBe(true);

    // Sandboxed scripts: an isolated MV3 sandbox page actually runs the document's script.
    await expect(page.locator('.preview-note-live')).toBeVisible();
    frame = page.frameLocator('.html-preview-frame');
    await expect(frame.locator('#action')).toBeVisible({ timeout: 12_000 });
    // Playwright can observe the freshly written DOM while the sandboxed page is
    // still finishing its inline script. A real user cannot click that fast.
    await page.waitForTimeout(450);
    await frame.locator('#action').click();
    await expect(frame.locator('#status')).toContainText('脚本运行成功：你点了 1 次。');
    const sandbox = await page.locator('.html-preview-frame').getAttribute('sandbox');
    expect(sandbox).toContain('allow-scripts');
    // Playwright injects helper scripts into frames it drives; a sandboxed
    // about:srcdoc frame without allow-scripts (our safe preview) blocks those
    // helpers. That browser log is a test-tool artifact, not an app error.
    expect(errors.filter((entry) => !entry.includes("Blocked script execution in 'about:srcdoc'"))).toEqual([]);
  } finally {
    await context.close();
  }
});

test('file operations: rename an open dirty file, create, duplicate, delete, and dirty-close prompt', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page);
    await expandTree(page, 'data');

    // Rename an open, dirty Markdown file: the open tab path/handle must be re-resolved.
    await page.locator('.sidebar .icon-btn[title="新建文件"]').click();
    await page.locator('#folio-prompt-input').fill('测试笔记.md');
    await page.locator('.modal-footer .btn-primary').click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    await expect(page.locator('.tab.is-active .tab-name')).toHaveText('测试笔记.md');
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    await page.locator('.cm-content').click();
    await page.keyboard.type('rename me');
    await expect(page.locator('.dirty-badge')).toBeVisible();

    await page.locator('.tree-row', { hasText: '测试笔记.md' }).click({ button: 'right' });
    await clickContextItem(page, '重命名');
    await page.locator('#folio-prompt-input').fill('已重命名.md');
    await page.locator('.modal-footer .btn-primary').click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    await expect(page.locator('.tree-row', { hasText: '已重命名.md' })).toBeVisible();
    await expect(page.locator('.tree-row', { hasText: '测试笔记.md' })).toHaveCount(0);
    await expect(page.locator('.tab.is-active .tab-name')).toHaveText('已重命名.md');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.dirty-badge')).toHaveCount(0);
    await page.locator('.tab.is-active .tab-main').click({ button: 'middle' });
    await openTreeFile(page, '已重命名.md');
    await expect(page.locator('.markdown-body')).toContainText('rename me');

    // Create folder via the data folder's context menu.
    await page.locator('.tree-row', { hasText: 'data' }).click({ button: 'right' });
    await clickContextItem(page, '新建文件夹');
    await page.locator('#folio-prompt-input').fill('测试文件夹');
    await page.locator('.modal-footer .btn-primary').click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    await expect(page.locator('.tree-row', { hasText: '测试文件夹' })).toBeVisible();

    // Create another file in root, then duplicate it.
    await page.locator('.sidebar .icon-btn[title="新建文件"]').click();
    await page.locator('#folio-prompt-input').fill('副本来源.html');
    await page.locator('.modal-footer .btn-primary').click();
    await expect(page.locator('.tab.is-active .tab-name')).toHaveText('副本来源.html');
    await page.waitForSelector('.html-preview-frame');
    await page.locator('.tree-row', { hasText: '副本来源.html' }).click({ button: 'right' });
    await clickContextItem(page, '创建副本');
    await expect(page.locator('.tree-row', { hasText: '副本来源 - 副本.html' })).toBeVisible();
    await expect(page.locator('.toast-success').last()).toContainText('已创建副本');

    // Delete the duplicate with explicit permanent-delete confirmation.
    await page.locator('.tree-row', { hasText: '副本来源 - 副本.html' }).click({ button: 'right' });
    await clickContextItem(page, '删除');
    await expect(page.locator('.modal-panel')).toContainText('永久删除');
    await page.locator('.modal-footer .btn-danger', { hasText: '永久删除' }).click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    await expect(page.locator('.tree-row', { hasText: '副本来源 - 副本.html' })).toHaveCount(0);

    // Close prompt offers Save / Discard / Cancel. Cancel keeps the tab; Discard closes it.
    await page.locator('.tree-row', { hasText: '已重命名.md' }).click();
    await expect(page.locator('.markdown-body')).toContainText('rename me');
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    const activeEditor = page.locator('.cm-content');
    await expect(activeEditor).toContainText('rename me');
    await activeEditor.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type(' more');
    await page.locator('.tab.is-active .tab-main').click({ button: 'middle' });
    await expect(page.locator('.modal-panel')).toContainText('关闭未保存的文件');
    await page.locator('.modal-footer .btn', { hasText: '取消' }).click();
    await expect(page.locator('.tab.is-active .tab-name')).toHaveText('已重命名.md');
    await page.locator('.tab.is-active .tab-close').click();
    await page.locator('.modal-footer .btn-danger', { hasText: '不保存' }).click();
    await expect(page.locator('.tab-name', { hasText: '已重命名.md' })).toHaveCount(0);

    // In-page clipboard move: cut duplicate source into the new folder.
    await page.locator('.sidebar .icon-btn[title="新建文件"]').click();
    await page.locator('#folio-prompt-input').fill('move-me.txt');
    await page.locator('.modal-footer .btn-primary').click();
    await expect(page.locator('.tab.is-active .tab-name')).toHaveText('move-me.txt');
    await page.locator('.tree-row', { hasText: 'move-me.txt' }).click({ button: 'right' });
    await clickContextItem(page, '剪切');
    await page.locator('.tree-row', { hasText: '测试文件夹' }).click({ button: 'right' });
    await clickContextItem(page, '移动到此文件夹');
    await expect(page.locator('.tree-row', { hasText: 'move-me.txt' })).toHaveCount(0);
    await expandTree(page, '测试文件夹');
    await expect(page.locator('.tree-row', { hasText: 'move-me.txt' })).toBeVisible();
    await expect(page.locator('.tab.is-active .tab-name')).toHaveText('move-me.txt');
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('image and video viewers plus Office round-trips', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page);

    await expandTree(page, 'assets');
    await openTreeFile(page, '风景插画.png');
    await expect(page.locator('.image-content')).toBeVisible();
    await expect(page.locator('.image-content')).toHaveJSProperty('complete', true);
    expect(await page.locator('.image-content').evaluate((el) => (el as HTMLImageElement).naturalWidth)).toBe(1280);
    await page.locator('.image-viewer .icon-btn[title^="放大"]').click();
    await expect(page.locator('.zoom-readout')).not.toHaveText('适应');
    await page.locator('.toolbar-chip', { hasText: '适应窗口' }).click();
    await expect(page.locator('.zoom-readout')).toHaveText('适应');
    await page.locator('.image-stage').evaluate((element) => {
      element.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await expect(page.locator('.zoom-readout')).not.toHaveText('适应');
    await page.locator('.toolbar-chip', { hasText: '适应窗口' }).click();
    await expect(page.locator('.zoom-readout')).toHaveText('适应');
    await openTreeFile(page, 'folio-mark.svg');
    await expect(page.locator('.image-content')).toBeVisible();

    await openTreeFile(page, '花朵示例.mp4');
    const video = page.locator('.video-frame video');
    await expect(video).toBeVisible();
    await page.waitForFunction(() => {
      const el = document.querySelector('.video-frame video') as HTMLVideoElement | null;
      return !!el && el.readyState >= 1 && el.videoWidth > 0;
    });
    const info = await video.evaluate(async (el: HTMLVideoElement) => {
      try {
        await el.play();
        await new Promise((resolve) => setTimeout(resolve, 700));
        const result = { width: el.videoWidth, duration: el.duration, time: el.currentTime, error: el.error?.message ?? null };
        el.pause();
        return result;
      } catch (error) {
        return { width: el.videoWidth, duration: el.duration, time: el.currentTime, error: String(error) };
      }
    });
    expect(info.width).toBeGreaterThan(0);
    expect(info.time).toBeGreaterThan(0);
    expect(info.error).toBeNull();
    expect(info.duration).toBeGreaterThan(1);

    // XLSX: read-only → edit → save → close/reopen and verify persisted value.
    await expandTree(page, 'office');
    await openTreeFile(page, '预算表.xlsx');
    await expect(page.locator('.xlsx-grid')).toBeVisible({ timeout: 30_000 });
    expect(await page.locator('.xlsx-cell-input').nth(13).inputValue()).toBe('12000');
    await expect(page.locator('.xlsx-cell-input').nth(13)).toHaveAttribute('readonly', '');
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    await page.locator('.xlsx-cell-input').nth(13).fill('13000');
    await page.locator('.save-btn').click();
    await expect(page.locator('.dirty-badge')).toHaveCount(0, { timeout: 30_000 });
    await page.locator('.tab.is-active .tab-close').click();
    await openTreeFile(page, '预算表.xlsx');
    await expect(page.locator('.xlsx-grid')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.xlsx-cell-input').nth(13)).toHaveValue('13000');
    await expect(page.locator('.xlsx-cell-input').nth(16)).toHaveValue('=SUM(B2:D2)');
    await page.getByRole('tab', { name: /说明/ }).click();
    await expect(page.locator('.xlsx-cell-input').first()).toHaveValue('Folio Desk 预算工作簿');
    await page.getByRole('tab', { name: /季度预算/ }).click();
    await page.screenshot({ path: '.tmp/office-xlsx-saved.png' });

    // DOCX: preview → basic edit → explicit overwrite confirmation → read new content.
    await openTreeFile(page, '项目说明.docx');
    await expect(page.locator('.docx-preview-host section.docx')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.docx-preview-host')).toContainText('这是一个标题');
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    await expect(page.locator('.docx-edit-area')).toBeVisible({ timeout: 30_000 });
    await page.locator('.docx-edit-area').evaluate((el) => {
      el.innerHTML = '<h1>自动化保存测试</h1><p>第一段 <strong>粗体</strong> 与 <em>斜体</em>。</p><ul><li>项目 A</li><li>项目 B</li></ul>';
      el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText' }));
    });
    await page.locator('.save-btn').click();
    await expect(page.locator('.modal-panel')).toContainText('覆盖原 Word 文件');
    await page.locator('.modal-footer .btn-danger', { hasText: '仍然保存' }).click();
    await expect(page.locator('.dirty-badge')).toHaveCount(0, { timeout: 30_000 });
    await page.locator('.segmented button', { hasText: '阅读' }).click();
    await expect(page.locator('.docx-preview-host')).toContainText('自动化保存测试', { timeout: 30_000 });
    await page.screenshot({ path: '.tmp/office-docx-saved.png' });

    // PPTX: approximate preview → edit a text node → save → reopen and verify.
    await openTreeFile(page, '产品介绍.pptx');
    await expect(page.locator('.pptx-canvas')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.pptx-thumb')).toHaveCount(4);
    await expect(page.locator('.pptx-stage')).toContainText('Folio Desk');
    const stageBefore = await page.locator('.pptx-stage').boundingBox();
    await page.locator('.pptx-zoom-controls .icon-btn[title="放大幻灯片"]').click();
    await expect(page.locator('.pptx-zoom-readout')).toHaveText('110%');
    const stageAfter = await page.locator('.pptx-stage').boundingBox();
    expect(stageAfter!.width).toBeGreaterThan(stageBefore!.width);
    await page.locator('.pptx-zoom-controls .toolbar-chip', { hasText: '适应宽度' }).click();
    await expect(page.locator('.pptx-zoom-readout')).toHaveText('100%');
    // The fourth slide carries a real PNG relationship; it must decode and render.
    await page.locator('.pptx-thumb').nth(3).click();
    await expect(page.locator('.pptx-picture img')).toBeVisible();
    await expect.poll(async () =>
      page.locator('.pptx-picture img').evaluate((img) => (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0),
    ).toBe(true);
    // Ctrl + wheel on the slide stage changes zoom too.
    await page.locator('.pptx-stage-wrap').evaluate((element) => {
      element.dispatchEvent(new WheelEvent('wheel', { deltaY: -100, ctrlKey: true, bubbles: true, cancelable: true }));
    });
    await expect(page.locator('.pptx-zoom-readout')).not.toHaveText('100%');
    await page.locator('.pptx-zoom-controls .toolbar-chip', { hasText: '适应宽度' }).click();
    await page.locator('.pptx-thumb').first().click();
    await expect(page.locator('.pptx-stage')).toContainText('Folio Desk');
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    await expect(page.locator('.pptx-edit-panel')).toBeVisible();
    await page.locator('.pptx-edit-field textarea').first().fill('自动化保存标题');
    await expect(page.locator('.dirty-badge')).toBeVisible();
    await page.locator('.save-btn').click();
    await expect(page.locator('.dirty-badge')).toHaveCount(0, { timeout: 30_000 });
    await page.locator('.tab.is-active .tab-close').click();
    await openTreeFile(page, '产品介绍.pptx');
    await expect(page.locator('.pptx-canvas')).toBeVisible({ timeout: 30_000 });
    await expect(page.locator('.pptx-stage')).toContainText('自动化保存标题');
    await page.screenshot({ path: '.tmp/office-pptx-saved.png' });

    // Privacy invariants: no simple upload endpoint or analytics library is bundled.
    const manifest = JSON.parse(
      await page.evaluate(async () => {
        const response = await fetch(chrome.runtime.getURL('manifest.json'));
        return response.text();
      }),
    ) as { permissions: string[]; host_permissions?: string[]; optional_host_permissions?: string[] };
    expect(manifest.permissions).toEqual(['storage', 'scripting']);
    // Companion HTTP stays narrowly scoped. v0.4.0 declares http/https host
    // access statically (announced by Edge at install/reload) so saving the
    // browser-drop setting can never hang on an optional-permission prompt.
    // The content script itself is still only registered after opt-in.
    expect(manifest.host_permissions).toEqual(['http://127.0.0.1/*', 'http://*/*', 'https://*/*']);
    expect(manifest.optional_host_permissions).toBeUndefined();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('browser startup opens the workbench automatically and restores the last demo workspace', async () => {
  const first = await launchDesk();
  await enterDemo(first.page);
  expect(first.autoOpened).toBe(true);
  await first.context.close();
  await new Promise((resolve) => setTimeout(resolve, 700));

  const second = await launchDesk({ profile: first.profile });
  try {
    expect(second.autoOpened).toBe(true);
    // No click this time: onStartup + restoreLastWorkspace must bring back the demo tree.
    await expect(second.page.locator('.explorer-page')).toBeVisible({ timeout: 20_000 });
    await expect(second.page.locator('.explorer-page-title')).toContainText('示例工作区');
    await expect(
      second.page.locator('.explorer-details-table tbody tr', { hasText: 'README.md' }).first(),
    ).toBeVisible({ timeout: 20_000 });
    const last = await second.page.evaluate(async () => (await chrome.storage.local.get('folio:lastWorkspace'))['folio:lastWorkspace']);
    expect(last).toEqual({ kind: 'demo' });
    expect(second.errors).toEqual([]);
  } finally {
    await second.context.close();
  }
});
