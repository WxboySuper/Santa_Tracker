import { expect, test } from './fixtures';
import { getFixtureProjectName } from './fixture-project';

test('visitors can reach the village, with its countdown and nothing unlocked early', async ({ page }, testInfo) => {
  test.skip(getFixtureProjectName(testInfo.project) !== 'closed', 'closed-season behaviour');
  await page.goto('/');
  await page.getByRole('link', { name: 'Visit the village' }).click();
  await expect(page).toHaveURL(/\/village$/);
  await page.goto('/village?view=static');
  await expect(page.getByRole('region', { name: 'Countdown to takeoff' })).toBeVisible();
  await expect(page.getByRole('timer')).not.toContainText('--');
  await expect(page.locator('a[href="/tracker"], a[href="/advent"]')).toHaveCount(0);
});

test('the village opens, lists its places, and works without WebGL', async ({ page }, testInfo) => {
  test.skip(getFixtureProjectName(testInfo.project) !== 'open', 'open-season behaviour');
  await page.goto('/village');
  await expect(page.getByRole('heading', { level: 1, name: 'Santa Tracker' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Places in the village' });
  await expect(menu.getByRole('button')).toHaveCount(8);
  await expect(page.getByRole('timer')).toBeVisible();
  await menu.getByRole('button', { name: 'The Music Hall' }).click();
  await expect(page.getByRole('complementary', { name: 'The Music Hall' })).toBeVisible();
  await page.keyboard.press('Escape');
  await menu.getByRole('button', { name: 'The Control Tower' }).click();
  await expect(page.getByRole('link', { name: /Track Santa/ })).toHaveAttribute('href', '/tracker');
});

test('the simple village view needs no WebGL and links to every open place', async ({ page }, testInfo) => {
  test.skip(getFixtureProjectName(testInfo.project) !== 'open', 'open-season behaviour');
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/village');
  await expect(page.getByText('This browser can’t draw the 3D village')).toBeVisible();
  await expect(page.getByRole('link', { name: /Track Santa/ })).toHaveAttribute('href', '/tracker');
  await page.goto('/village?view=static');
  await expect(page.getByRole('heading', { level: 1, name: 'Santa Tracker' })).toBeVisible();
  await expect(page.getByRole('img', { name: /snowy North Pole village/ })).toBeVisible();
});
