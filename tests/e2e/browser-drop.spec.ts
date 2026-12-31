import { expect, test, type Page } from '@playwright/test';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { DIST, PROJECT_ROOT, launchDesk, openViaExplorer } from './helpers';

/**
 * The production manifest keeps http/https host access optional, so a real
 * install shows a browser permission prompt on Save. Headless Edge cannot
 * click that browser-chrome prompt; this isolated copy pre-grants the same
 * two origins while leaving every other production byte untouched.
 */
function dropTestDist(): string {
  const target = path.join(PROJECT_ROOT, '.tmp', 'e2e-browser-drop-dist');
  fs.rmSync(target, { recursive: true, force: true });
  fs.cpSync(DIST, target, { recursive: true });
  const manifestPath = path.join(target, 'manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    host_permissions?: string[];
    optional_host_permissions?: string[];
  };
  manifest.host_permissions = [...new Set([...(manifest.host_permissions ?? []), 'http://*/*', 'https://*/*'])];
  delete manifest.optional_host_permissions;
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2));
  return target;
}

async function serveDropPage(): Promise<{ url: string; close: () => Promise<void> }> {
  const server = http.createServer((_request, response) => {
    response.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
    response.end(
      '<!doctype html><html lang="zh-CN"><meta charset="utf-8"><title>普通网页拖放测试</title><style>body{min-height:100vh;margin:24px;font-family:sans-serif}</style><h1>普通网页</h1><p>在这里松开从系统拖入的文件。</p></html>',
    );
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('Could not bind test HTTP server');
  return {
    url: `http://127.0.0.1:${address.port}/`,
    close: () => new Promise<void>((resolve, reject) => server.close((error) => (error ? reject(error) : resolve()))),
  };
}

async function dropPaths(page: Page, paths: string[]): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const data = { items: [], files: paths, dragOperationsMask: 1 };
  try {
    await cdp.send('Input.dispatchDragEvent', { type: 'dragEnter', x: 320, y: 320, data });
    await page.waitForTimeout(120);
    await cdp.send('Input.dispatchDragEvent', { type: 'dragOver', x: 320, y: 320, data });
    await page.waitForTimeout(120);
    await cdp.send('Input.dispatchDragEvent', { type: 'drop', x: 320, y: 320, data });
  } finally {
    await cdp.detach();
  }
}

async function enableDropTakeover(page: Page): Promise<void> {
  await page.locator('.topbar-settings').click();
  await page.locator('.settings-nav-item', { hasText: '安全与交互' }).click();
  const toggle = page.locator('.setting-toggle', { hasText: '在网页上拖入文件时用 Folio Desk 打开副本' });
  await expect(toggle.locator('input')).not.toBeChecked();
  await toggle.locator('.setting-label').click();
  await expect(toggle.locator('input')).toBeChecked();
  await page.locator('.modal-footer .btn-primary', { hasText: '保存设置' }).click();
  await expect(page.locator('.modal-panel')).toHaveCount(0);
}

test('opt-in browser drop imports copies from ordinary pages and never writes the originals', async () => {
  const sourceFile = path.join(PROJECT_ROOT, '.tmp', 'drop-e2e-source.md');
  const original = '# 拖放副本测试\n\n这是普通网页拖放的原始内容。\n';
  fs.mkdirSync(path.dirname(sourceFile), { recursive: true });
  fs.writeFileSync(sourceFile, original);
  const sourceFolder = path.join(PROJECT_ROOT, '.tmp', 'drop-e2e-folder');
  fs.rmSync(sourceFolder, { recursive: true, force: true });
  fs.mkdirSync(path.join(sourceFolder, 'nested'), { recursive: true });
  fs.writeFileSync(path.join(sourceFolder, '根目录说明.txt'), 'folder root file');
  fs.writeFileSync(path.join(sourceFolder, 'nested', 'child.md'), '# 子目录文件\n\n来自拖入文件夹的嵌套内容。\n');

  const server = await serveDropPage();
  const desk = await launchDesk({ extensionDist: dropTestDist() });
  const { page, context, errors } = desk;
  try {
    const webPage = await context.newPage();
    await webPage.goto(server.url);
    await webPage.waitForTimeout(300);
    await expect(webPage.locator('h1')).toHaveText('普通网页');

    // The already-open page must also start intercepting without a manual reload.
    await page.bringToFront();
    await enableDropTakeover(page);
    let sw = context.serviceWorkers()[0];
    if (!sw) sw = await context.waitForEvent('serviceworker', { timeout: 10_000 });
    await expect
      .poll(async () =>
        (await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())).some(
          (script) => script.id === 'folio-browser-drop-main',
        ),
      )
      .toBe(true);

    await webPage.bringToFront();
    await webPage.waitForTimeout(300);

    // Drop one Markdown file: a new app tab opens directly on the imported copy.
    const opened = context.waitForEvent('page', { timeout: 15_000 });
    await dropPaths(webPage, [sourceFile]);
    const imported = await opened;
    await expect(imported.locator('.markdown-body')).toBeVisible({ timeout: 30_000 });
    await expect(imported.locator('.markdown-body h1')).toHaveText('拖放副本测试');
    await expect(imported.locator('.topbar-pill')).toHaveText('拖放副本');
    await expect(imported.locator('.workspace-eyebrow')).toContainText('OPFS 副本');
    await expect(imported.locator('.markdown-body')).toContainText('原始内容');
    await expect(webPage).toHaveURL(server.url);
    await expect(webPage.locator('h1')).toHaveText('普通网页');

    // Editing + Ctrl+S changes only the OPFS copy, never the source on disk.
    await imported.locator('.segmented button', { hasText: '编辑' }).click();
    const editor = imported.locator('.cm-content');
    await expect(editor).toBeVisible({ timeout: 15_000 });
    await editor.click();
    await imported.keyboard.press('Control+End');
    await imported.keyboard.type('\n\n只在拖放副本内保存的修改 E2E-COPY-ONLY');
    await expect(imported.locator('.dirty-badge')).toBeVisible();
    await imported.keyboard.press('Control+s');
    await expect(imported.locator('.dirty-badge')).toHaveCount(0);
    await expect(imported.locator('.toast', { hasText: '已保存' })).toBeVisible();
    await imported.locator('.segmented button', { hasText: '阅读' }).click();
    await expect(imported.locator('.markdown-body')).toContainText('E2E-COPY-ONLY');
    expect(fs.readFileSync(sourceFile, 'utf8')).toBe(original);

    // Drop a folder: the imported explorer keeps nested structure as OPFS copies.
    await webPage.bringToFront();
    const openedFolder = context.waitForEvent('page', { timeout: 15_000 });
    await dropPaths(webPage, [sourceFolder]);
    const importedFolder = await openedFolder;
    await expect(importedFolder.locator('.explorer-page')).toBeVisible({ timeout: 30_000 });
    await expect(importedFolder.locator('.explorer-page-eyebrow')).toContainText('拖放导入副本');
    const rows = importedFolder.locator('.explorer-details-table tbody tr');
    await expect(rows.filter({ hasText: 'nested' })).toBeVisible();
    await expect(rows.filter({ hasText: '根目录说明.txt' })).toBeVisible();
    await openViaExplorer(importedFolder, ['nested'], 'child.md');
    await expect(importedFolder.locator('.markdown-body')).toContainText('子目录文件');
    await expect(importedFolder.locator('.markdown-body')).toContainText('嵌套内容');
    expect(fs.readFileSync(path.join(sourceFolder, 'nested', 'child.md'), 'utf8')).toContain('嵌套内容');
    expect(fs.readFileSync(path.join(sourceFolder, '根目录说明.txt'), 'utf8')).toBe('folder root file');
    await expect(webPage).toHaveURL(server.url);

    // Turning the setting off unregisters the content script immediately.
    await importedFolder.locator('.topbar-settings').click();
    await importedFolder.locator('.settings-nav-item', { hasText: '安全与交互' }).click();
    const offToggle = importedFolder.locator('.setting-toggle', { hasText: '在网页上拖入文件时用 Folio Desk 打开副本' });
    await offToggle.locator('.setting-label').click();
    await expect(offToggle.locator('input')).not.toBeChecked();
    await importedFolder.locator('.modal-footer .btn-primary', { hasText: '保存设置' }).click();
    await expect(importedFolder.locator('.modal-panel')).toHaveCount(0);
    await expect
      .poll(async () =>
        (await sw.evaluate(() => chrome.scripting.getRegisteredContentScripts())).some(
          (script) => script.id === 'folio-browser-drop-main',
        ),
      )
      .toBe(false);

    expect(errors.filter((entry) => !entry.includes('net::ERR_'))).toEqual([]);
  } finally {
    await context.close();
    await server.close();
  }
});
