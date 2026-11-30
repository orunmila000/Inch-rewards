import { expect, test } from '@playwright/test';

/**
 * Smoke coverage for 1inch Reward.
 *
 * These checks guard the parts of the wallet that must never regress: the
 * branded access screen, the country/currency picker, the installable PWA
 * metadata, the offline shell and the absence of retired internal wording.
 */

const BRAND = /1inch Reward/i;

test.describe('access screen', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto('/');
  });

  test('shows the 1inch Reward brand and sign-in form', async ({ page }) => {
    await expect(page.locator('body')).toContainText(BRAND);
    await expect(page.getByLabel(/name/i).first()).toBeVisible();
    await expect(page.getByLabel(/password/i).first()).toBeVisible();
    await expect(page.getByRole('button', { name: /continue|sign in/i }).first()).toBeVisible();
  });

  test('offers a country selection so balances can be shown locally', async ({ page }) => {
    const picker = page.getByRole('combobox').first();
    await expect(picker).toBeVisible();
  });

  test('never exposes retired internal wording', async ({ page }) => {
    const body = (await page.locator('body').innerText()).toLowerCase();
    expect(body).not.toContain('settlement desk');
    expect(body).not.toContain('1inch desk');
    expect(body).not.toContain('account id');
  });

  test('rejects an empty submission instead of navigating away', async ({ page }) => {
    await page.getByRole('button', { name: /continue|sign in/i }).first().click();
    await expect(page).toHaveURL(/\/$/);
  });
});

test.describe('installable shell', () => {
  test('publishes a 1inch Reward manifest with maskable icons', async ({ request }) => {
    const response = await request.get('/manifest.webmanifest');
    expect(response.ok()).toBeTruthy();

    const manifest = await response.json();
    expect(manifest.name).toMatch(BRAND);
    expect(manifest.display).toBe('standalone');
    expect(Array.isArray(manifest.icons)).toBeTruthy();
    expect(manifest.icons.length).toBeGreaterThan(0);
    expect(manifest.icons.some((icon: { purpose?: string }) => /maskable/.test(icon.purpose ?? ''))).toBeTruthy();
  });

  test('serves a branded offline fallback', async ({ request }) => {
    const response = await request.get('/offline.html');
    expect(response.ok()).toBeTruthy();
    expect(await response.text()).toMatch(BRAND);
  });

  test('serves a service worker that precaches the shell', async ({ request }) => {
    const response = await request.get('/sw.js');
    expect(response.ok()).toBeTruthy();

    const source = await response.text();
    expect(source).toContain('offline.html');
    expect(source).toMatch(/1inch-reward-shell/);
    expect(source).toContain('push');
  });
});

test.describe('member routes', () => {
  for (const route of ['/dashboard', '/deposit', '/withdraw', '/support', '/profile']) {
    test(`guards ${route} until a session exists`, async ({ page }) => {
      await page.goto(route);
      await expect(page.locator('body')).toContainText(BRAND);
    });
  }
});