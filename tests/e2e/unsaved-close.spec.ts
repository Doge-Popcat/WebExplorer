import { expect, test } from '@playwright/test';
import { enterDemo, launchDesk } from './helpers';

test('dirty file tab and browser tab both guard unsaved changes', async () => {
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page, true);
    await page.locator('.segmented button', { hasText: '编辑' }).click();
    const editor = page.locator('.cm-content');
    await editor.click();
    await page.keyboard.press('Control+End');
    await page.keyboard.type('\nUNSAVED-CLOSE-GUARD');
    await expect(page.locator('.dirty-badge')).toBeVisible();

    // In-app file tab close asks Save / Discard / Cancel; Cancel keeps the tab.
    await page.locator('.tab.is-active .tab-close').click();
    await expect(page.locator('.modal-panel')).toContainText('未保存的修改');
    await expect(page.locator('.modal-footer .btn', { hasText: '取消' })).toBeVisible();
    await page.locator('.modal-footer .btn', { hasText: '取消' }).click();
    await expect(page.locator('.modal-panel')).toHaveCount(0);
    await expect(page.locator('.tab')).toHaveCount(1);
    await expect(page.locator('.dirty-badge')).toBeVisible();

    // Browser tab close is protected by beforeunload; dismissing it keeps the page alive.
    let dialogType = '';
    page.once('dialog', async (dialog) => {
      dialogType = dialog.type();
      await dialog.dismiss();
    });
    await page.close({ runBeforeUnload: true });
    await expect.poll(() => dialogType).toBe('beforeunload');
    await expect(page.locator('.dirty-badge')).toBeVisible();
    expect(errors.filter((entry) => !entry.includes('net::ERR_'))).toEqual([]);
  } finally {
    await context.close();
  }
});
