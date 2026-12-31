import { expect, test } from '@playwright/test';
import { enterDemo, launchDesk, openViaExplorer } from './helpers';

test('full-width Explorer: navigation, search, sorting, views, multi-select and keyboard', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await expect(page.locator('.status-version')).toHaveText('v0.4.0');
    await enterDemo(page, false);
    await expect(page.locator('.sidebar')).toHaveCount(0);
    await expect(page.locator('.explorer-page')).toBeVisible();
    await expect(page.locator('.explorer-details-table thead')).toContainText('名称');
    await expect(page.locator('.explorer-details-table thead')).toContainText('类型');
    await expect(page.locator('.explorer-details-table thead th')).toHaveCount(2);
    await expect(page.locator('.explorer-details-table thead')).not.toContainText('修改日期');
    await expect(page.locator('.explorer-details-table thead')).not.toContainText('大小');
    await expect(page.locator('.explorer-details-table tbody tr')).toHaveCount(7);

    // Lightweight listing exposes only name + type; sorting by type is still available.
    await page.locator('.explorer-sort-button', { hasText: '类型' }).click();
    await expect(page.locator('.explorer-details-table th').nth(1)).toHaveAttribute('aria-sort', 'ascending');
    await page.locator('.explorer-sort-button', { hasText: '类型' }).click();
    await expect(page.locator('.explorer-details-table th').nth(1)).toHaveAttribute('aria-sort', 'descending');
    await page.locator('.explorer-sort-button', { hasText: '名称' }).click();

    // Enter docs through double-click; navigate/search within it.
    const docsRow = page.locator('.explorer-details-table tbody tr', { hasText: 'docs' }).first();
    await docsRow.dblclick();
    await expect(page.locator('.explorer-breadcrumb')).toContainText('docs');
    await expect(page.locator('.explorer-details-table tbody tr')).toHaveCount(3);
    await page.locator('.explorer-search input').fill('guide');
    await expect(page.locator('.explorer-details-table tbody tr')).toHaveCount(1);
    await expect(page.locator('.explorer-details-table tbody tr')).toContainText('guide.md');
    await page.locator('.explorer-search button').click();
    await expect(page.locator('.explorer-details-table tbody tr')).toHaveCount(3);

    // Back / forward / up.
    await page.locator('.explorer-nav-buttons .icon-btn[title="后退"]').click();
    await expect(page.locator('.explorer-breadcrumb')).not.toContainText('docs');
    await expect(page.locator('.explorer-details-table tbody tr')).toHaveCount(7);
    await page.locator('.explorer-nav-buttons .icon-btn[title="前进"]').click();
    await expect(page.locator('.explorer-breadcrumb')).toContainText('docs');
    await page.locator('.explorer-nav-buttons .icon-btn[title="上一级"]').click();
    await expect(page.locator('.explorer-details-table tbody tr')).toHaveCount(7);

    // Large icon view uses the same file set, then back to details.
    await page.locator('.explorer-view-toggle button', { hasText: '大图标' }).click();
    await expect(page.locator('.explorer-icon-tile')).toHaveCount(7);
    await page.locator('.explorer-view-toggle button', { hasText: '详细信息' }).click();
    await expect(page.locator('.explorer-details-table tbody tr')).toHaveCount(7);

    // Multi-select with Ctrl and range with Shift, plus keyboard select-all / escape.
    await page.locator('.explorer-details-table tbody tr', { hasText: 'README.md' }).click();
    await page.locator('.explorer-details-table tbody tr', { hasText: 'docs' }).click({ modifiers: ['Control'] });
    await expect(page.locator('.explorer-details-table tbody tr.is-selected')).toHaveCount(2);
    await expect(page.locator('.explorer-page-status')).toContainText('已选择 2 个');
    await expect(page.locator('.explorer-command-danger')).toContainText('删除 (2)');
    await page.keyboard.press('Control+a');
    await expect(page.locator('.explorer-details-table tbody tr.is-selected')).toHaveCount(7);
    await page.keyboard.press('Escape');
    await expect(page.locator('.explorer-details-table tbody tr.is-selected')).toHaveCount(0);

    // F2 invokes rename for the selected single entry; cancel the dialog.
    const firstRow = page.locator('.explorer-details-table tbody tr', { hasText: 'README.md' }).first();
    await firstRow.click();
    await page.keyboard.press('F2');
    await expect(page.locator('.modal-panel')).toContainText('重命名文件');
    await expect(page.locator('#folio-prompt-input')).toHaveValue('README.md');
    await page.keyboard.press('Escape');
    await expect(page.locator('.modal-panel')).toHaveCount(0);

    // Opening a file from the full Explorer switches back to editor + sidebar.
    await page.locator('.explorer-details-table tbody tr', { hasText: 'docs' }).first().dblclick();
    await openViaExplorer(page, [], 'guide.md');
    await expect(page.locator('.sidebar')).toBeVisible();
    await expect(page.locator('.markdown-body h1')).toHaveText('使用指南');
    await expect(page.locator('.topbar-explorer')).toBeVisible();
    await page.locator('.topbar-explorer').click();
    await expect(page.locator('.explorer-page')).toBeVisible();
    await expect(page.locator('.sidebar')).toHaveCount(0);
    await page.locator('.explorer-page-actions .btn', { hasText: '返回编辑标签' }).click();
    await expect(page.locator('.sidebar')).toBeVisible();
    await expect(page.locator('.markdown-body h1')).toHaveText('使用指南');
    // Middle-click the clean active tab: it closes and returns to full Explorer.
    await expect(page.locator('.tab')).toHaveCount(1);
    await page.locator('.tab.is-active .tab-main').click({ button: 'middle' });
    await expect(page.locator('.tab')).toHaveCount(0);
    await expect(page.locator('.explorer-page')).toBeVisible();
    expect(errors).toEqual([]);
  } finally {
    await context.close();
  }
});

test('PDF reader: 6-page demo renders on demand and switches 1/2/3 pages per row', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page, false);
    await openViaExplorer(page, ['docs'], '示例报告.pdf');
    await expect(page.locator('.pdf-viewer')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.pdf-page')).toHaveCount(6, { timeout: 30_000 });
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-page-number="1"] canvas') as HTMLCanvasElement | null;
      return Boolean(canvas && canvas.width > 0 && canvas.height > 0);
    });
    const columns = async (): Promise<number> =>
      page.locator('.pdf-grid').evaluate((grid) => getComputedStyle(grid).gridTemplateColumns.split(' ').filter(Boolean).length);
    expect(await columns()).toBe(1);
    await expect(page.locator('.pdf-layout-button', { hasText: '1 页' })).toHaveAttribute('aria-pressed', 'true');
    const renderedPages = async (): Promise<number> =>
      page.locator('.pdf-page canvas').evaluateAll((canvases) => canvases.filter((canvas) => (canvas as HTMLCanvasElement).width > 1).length);
    // Let IntersectionObserver settle after pages learn their real dimensions.
    await page.waitForTimeout(900);
    expect(await renderedPages()).toBeLessThan(6);
    await expect(page.locator('.pdf-page.is-near')).toHaveCount(1);

    await page.locator('.pdf-layout-button', { hasText: '2 页' }).click();
    await expect(page.locator('.pdf-layout-button', { hasText: '2 页' })).toHaveAttribute('aria-pressed', 'true');
    await expect.poll(columns).toBe(2);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-page-number="2"] canvas') as HTMLCanvasElement | null;
      return Boolean(canvas && canvas.width > 0);
    });

    await page.locator('.pdf-layout-button', { hasText: '3 页' }).click();
    await expect.poll(columns).toBe(3);
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-page-number="3"] canvas') as HTMLCanvasElement | null;
      return Boolean(canvas && canvas.width > 0);
    });

    await page.locator('.pdf-toolbar .icon-btn[title="放大"]').click();
    await expect(page.locator('.pdf-zoom-readout')).not.toHaveText('100%');
    await page.locator('.pdf-toolbar .toolbar-chip', { hasText: '适应页宽' }).click();
    await expect(page.locator('.pdf-zoom-readout')).toHaveText('100%');

    // Jump to page 5 via the page input; it scrolls and renders.
    await page.locator('.pdf-page-input').fill('5');
    await page.locator('.pdf-page-input').press('Enter');
    await page.waitForFunction(() => {
      const canvas = document.querySelector('[data-page-number="5"] canvas') as HTMLCanvasElement | null;
      return Boolean(canvas && canvas.width > 0);
    });
    await expect(page.locator('.pdf-footnote')).toContainText('共 6 页');
    expect(errors.filter((entry) => !entry.includes('Warning:'))).toEqual([]);
  } finally {
    await context.close();
  }
});
