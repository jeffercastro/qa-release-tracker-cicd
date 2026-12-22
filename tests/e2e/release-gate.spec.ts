import { expect, test } from '@playwright/test';

test.describe('QA Release Gatekeeper — E2E Suite', () => {
  test.beforeEach(async ({ request }) => {
    const res = await request.post('/api/reset');
    expect(res.status()).toBe(200);
  });

  test('E2E-01: loads API LIVE state with NO-GO gate and 3 seeded bugs', async ({ page }, testInfo) => {
    await page.goto('/');
    await expect(page.locator('#mode-badge')).toHaveText('API LIVE');
    await expect(page.locator('#gate-banner')).toHaveAttribute('data-verdict', 'NO-GO');
    await expect(page.locator('#kpi-p0')).toHaveText('1');
    await expect(page.locator('#bug-list .bug-row')).toHaveCount(3);

    await testInfo.attach('E2E-01 initial state', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  });

  test('E2E-02: resolving P0 blocker flips release gate from NO-GO to GO', async ({ page }, testInfo) => {
    await page.goto('/');
    await expect(page.locator('#gate-banner')).toHaveAttribute('data-verdict', 'NO-GO');

    await page.getByTestId('toggle-BUG-101').click();

    await expect(page.locator('#gate-banner')).toHaveAttribute('data-verdict', 'GO');
    await expect(page.locator('#gate-verdict')).toContainText('GO — READY TO SHIP');
    await expect(page.locator('#kpi-p0')).toHaveText('0');

    await testInfo.attach('E2E-02 release gate GO', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  });

  test('E2E-03: creates P0 bug, filters P0 Only, deletes it, and restores GO', async ({ page }, testInfo) => {
    await page.goto('/');
    await page.getByTestId('toggle-BUG-101').click();
    await expect(page.locator('#gate-banner')).toHaveAttribute('data-verdict', 'GO');

    await page.locator('#input-title').fill('Stripe webhook double charge bug');
    await page.locator('#input-component').fill('Payments API');
    await page.locator('#input-severity').selectOption('P0');
    await page.locator('#btn-submit').click();

    await expect(page.locator('#gate-banner')).toHaveAttribute('data-verdict', 'NO-GO');
    await expect(page.getByTestId('bug-row-BUG-104')).toBeVisible();

    await page.locator('.filter-btn[data-filter="P0"]').click();
    await expect(page.locator('#bug-list .bug-row')).toHaveCount(2);

    await testInfo.attach('E2E-03 filtered P0 bugs', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });

    await page.getByTestId('delete-BUG-104').click();
    await expect(page.locator('#gate-banner')).toHaveAttribute('data-verdict', 'GO');
    await expect(page.locator('#bug-list .bug-row')).toHaveCount(1);
  });

  test('E2E-04: rejects invalid short title and shows validation error', async ({ page }, testInfo) => {
    await page.goto('/');
    await page.locator('#input-title').fill('ab');
    await page.locator('#input-component').fill('API');
    await page.locator('#btn-submit').click();

    await expect(page.locator('#form-error')).toBeVisible();
    await expect(page.locator('#form-error')).toContainText('4 and 120 characters');
    await expect(page.locator('#bug-list .bug-row')).toHaveCount(3);

    await testInfo.attach('E2E-04 validation error', {
      body: await page.screenshot(),
      contentType: 'image/png',
    });
  });
});
