import { test, expect } from '@playwright/test';

const VIEWPORT_WIDTHS = [
  { name: '320', width: 320, height: 568 },
  { name: '375', width: 375, height: 812 },
  { name: '390', width: 390, height: 844 },
  { name: '393', width: 393, height: 852 },
  { name: '430', width: 430, height: 932 },
  { name: '768', width: 768, height: 1024 },
  { name: '1024', width: 1024, height: 768 },
  { name: '1440', width: 1440, height: 900 },
];

const PUBLIC_ROUTES = [
  '/landing',
  '/login',
  '/register',
  '/privacy-policy',
  '/cookie-policy',
];

test.describe('PrepByte PWA & Responsive Public Flows', () => {
  test('serves valid PWA manifest, icons, service worker, and mobile meta tags', async ({
    page,
    request,
  }) => {
    const manifestRes = await request.get('/manifest.webmanifest');
    expect(manifestRes.status()).toBe(200);
    const manifest = await manifestRes.json();
    expect(manifest.display).toBe('standalone');
    expect(manifest.start_url).toBe('/');
    expect(Array.isArray(manifest.icons)).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '192x192')).toBe(true);
    expect(manifest.icons.some((i) => i.sizes === '512x512')).toBe(true);
    expect(
      manifest.icons.some((i) => i.purpose && i.purpose.includes('maskable'))
    ).toBe(true);

    for (const iconPath of [
      '/icons/icon-192x192.png',
      '/icons/icon-512x512.png',
      '/icons/icon-maskable-512x512.png',
      '/icons/apple-touch-icon.png',
    ]) {
      const iconRes = await request.get(iconPath);
      expect(iconRes.status()).toBe(200);
    }

    if (!process.env.E2E_DEV_SERVER) {
      const swRes = await request.get('/sw.js');
      expect(swRes.status()).toBe(200);
    }

    await page.goto('/landing', { waitUntil: 'networkidle' });
    const viewportMeta = await page
      .locator('meta[name="viewport"]')
      .getAttribute('content');
    expect(viewportMeta).toContain('viewport-fit=cover');

    const appleCapable = await page
      .locator('meta[name="apple-mobile-web-app-capable"]')
      .getAttribute('content');
    expect(appleCapable).toBe('yes');
  });

  test('has zero horizontal overflow across 320px..1440px on public pages and preserves dark/light themes', async ({
    page,
  }) => {
    const pageErrors = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));

    for (const vp of [
      VIEWPORT_WIDTHS[0],
      VIEWPORT_WIDTHS[1],
      VIEWPORT_WIDTHS[7],
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of PUBLIC_ROUTES) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        await page.waitForTimeout(150);

        const metrics = await page.evaluate(() => ({
          scrollWidth: document.documentElement.scrollWidth,
          clientWidth: document.documentElement.clientWidth,
        }));
        expect(
          metrics.scrollWidth,
          `${route} at ${vp.width}px overflowed (${metrics.scrollWidth} > ${metrics.clientWidth})`
        ).toBeLessThanOrEqual(metrics.clientWidth);
      }
    }

    // All 8 widths checked on /landing and /login
    for (const vp of VIEWPORT_WIDTHS) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const route of ['/landing', '/login']) {
        await page.goto(route, { waitUntil: 'domcontentloaded' });
        const overflow = await page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth
        );
        expect(overflow, `${route} at ${vp.width}px`).toBeLessThanOrEqual(0);
      }
    }

    // Check light & dark theme toggle + theme-color sync on /landing
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/landing', { waitUntil: 'networkidle' });
    const acceptCookies = page.getByRole('button', {
      name: /Принять и продолжить/i,
    });
    if (await acceptCookies.isVisible().catch(() => false)) {
      await acceptCookies.click();
    }
    const initialTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    await page
      .getByRole('button', { name: /Переключить на (светлую|тёмную) тему/i })
      .first()
      .click();
    const toggledTheme = await page.evaluate(() =>
      document.documentElement.getAttribute('data-theme')
    );
    expect(toggledTheme).not.toBe(initialTheme);

    const themeColorMeta = await page
      .locator('meta[name="theme-color"]')
      .first()
      .getAttribute('content');
    expect(
      themeColorMeta === '#ffffff' || themeColorMeta === '#000000'
    ).toBe(true);

    // Input font-size >= 16px on mobile /login to prevent iOS zoom
    await page.goto('/login', { waitUntil: 'networkidle' });
    const emailInputFontSize = await page
      .locator('input[type="email"]')
      .evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
    expect(emailInputFontSize).toBeGreaterThanOrEqual(16);

    expect(pageErrors).toEqual([]);
  });

  test('redirects protected student routes to /login when unauthenticated', async ({
    page,
  }) => {
    for (const protectedPath of ['/', '/tests', '/analytics', '/practice']) {
      await page.goto(protectedPath, { waitUntil: 'domcontentloaded' });
      await expect(page).toHaveURL(/\/login/);
    }
  });

  test('shows and hides offline banner when network disconnects and recovers', async ({
    page,
    context,
  }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/login', { waitUntil: 'networkidle' });

    await context.setOffline(true);
    await page.evaluate(() => window.dispatchEvent(new Event('offline')));
    await expect(
      page.getByText(/Нет подключения к интернету/i)
    ).toBeVisible();

    await context.setOffline(false);
    await page.evaluate(() => window.dispatchEvent(new Event('online')));
    await expect(
      page.getByText(/Нет подключения к интернету/i)
    ).toBeHidden();
  });

  test('displays iOS install banner & modal on mobile WebKit/Safari environment', async ({
    browser,
  }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      userAgent:
        'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto('/landing', { waitUntil: 'networkidle' });
    const acceptCookies = page.getByRole('button', {
      name: /Принять и продолжить/i,
    });
    if (await acceptCookies.isVisible().catch(() => false)) {
      await acceptCookies.click();
    }

    const installBtn = page.getByRole('button', { name: /Инструкция/i });
    await expect(installBtn).toBeVisible();
    await installBtn.click();

    await expect(
      page.getByRole('dialog')
    ).toBeVisible();
    await expect(
      page.getByText('На экран «Домой»', { exact: true })
    ).toBeVisible();

    await page.getByRole('button', { name: /Закрыть|Понятно/i }).first().click();
    await expect(
      page.getByRole('dialog')
    ).toBeHidden();

    await context.close();
  });
});
