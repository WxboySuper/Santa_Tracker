import { expect, test } from './fixtures';
import { getFixtureProjectName } from './fixture-project';
import type { Page } from '@playwright/test';
import { expectNoSeriousAxeIssues } from './axe-check';

async function verifyCountdown(page: Page): Promise<void> {
  await expect(page.getByRole('heading', { name: 'Advent calendar' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Track Santa' })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
    'href',
    '#main',
  );
  const timer = page.getByRole('timer');
  await expect(timer).toHaveAttribute('aria-live', 'off');
  await expect(page.getByText('Days', { exact: true })).toBeVisible();
  await expect(page.getByText('Hours', { exact: true })).toBeVisible();
  await expect(page.getByText('Minutes', { exact: true })).toBeVisible();
  await expect(page.getByText('Seconds', { exact: true })).toBeVisible();
  await expect(timer).toHaveAttribute('aria-label', /\d+ days?/i);
  const loadedLabel = await timer.getAttribute('aria-label');
  expect(loadedLabel).toMatch(/\d+ days?/i);
  await page.clock.runFor(60_000);
  await expect.poll(() => timer.getAttribute('aria-label')).not.toBe(loadedLabel);
  await expectNoSeriousAxeIssues(page);
}

async function verifyNarrowWidths(page: Page): Promise<void> {
  for (const size of [
    { width: 360, height: 800 },
    { width: 390, height: 844 },
    { width: 768, height: 1024 },
    { width: 1440, height: 900 },
  ]) {
    await page.setViewportSize(size);
    await page.reload();
    await expect(page.getByRole('timer').locator('.countdown-tile').first()).toContainText(/\d{3}/);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      size.width,
    );
  }
}

async function verifyAccessibilityPreferences(page: Page): Promise<void> {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const moving = await page
    .locator('.scene-snow')
    .evaluateAll((layers) =>
      layers
        .map((layer) => getComputedStyle(layer).animationName)
        .filter((name) => name !== 'none'),
    );
  expect(moving).toEqual([]);

  await page.emulateMedia({ forcedColors: 'active' });
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
}

test('home works at narrow widths, with motion settings, and passes axe', async ({ page }, testInfo) => {
  // Without this the tracker clock would correct the faked date back to the server's.
  await page.route('**/api/time', route => route.abort());
  await page.clock.install({ time: new Date('2026-09-14T10:00:00Z') });
  await page.goto('/home');
  await expect(page.getByRole('heading', { level: 1, name: 'Santa Tracker' })).toBeVisible();
  if (getFixtureProjectName(testInfo.project) === 'open') {
    await expect(page.getByRole('link', { name: 'Visit the calendar' })).toHaveAttribute('href', '/advent');
    await expect(page.getByRole('link', { name: 'Open the tracker' })).toHaveAttribute('href', '/tracker');
  } else {
    await expect(page.getByRole('link', { name: 'Visit the calendar' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Open the tracker' })).toHaveCount(0);
  }
  await page.keyboard.press('Tab');
  await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  await verifyCountdown(page);
  await verifyNarrowWidths(page);
  await verifyAccessibilityPreferences(page);
});
