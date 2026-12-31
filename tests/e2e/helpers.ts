import { chromium, type BrowserContext, type Page } from 'playwright';
import { expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

export const PROJECT_ROOT = process.cwd();
export const DIST = path.join(PROJECT_ROOT, 'dist');
export const EXTENSION_ID = 'jchlncoapcmkdcaemjcjdelhenkdgjhl';
export const EXTENSION_URL = `chrome-extension://${EXTENSION_ID}/app.html`;
export const EDGE_PATH =
  process.env.EDGE_PATH ??
  'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe';

export interface DeskSession {
  context: BrowserContext;
  page: Page;
  errors: string[];
  profile: string;
  /** True when the extension's onInstalled/onStartup handler opened the page. */
  autoOpened: boolean;
}

/**
 * Launch Edge with the unpacked dist extension in an isolated temporary profile.
 * We never use the user's normal Edge profile.
 */
export async function launchDesk(options: { profile?: string; headless?: boolean; extensionDist?: string } = {}): Promise<DeskSession> {
  const extensionDist = options.extensionDist ?? DIST;
  if (!fs.existsSync(path.join(extensionDist, 'manifest.json'))) {
    throw new Error(`${extensionDist}/manifest.json is missing. Run npm run build first.`);
  }
  const profile = options.profile ?? fs.mkdtempSync(path.join(PROJECT_ROOT, '.tmp', 'e2e-profile-'));
  const context = await chromium.launchPersistentContext(profile, {
    headless: options.headless ?? true,
    executablePath: EDGE_PATH,
    viewport: { width: 1440, height: 960 },
    args: [
      `--disable-extensions-except=${extensionDist}`,
      `--load-extension=${extensionDist}`,
      '--no-first-run',
      '--no-default-browser-check',
      '--disable-sync',
    ],
  });
  const errors: string[] = [];
  const watch = (page: Page): void => {
    page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
    page.on('console', (message) => {
      if (message.type() === 'error') errors.push(`console: ${message.text()}`);
    });
  };
  context.on('page', watch);
  context.pages().forEach(watch);
  let page: Page | undefined = context.pages().find((item) => item.url().startsWith('chrome-extension://'));
  let autoOpened = Boolean(page);
  if (!page) {
    page =
      (await context
        .waitForEvent('page', {
          predicate: (item) => item.url().startsWith('chrome-extension://'),
          timeout: 10_000,
        })
        .catch(() => null)) ?? undefined;
  }
  autoOpened = Boolean(page);
  if (!page) {
    page = await context.newPage();
    await page.goto(EXTENSION_URL);
  }
  if (!page) throw new Error('Could not open the extension page');
  await page.waitForSelector('.app-root', { timeout: 15_000 });
  // If the background worker opened the page, wait until settings and the
  // welcome view are fully rendered before handing it to a test.
  await page.waitForTimeout(500);
  return { context, page, errors, profile, autoOpened };
}

/**
 * Enter the built-in demo. By default we open README.md in the full Explorer
 * so legacy editor-focused tests get the editor layout + sidebar. Pass
 * `toEditor = false` to stay in the new full-width Explorer.
 */
export async function enterDemo(page: Page, toEditor = true): Promise<void> {
  await page.locator('.workspace-action-card', { hasText: '进入示例工作区' }).click();
  await expect(page.locator('.explorer-page')).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.explorer-page-title')).toContainText('示例工作区');
  const readme = page.locator('.explorer-details-table tbody tr', { hasText: 'README.md' }).first();
  await expect(readme).toBeVisible({ timeout: 30_000 });
  if (toEditor) {
    await readme.dblclick();
    await expect(page.locator('.sidebar')).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('.markdown-body h1')).toHaveText('Folio Desk 示例工作区');
  }
}

/** Open a file from the full Explorer by double-clicking through folders. */
export async function openViaExplorer(page: Page, folders: string[], fileName: string): Promise<void> {
  for (const folder of folders) {
    const row = page.locator('.explorer-details-table tbody tr', { hasText: folder }).first();
    await expect(row).toBeVisible();
    await row.dblclick();
    await expect(page.locator('.explorer-breadcrumb')).toContainText(folder);
  }
  const fileRow = page.locator('.explorer-details-table tbody tr', { hasText: fileName }).first();
  await expect(fileRow).toBeVisible();
  await fileRow.dblclick();
}

export async function expandTree(page: Page, name: string): Promise<void> {
  const row = page.locator('.tree-row', { hasText: name }).first();
  if ((await row.getAttribute('aria-expanded')) === 'false') await row.click();
  await expect(row).toHaveAttribute('aria-expanded', 'true');
}

export async function openTreeFile(page: Page, name: string): Promise<void> {
  await page.locator('.tree-row', { hasText: name }).first().click();
}

export async function clickContextItem(page: Page, item: string): Promise<void> {
  const menu = page.locator('.context-menu');
  await expect(menu).toBeVisible();
  await menu.locator('.context-menu-item', { hasText: item }).first().click();
  await expect(menu).toHaveCount(0);
}
