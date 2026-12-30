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
export async function launchDesk(options: { profile?: string; headless?: boolean } = {}): Promise<DeskSession> {
  if (!fs.existsSync(path.join(DIST, 'manifest.json'))) {
    throw new Error('dist/manifest.json is missing. Run npm run build first.');
  }
  const profile = options.profile ?? fs.mkdtempSync(path.join(PROJECT_ROOT, '.tmp', 'e2e-profile-'));
  const context = await chromium.launchPersistentContext(profile, {
    headless: options.headless ?? true,
    executablePath: EDGE_PATH,
    viewport: { width: 1440, height: 960 },
    args: [
      `--disable-extensions-except=${DIST}`,
      `--load-extension=${DIST}`,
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

export async function enterDemo(page: Page): Promise<void> {
  await page.locator('.workspace-action-card', { hasText: '进入示例工作区' }).click();
  await expect(page.locator('.tree-row').first()).toBeVisible({ timeout: 30_000 });
  await expect(page.locator('.workspace-name')).toHaveText('示例工作区');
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
