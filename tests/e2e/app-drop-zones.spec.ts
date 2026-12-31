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
  const newTabFolder = path.join(PROJECT_ROOT, '.tmp', 'app-drop-zone-folder');
  fs.mkdirSync(path.dirname(rootFile), { recursive: true });
  fs.writeFileSync(rootFile, 'ROOT-DROP-CONTENT');
  fs.writeFileSync(docsFile, 'DOCS-DROP-CONTENT');
  fs.writeFileSync(newTabFile, '# 应用内新标签测试\n\n来自资源管理器拖放区的副本。\n');
  fs.rmSync(newTabFolder, { recursive: true, force: true });
  fs.mkdirSync(path.join(newTabFolder, 'nested'), { recursive: true });
  fs.writeFileSync(path.join(newTabFolder, 'nested', 'inside.txt'), 'folder drop content');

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
    await expect(importedTab.locator('.topbar-pill')).toHaveText('拖放副本');
    await expect(page.locator('.explorer-breadcrumb')).toContainText('docs');

    // New-tab zone also accepts a folder and preserves its structure as an OPFS copy.
    await page.bringToFront();
    const openedFolderTab = context.waitForEvent('page', { timeout: 15_000 });
    await dragToExplorerZone(page, 'newTab', [newTabFolder]);
    const importedFolderTab = await openedFolderTab;
    await expect(importedFolderTab.locator('.explorer-page')).toBeVisible({ timeout: 30_000 });
    await expect(importedFolderTab.locator('.explorer-page-eyebrow')).toContainText('拖放导入副本');
    await expect(
      importedFolderTab.locator('.explorer-details-table tbody tr').filter({ hasText: 'nested' }),
    ).toBeVisible();
    await importedFolderTab.locator('.explorer-details-table tbody tr').filter({ hasText: 'nested' }).dblclick();
    await expect(
      importedFolderTab.locator('.explorer-details-table tbody tr').filter({ hasText: 'inside.txt' }),
    ).toBeVisible();

    expect(errors.filter((entry) => !entry.includes('net::ERR_') && !entry.includes('Warning:'))).toEqual([]);
  } finally {
    await context.close();
  }
});

test('saving browser drop without host permission shows guidance instead of hanging', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await page.locator('.topbar-settings').click();
    await page.locator('.settings-nav-item', { hasText: '安全与交互' }).click();
    const toggle = page.locator('.setting-toggle', { hasText: '在网页上拖入文件时用 Folio Desk 打开副本' });
    await toggle.locator('.setting-label').click();
    await expect(toggle.locator('input')).toBeChecked();
    const authButton = page.getByRole('button', { name: '授权访问网站…' });
    await expect(authButton).toBeVisible();
    await expect(authButton).toBeEnabled();

    await page.locator('.modal-footer .btn-primary', { hasText: '保存设置' }).click();
    await expect(page.locator('.dialog-error')).toContainText('尚未授予“访问 http/https 网站”的权限');
    await expect(page.locator('.modal-panel')).toHaveCount(1);
    await expect(page.locator('.modal-footer .btn-primary')).toBeEnabled();
    await expect(page.locator('.modal-footer .btn-primary')).toContainText('保存设置');

    const sw = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker', { timeout: 10_000 }));
    const stored = await sw.evaluate(async () => (await chrome.storage.local.get('settings')) as { settings?: { browserFileDrop?: boolean } });
    expect(stored.settings?.browserFileDrop ?? false).toBe(false);
    expect(
      (await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())).some(
        (script) => script.id === 'folio-browser-drop-main',
      ),
    ).toBe(false);

    await page.locator('.modal-footer .btn-ghost', { hasText: '取消' }).click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    expect(await sw.evaluate(() => chrome.permissions.contains({ origins: ['http://*/*', 'https://*/*'] }))).toBe(false);
    expect(errors.filter((entry) => !entry.includes('Warning:'))).toEqual([]);
  } finally {
    await context.close();
  }
});
