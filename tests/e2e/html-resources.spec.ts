import { expect, test } from '@playwright/test';
import { enterDemo, launchDesk } from './helpers';

test('sandboxed HTML read mode inlines workspace-relative CSS', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page, false);
    await page.locator('.explorer-details-table tbody tr', { hasText: 'src' }).first().dblclick();
    await expect(page.locator('.explorer-breadcrumb')).toContainText('src');

    async function create(name: string): Promise<void> {
      await page.getByRole('button', { name: '新建文件', exact: true }).click();
      await page.locator('#folio-prompt-input').fill(name);
      await page.locator('.modal-footer .btn-primary').click();
      await expect(page.locator('.file-title')).toContainText(name);
    }

    async function returnToSrc(): Promise<void> {
      await page.locator('.topbar-explorer').click();
      await expect(page.locator('.explorer-page')).toBeVisible();
      await page.locator('.explorer-details-table tbody tr', { hasText: 'src' }).first().dblclick();
      await expect(page.locator('.explorer-breadcrumb')).toContainText('src');
    }

    await create('resource-test.css');
    await page.locator('.cm-content').click();
    await page.keyboard.insertText('body { background-color: rgb(1, 2, 3); }\n.mark { color: rgb(4, 5, 6); font-weight: 700; }');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.dirty-badge')).toHaveCount(0);

    await returnToSrc();
    await create('resource-test.html');
    await expect(page.locator('.html-preview-frame')).toBeVisible({ timeout: 15_000 });
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    await page.locator('.cm-content').click();
    await page.keyboard.insertText(
      '<!doctype html><html><head><link rel="stylesheet" href="resource-test.css"></head><body><p class="mark">Relative CSS loaded</p></body></html>',
    );
    await page.keyboard.press('Control+s');
    await expect(page.locator('.dirty-badge')).toHaveCount(0);
    await page.locator('.segmented button', { hasText: '阅读' }).click();
    await expect(page.locator('.html-preview-frame')).toBeVisible();
    await expect(page.locator('.preview-resource-note')).toContainText('内联 1 项');
    const frame = page.frameLocator('.html-preview-frame');
    await expect(frame.locator('.mark')).toHaveText('Relative CSS loaded');
    await expect(frame.locator('.mark')).toHaveCSS('color', 'rgb(4, 5, 6)');
    await expect(frame.locator('body')).toHaveCSS('background-color', 'rgb(1, 2, 3)');
    // Driving a script-disabled srcdoc frame with frameLocator makes Playwright
    // inject helper scripts; blocking them is the intended sandbox behavior.
    expect(
      errors.filter(
        (entry) => !entry.includes('net::ERR_') && !entry.includes("Blocked script execution in 'about:srcdoc'"),
      ),
    ).toEqual([]);
  } finally {
    await context.close();
  }
});
