import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';
import { PROJECT_ROOT, enterDemo, launchDesk } from './helpers';

async function dragToExplorerZone(
  page: Page,
  zone: 'replace' | 'newTab' | 'import',
  files: string[],
  expectedZoneText?: string,
): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files, dragOperationsMask: 1 };
  try {
    await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x: 10, y: 10, data });
    await expect(page.locator('[data-drop-zone]')).toHaveCount(3);
    const box = await page.locator(`[data-drop-zone="${zone}"]`).boundingBox();
    if (!box) throw new Error(`Drop zone ${zone} has no bounding box`);
    const x = Math.round(box.x + box.width / 2);
    const y = Math.round(box.y + box.height / 2);
    await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', x, y, data });
    await expect(page.locator(`[data-drop-zone="${zone}"]`)).toHaveClass(/is-hover/);
    if (expectedZoneText) await expect(page.locator(`[data-drop-zone="${zone}"]`)).toContainText(expectedZoneText);
    await cdp.send('Input.dispatchDragEvent', { type: 'drop', x, y, data });
  } finally {
    await cdp.detach();
  }
}

test('Explorer drop zones: replace workspace, open a new tab, or copy into the current folder', async () => {
  const rootFile = path.join(PROJECT_ROOT, '.tmp', 'app-drop-zone-root.txt');
  const docsFile = path.join(PROJECT_ROOT, '.tmp', 'app-drop-zone-docs.txt');
  const newTabFile = path.join(PROJECT_ROOT, '.tmp', 'app-drop-zone-newtab.md');
  fs.mkdirSync(path.dirname(rootFile), { recursive: true });
  fs.writeFileSync(rootFile, 'ROOT-DROP-CONTENT');
  fs.writeFileSync(docsFile, 'DOCS-DROP-CONTENT');
  fs.writeFileSync(newTabFile, '# 应用内新标签测试\n\n来自资源管理器拖放区的副本。\n');

  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page, false);
    const rows = page.locator('.explorer-details-table tbody tr');
    await expect(rows).toHaveCount(7);

    // A first drag shows three distinct, labelled targets and highlights the hovered one.
    const cdp = await context.newCDPSession(page);
    const dragData = { items: [], files: [rootFile], dragOperationsMask: 1 };
    try {
      await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x: 10, y: 10, data: dragData });
      await expect(page.locator('[data-drop-zone]')).toHaveCount(3);
      await expect(page.locator('[data-drop-zone="replace"]')).toContainText('覆盖工作区');
      await expect(page.locator('[data-drop-zone="newTab"]')).toContainText('打开新标签页');
      await expect(page.locator('[data-drop-zone="import"]')).toContainText('文件资源管理器');
      const replaceBox = await page.locator('[data-drop-zone="replace"]').boundingBox();
      if (!replaceBox) throw new Error('replace zone has no bounding box');
      await cdp.send('Input.dispatchDragEvent', {
        type: 'dragOver',
        x: Math.round(replaceBox.x + replaceBox.width / 2),
        y: Math.round(replaceBox.y + replaceBox.height / 2),
        data: dragData,
      });
      await expect(page.locator('[data-drop-zone="replace"]')).toHaveClass(/is-hover/);
      // Dropping a single file on replace is rejected with guidance, not a workspace switch.
      await cdp.send('Input.dispatchDragEvent', {
        type: 'drop',
        x: Math.round(replaceBox.x + replaceBox.width / 2),
        y: Math.round(replaceBox.y + replaceBox.height / 2),
        data: dragData,
      });
    } finally {
      await cdp.detach();
    }
    await expect(page.locator('.toast', { hasText: '“覆盖工作区”需要拖入文件夹' })).toBeVisible();
    await expect(page.locator('.explorer-page-title')).toContainText('示例工作区');
    await expect(rows).toHaveCount(7);

    // Import zone copies into the current workspace root; reading it back proves bytes arrived.
    await dragToExplorerZone(page, 'import', [rootFile]);
    await expect(page.locator('.toast-success', { hasText: '已复制 1 项到工作区根目录' })).toBeVisible();
    await expect(rows).toHaveCount(8);
    const importedRow = rows.filter({ hasText: 'app-drop-zone-root.txt' });
    await expect(importedRow).toBeVisible();
    await importedRow.dblclick();
    await expect(page.locator('.cm-content')).toContainText('ROOT-DROP-CONTENT');
    await page.locator('.topbar-explorer').click();
    await expect(page.locator('.explorer-page')).toBeVisible();

    // Same name again: no overwrite, it gets Explorer's "name - 副本" naming.
    await dragToExplorerZone(page, 'import', [rootFile]);
    await expect(page.locator('.toast-success', { hasText: '1 项同名，已自动另存为副本' })).toBeVisible();
    await expect(rows).toHaveCount(9);
    await expect(rows.filter({ hasText: 'app-drop-zone-root - 副本.txt' })).toBeVisible();

    // The import destination follows the Explorer's current folder.
    await rows.filter({ hasText: 'docs' }).first().dblclick();
    await expect(page.locator('.explorer-breadcrumb')).toContainText('docs');
    await page.waitForTimeout(150);
    await dragToExplorerZone(page, 'import', [docsFile], '复制到当前文件夹：/docs');
    await expect(page.locator('.toast-success', { hasText: '已复制 1 项到 /docs' })).toBeVisible();
    await expect(rows.filter({ hasText: 'app-drop-zone-docs.txt' })).toBeVisible();

    // New-tab zone: a single file opens directly in a new app tab and leaves this workspace alone.
    await page.bringToFront();
    const openedTab = context.waitForEvent('page', { timeout: 15_000 });
    await dragToExplorerZone(page, 'newTab', [newTabFile]);
    const importedTab = await openedTab;
    await expect(importedTab.locator('.markdown-body')).toBeVisible({ timeout: 30_000 });
    await expect(importedTab.locator('.markdown-body h1')).toHaveText('应用内新标签测试');
    await expect(importedTab.locator('.topbar-pill')).toHaveText('文件索引');
    await expect(importedTab.locator('.workspace-eyebrow')).toContainText('原文件不复制');
    await expect(page.locator('.explorer-breadcrumb')).toContainText('docs');

    expect(errors.filter((entry) => !entry.includes('net::ERR_') && !entry.includes('Warning:'))).toEqual([]);
  } finally {
    await context.close();
  }
});

test('dragging a folder while a file is open still shows the three drop choices', async () => {
  const sourceFolder = path.join(PROJECT_ROOT, '.tmp', 'app-drop-zone-editor-view');
  fs.rmSync(sourceFolder, { recursive: true, force: true });
  fs.mkdirSync(sourceFolder, { recursive: true });
  fs.writeFileSync(path.join(sourceFolder, 'inside.txt'), 'editor-view drop');
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page, true);
    await expect(page.locator('.sidebar')).toBeVisible();
    await expect(page.locator('.markdown-body')).toBeVisible();
    const cdp = await context.newCDPSession(page);
    try {
      await cdp.send('Input.dispatchDragEvent', {
        type: 'dragEnter',
        x: 10,
        y: 10,
        data: { items: [], files: [sourceFolder], dragOperationsMask: 1 },
      });
      await expect(page.locator('[data-drop-zone]')).toHaveCount(3);
      await expect(page.locator('[data-drop-zone="replace"]')).toContainText('覆盖工作区');
      await expect(page.locator('[data-drop-zone="newTab"]')).toContainText('打开新标签页');
      await expect(page.locator('[data-drop-zone="import"]')).toContainText('文件资源管理器');
      await expect(page.locator('.drop-card')).toHaveCount(0);
    } finally {
      await cdp.detach();
    }
    expect(errors.filter((entry) => !entry.includes('net::ERR_'))).toEqual([]);
  } finally {
    await context.close();
  }
});
