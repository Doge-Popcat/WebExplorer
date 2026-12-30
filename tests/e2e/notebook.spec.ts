import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import path from 'node:path';
import { EXTENSION_ID, PROJECT_ROOT, enterDemo, launchDesk, openViaExplorer } from './helpers';

const COMPANION = path.join(PROJECT_ROOT, 'companion', 'folio-companion.exe');
const COMPANION_ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const HEALTH_URL = 'http://127.0.0.1:17321/api/health';

async function healthOk(): Promise<boolean> {
  try {
    const response = await fetch(HEALTH_URL, { headers: { Origin: COMPANION_ORIGIN } });
    return response.ok && ((await response.json()) as { ok?: boolean }).ok === true;
  } catch {
    return false;
  }
}

async function waitForHealth(timeoutMs: number): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await healthOk()) return true;
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  return false;
}

test('Notebook: offline reading, automatic IPython kernel start via Rust companion, run cells and stop', async () => {
  let companion: ChildProcess | null = null;
  const desk = await launchDesk();
  const { page, context, errors } = desk;
  try {
    await enterDemo(page, false);
    await openViaExplorer(page, ['notebooks'], '演示.ipynb');
    await expect(page.locator('.notebook-viewer')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.notebook-markdown h1')).toHaveText('Jupyter Notebook 示例');
    await expect(page.locator('.notebook-stream').first()).toContainText('Hello from the saved notebook output!');
    await expect(page.locator('.notebook-plain-output').first()).toHaveText('42');
    // Companion is not running yet: reading still works and a helpful banner appears.
    await expect(page.locator('.kernel-pill')).toContainText('内核未连接', { timeout: 15_000 });
    await expect(page.locator('.notebook-kernel-banner')).toContainText('companion/folio-companion.exe');

    // Start the actual Rust companion (test child process; uses safe Rust HTTP API).
    expect(await healthOk()).toBe(false);
    companion = spawn(COMPANION, [], {
      cwd: path.join(PROJECT_ROOT, 'companion'),
      stdio: 'ignore',
      windowsHide: true,
    });
    companion.on('error', (error) => console.log('COMPANION_ERROR', error.message));
    companion.on('exit', (code, signal) => console.log('COMPANION_EXIT', code, signal));
    expect(await waitForHealth(10_000)).toBe(true);

    // Manual connect from the offline state.
    await page.locator('.notebook-kernel-actions button', { hasText: '连接内核' }).click();
    await expect(page.locator('.kernel-pill')).toContainText('IPython 内核空闲', { timeout: 35_000 });
    const runButtons = page.locator('.notebook-run-button');
    await expect(runButtons).toHaveCount(2);
    await runButtons.nth(1).click();
    await expect(page.locator('.notebook-cell').last().locator('.notebook-outputs')).toContainText(
      'IPython kernel says hello, Folio Desk!',
      { timeout: 35_000 },
    );
    await expect(page.locator('.notebook-cell').last().locator('.notebook-plain-output')).toHaveText('[0, 1, 4, 9, 16, 25]');

    // Close and reopen with companion already running: automatic kernel start is tested.
    await page.locator('.tab.is-active .tab-close').click();
    await expect(page.locator('.explorer-page')).toBeVisible();
    await openViaExplorer(page, ['notebooks'], '演示.ipynb');
    await expect(page.locator('.notebook-viewer')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.kernel-pill')).toContainText('IPython 内核空闲', { timeout: 35_000 });
    // The saved outputs are still shown after reopening (ephemeral kernel outputs are not saved back).
    await expect(page.locator('.notebook-stream').first()).toContainText('Hello from the saved notebook output!');

    await page.locator('.notebook-kernel-actions button', { hasText: '关闭内核' }).click();
    await expect(page.locator('.kernel-pill')).toContainText('内核未连接', { timeout: 15_000 });
    expect(await healthOk()).toBe(true);
    // Before the companion is started the automatic health-check fetch fails
    // with a browser network log (ERR_CONNECTION_REFUSED), which is expected.
    expect(errors.filter((entry) => !entry.includes('ERR_CONNECTION_REFUSED'))).toEqual([]);
  } finally {
    if (companion) {
      try {
        await fetch('http://127.0.0.1:17321/api/kernel/stop', {
          method: 'POST',
          headers: { Origin: COMPANION_ORIGIN, 'Content-Type': 'application/json' },
          body: '{}',
        });
      } catch {
        // companion may already be stopping
      }
      companion.kill();
    } else if (await healthOk()) {
      // If an external test instance was left from an interrupted run, stop its kernel only.
      await fetch('http://127.0.0.1:17321/api/kernel/stop', {
        method: 'POST',
        headers: { Origin: COMPANION_ORIGIN, 'Content-Type': 'application/json' },
        body: '{}',
      }).catch(() => {});
    }
    await context.close();
  }
});
