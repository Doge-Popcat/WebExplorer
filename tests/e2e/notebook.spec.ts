import { expect, test } from '@playwright/test';
import { spawn, type ChildProcess } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { EXTENSION_ID, PROJECT_ROOT, enterDemo, launchDesk, openViaExplorer } from './helpers';

const COMPANION_PORT = Number(process.env.FOLIO_TEST_COMPANION_PORT ?? '17321');
const COMPANION = process.env.FOLIO_TEST_COMPANION_EXE ?? path.join(PROJECT_ROOT, 'companion', 'folio-companion.exe');
const COMPANION_ORIGIN = `chrome-extension://${EXTENSION_ID}`;
const COMPANION_BASE = `http://127.0.0.1:${COMPANION_PORT}`;
const HEALTH_URL = `${COMPANION_BASE}/api/health`;
const CONFIG_PATH = path.join(PROJECT_ROOT, '.tmp', `e2e-companion-${process.pid}.json`);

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
    if (COMPANION_PORT !== 17321) {
      // Allow using an isolated alternate port when the default Companion is
      // already running (for example, a user-launched instance).
      await page.evaluate(async (port) => {
        const stored = await chrome.storage.local.get('settings');
        const current = stored.settings && typeof stored.settings === 'object' ? stored.settings : {};
        await chrome.storage.local.set({ settings: { ...current, companionPort: port } });
      }, COMPANION_PORT);
      await page.reload();
      await page.waitForSelector('.app-root');
      await page.waitForTimeout(500);
    }
    await enterDemo(page, false);
    await openViaExplorer(page, ['notebooks'], '演示.ipynb');
    await expect(page.locator('.notebook-viewer')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.notebook-markdown h1')).toHaveText('Jupyter Notebook 示例');
    await expect(page.locator('.notebook-markdown .math.math-inline.math-rendered')).toHaveCount(1);
    await expect(page.locator('.notebook-markdown .math.math-display.math-rendered')).toHaveCount(1);
    await expect(page.locator('.notebook-markdown .katex-display')).toHaveCount(1);
    await expect(page.locator('.notebook-markdown .katex-error')).toHaveCount(0);
    await expect(page.locator('.notebook-stream').first()).toContainText('Hello from the saved notebook output!');
    await expect(page.locator('.notebook-plain-output').first()).toHaveText('42');
    // Companion is not running yet: reading still works and a helpful banner appears.
    await expect(page.locator('.kernel-pill')).toContainText('内核未连接', { timeout: 15_000 });
    await expect(page.locator('.notebook-kernel-banner')).toContainText('companion/folio-companion.exe');

    // Start the actual Rust companion (test child process; uses safe Rust HTTP API).
    expect(await healthOk()).toBe(false);
    fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
    fs.writeFileSync(CONFIG_PATH, JSON.stringify({
      listen: `127.0.0.1:${COMPANION_PORT}`,
      allowed_origin: COMPANION_ORIGIN,
      python: 'python',
      kernel_worker: path.join(PROJECT_ROOT, 'companion', 'kernel_worker.py'),
      workdir: PROJECT_ROOT,
      execute_timeout_seconds: 120,
    }, null, 2));
    companion = spawn(COMPANION, ['--config', CONFIG_PATH], {
      cwd: PROJECT_ROOT,
      stdio: 'ignore',
      windowsHide: true,
    });
    companion.on('error', (error) => console.log('COMPANION_ERROR', error.message));
    companion.on('exit', (code, signal) => console.log('COMPANION_EXIT', code, signal));
    expect(await waitForHealth(10_000)).toBe(true);

    // Manual connect from the offline state.
    await page.locator('.notebook-kernel-actions button', { hasText: '连接内核' }).click();
    await expect(page.locator('.kernel-pill')).toContainText('IPython 内核空闲', { timeout: 35_000 });
    await expect(page.locator('.kernel-pill')).toContainText('Companion 0.2.1');
    // Regression for the Windows GBK pipe bug: Chinese code in, Unicode
    // output out, plus raw kernel stdout noise that must not corrupt JSON.
    const unicodeResult = await fetch(`${COMPANION_BASE}/api/kernel/execute`, {
      method: 'POST',
      headers: { Origin: COMPANION_ORIGIN, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: 'import os\nos.write(1, b"native-kernel-stdout-noise\\n")\nprint("你好，中文内核输出 ✅")\n"中文结果"',
      }),
    });
    const unicodePayload = (await unicodeResult.json()) as {
      ok: boolean;
      outputs?: Array<{ output_type: string; text?: string; data?: Record<string, unknown> }>;
    };
    expect(unicodeResult.status).toBe(200);
    expect(unicodePayload.ok).toBe(true);
    expect(unicodePayload.outputs?.some((item) => item.output_type === 'stream' && item.text?.includes('你好，中文内核输出 ✅'))).toBe(true);
    expect(unicodePayload.outputs?.some((item) => item.output_type === 'execute_result' && item.data?.['text/plain'] === "'中文结果'")).toBe(true);
    const runButtons = page.locator('.notebook-run-button');
    await expect(runButtons).toHaveCount(2);
    const lastCell = page.locator('.notebook-cell').last();
    const lastOutputs = lastCell.locator('.notebook-outputs');
    await expect(lastCell.locator('.notebook-duration')).toHaveCount(0);
    const scrollTopBefore = await page.locator('.notebook-scroll').evaluate((el) => el.getBoundingClientRect().top);
    const cellTopBefore = await lastCell.evaluate((el) => el.getBoundingClientRect().top);
    const toolbarHeightBefore = await page.locator('.notebook-toolbar').evaluate((el) => el.getBoundingClientRect().height);
    await runButtons.nth(1).click();
    // The demo's last cell sleeps 350 ms, leaving enough time to observe the
    // busy state. No banner may be inserted above the scrolling document.
    await expect(page.locator('.kernel-pill')).toHaveClass(/kernel-busy/, { timeout: 2000 });
    await expect(page.locator('.notebook-kernel-banner')).toHaveCount(0);
    const scrollTopDuring = await page.locator('.notebook-scroll').evaluate((el) => el.getBoundingClientRect().top);
    const cellTopDuring = await lastCell.evaluate((el) => el.getBoundingClientRect().top);
    const toolbarHeightDuring = await page.locator('.notebook-toolbar').evaluate((el) => el.getBoundingClientRect().height);
    expect(Math.abs(scrollTopDuring - scrollTopBefore)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(cellTopDuring - cellTopBefore)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(toolbarHeightDuring - toolbarHeightBefore)).toBeLessThanOrEqual(0.5);
    await expect(lastOutputs).toContainText('IPython kernel says hello, Folio Desk!', { timeout: 35_000 });
    await expect(lastOutputs).toContainText('中文输入输出正常 ✅');
    await expect(lastCell.locator('.notebook-plain-output')).toHaveText('[0, 1, 4, 9, 16, 25]');
    await expect(page.locator('.kernel-pill')).toHaveClass(/kernel-idle/);
    await expect(lastCell.locator('.notebook-duration')).toHaveText(/^(?:\d+(?:\.\d+)? (?:ms|s)|\d+m \d+\.\ds)$/);
    const scrollTopAfter = await page.locator('.notebook-scroll').evaluate((el) => el.getBoundingClientRect().top);
    const cellTopAfter = await lastCell.evaluate((el) => el.getBoundingClientRect().top);
    expect(Math.abs(scrollTopAfter - scrollTopBefore)).toBeLessThanOrEqual(0.5);
    expect(Math.abs(cellTopAfter - cellTopBefore)).toBeLessThanOrEqual(0.5);

    // Close and reopen with companion already running: automatic kernel start is tested.
    await page.locator('.tab.is-active .tab-close').click();
    await expect(page.locator('.explorer-page')).toBeVisible();
    await openViaExplorer(page, ['notebooks'], '演示.ipynb');
    await expect(page.locator('.notebook-viewer')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('.kernel-pill')).toContainText('IPython 内核空闲', { timeout: 35_000 });
    // The saved outputs are still shown after reopening (ephemeral kernel outputs are not saved back).
    await expect(page.locator('.notebook-stream').first()).toContainText('Hello from the saved notebook output!');
    // Per-run timing is ephemeral like the outputs: it does not survive reopening.
    await expect(page.locator('.notebook-duration')).toHaveCount(0);

    await page.locator('.notebook-kernel-actions button', { hasText: '关闭内核' }).click();
    await expect(page.locator('.kernel-pill')).toContainText('内核未连接', { timeout: 15_000 });
    expect(await healthOk()).toBe(true);
    // Before the companion is started the automatic health-check fetch fails
    // with a browser network log (ERR_CONNECTION_REFUSED), which is expected.
    expect(errors.filter((entry) => !entry.includes('ERR_CONNECTION_REFUSED'))).toEqual([]);
  } finally {
    if (companion) {
      try {
        await fetch(`${COMPANION_BASE}/api/kernel/stop`, {
          method: 'POST',
          headers: { Origin: COMPANION_ORIGIN, 'Content-Type': 'application/json' },
          body: '{}',
        });
      } catch {
        // companion may already be stopping
      }
      companion.kill();
    }
    fs.rmSync(CONFIG_PATH, { force: true });
    await context.close();
  }
});
