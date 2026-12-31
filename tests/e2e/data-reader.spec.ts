import { expect, test } from '@playwright/test';
import { enterDemo, launchDesk, openViaExplorer } from './helpers';

test('JSON, CSV and YAML open in read mode first; source editing remains available', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page, false);

    // Existing JSON demo file: pretty read-only view first, source editor second.
    await openViaExplorer(page, ['data'], 'sample.json');
    await expect(page.locator('.data-viewer')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.data-badge')).toContainText('JSON');
    await expect(page.locator('.data-summary')).toContainText('JSON 对象');
    await expect(page.locator('.data-pre')).toContainText('"name": "Folio Desk"');
    await expect(page.locator('.segmented button[aria-pressed="true"]')).toHaveText('阅读');
    await page.locator('.segmented button', { hasText: '源码' }).click();
    await expect(page.locator('.cm-content')).toContainText('"name"');
    await page.locator('.segmented button', { hasText: '阅读' }).click();
    await expect(page.locator('.data-viewer')).toBeVisible();

    async function goToDataFolder(): Promise<void> {
      await page.locator('.topbar-explorer').click();
      await expect(page.locator('.explorer-page')).toBeVisible();
      await page.locator('.explorer-details-table tbody tr', { hasText: 'data' }).first().dblclick();
      await expect(page.locator('.explorer-breadcrumb')).toContainText('data');
    }

    async function createNewFile(name: string): Promise<void> {
      await page.getByRole('button', { name: '新建文件', exact: true }).click();
      await page.locator('#folio-prompt-input').fill(name);
      await page.locator('.modal-footer .btn-primary').click();
      await expect(page.locator('.file-title')).toContainText(name);
    }

    // A newly created CSV opens in the read-only table mode; empty state first.
    await goToDataFolder();
    await createNewFile('测试成绩.csv');
    await expect(page.locator('.data-viewer')).toBeVisible();
    await expect(page.locator('.data-badge')).toContainText('CSV');
    await expect(page.locator('.segmented button[aria-pressed="true"]')).toHaveText('阅读');
    await page.locator('.segmented button', { hasText: '源码' }).click();
    await page.locator('.cm-content').click();
    await page.keyboard.insertText('姓名,分数,评论\n张三,95,"很好, 继续"\n李四,80,ok');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.dirty-badge')).toHaveCount(0);
    await page.locator('.segmented button', { hasText: '阅读' }).click();
    await expect(page.locator('.data-table thead')).toContainText('姓名');
    await expect(page.locator('.data-table thead')).toContainText('评论');
    await expect(page.locator('.data-table tbody tr', { hasText: '张三' })).toContainText('很好, 继续');
    await expect(page.locator('.data-table tbody tr', { hasText: '李四' })).toContainText('80');
    await expect(page.locator('.data-summary')).toContainText('3 行 × 3 列');

    // YAML/config text gets a read-only familiar source view; source edit is one click away.
    await goToDataFolder();
    await createNewFile('配置文件.yaml');
    await expect(page.locator('.data-viewer')).toBeVisible();
    await page.locator('.segmented button', { hasText: '源码' }).click();
    await page.locator('.cm-content').click();
    await page.keyboard.insertText('app:\n  name: Folio Desk\n  theme: dark\n');
    await page.keyboard.press('Control+s');
    await expect(page.locator('.dirty-badge')).toHaveCount(0);
    await page.locator('.segmented button', { hasText: '阅读' }).click();
    await expect(page.locator('.data-badge')).toContainText('YAML');
    await expect(page.locator('.data-pre')).toContainText('name: Folio Desk');

    expect(errors.filter((entry) => !entry.includes('net::ERR_'))).toEqual([]);
  } finally {
    await context.close();
  }
});
