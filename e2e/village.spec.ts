import { expect, test } from './fixtures';
import { getFixtureProjectName } from './fixture-project';

test('visitors can reach the village, with its countdown and nothing unlocked early', async ({ page }, testInfo) => {
  test.skip(getFixtureProjectName(testInfo.project) !== 'closed', 'closed-season behaviour');
  await page.goto('/home');
  await expect(page.getByRole('link', { name: 'Visit the village' })).toHaveAttribute('href', '/village');
  await page.goto('/');
  await expect(page.getByRole('navigation', { name: 'Places in the village' })).toBeVisible();
  await expect(page.locator('a[href="/tracker"], a[href="/advent"]')).toHaveCount(0);
  await page.goto('/village?view=static');
  await expect(page.getByRole('region', { name: 'Countdown to takeoff' })).toBeVisible();
  await expect(page.getByRole('timer').or(page.getByText('Santa has taken off!'))).toBeVisible();
  await expect(page.locator('a[href="/tracker"], a[href="/advent"]')).toHaveCount(0);
});

test('the village opens, lists its places, and works without WebGL', async ({ page }, testInfo) => {
  test.skip(getFixtureProjectName(testInfo.project) !== 'open', 'open-season behaviour');
  await page.goto('/village');
  await expect(page.getByRole('heading', { level: 1, name: 'Santa Tracker' })).toBeVisible();
  const menu = page.getByRole('navigation', { name: 'Places in the village' });
  await expect(menu.getByRole('button')).toHaveCount(8);
  await expect(page.getByRole('timer').or(page.getByText('Santa has taken off!'))).toBeVisible();
  await menu.getByRole('button', { name: 'The Music Hall' }).click();
  await expect(page.getByRole('complementary', { name: 'The Music Hall' })).toBeVisible();
  await page.keyboard.press('Escape');
  await menu.getByRole('button', { name: 'The Control Tower' }).click();
  await expect(page.getByRole('link', { name: /Track Santa/ })).toHaveAttribute('href', '/tracker');
});

test('the front page is the village, with the rest of the site one tap away', async ({ page }, testInfo) => {
  test.skip(getFixtureProjectName(testInfo.project) !== 'open', 'open-season behaviour');
  await page.goto('/');
  const site = page.getByRole('navigation', { name: 'Site' });
  await expect(site.getByRole('link', { name: 'Tracker' })).toHaveAttribute('href', '/tracker');
  await expect(site.getByRole('link', { name: 'Advent' })).toHaveAttribute('href', '/advent');
  await expect(site.getByRole('link', { name: 'Classic home' })).toHaveAttribute('href', '/home');
  await expect(page.getByRole('region', { name: 'Countdown to takeoff' }).getByRole('link', { name: /Follow Santa live/ })).toHaveAttribute('href', '/tracker');
});

test('a device without WebGL gets the classic home at the front page', async ({ page }) => {
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto('/');
  await expect(page.getByRole('region', { name: 'Choose your destination' }).or(page.locator('.home-cards'))).toBeVisible();
  await expect(page.getByRole('navigation', { name: 'Places in the village' })).toHaveCount(0);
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

test('small screens keep the title, the links and the place card apart', async ({ page }) => {
  const box = async (selector: string) => {
    const rect = await page.locator(selector).first().boundingBox();
    if (!rect) throw new Error(`${selector} is not on screen`);
    return rect;
  };
  for (const size of [{ width: 844, height: 390 }, { width: 740, height: 360 }, { width: 320, height: 568 }]) {
    await page.setViewportSize(size);
    await page.goto('/village');
    if (size.width === 844) {
      const title = await box('.village h1');
      expect((await box('.village-menu')).y).toBeGreaterThanOrEqual(title.y + title.height);
    }
    await page.locator('.village-menu').getByRole('button', { name: 'The Control Tower' }).click();
    await page.locator('.village-panel').evaluate((panel) => Promise.all(panel.getAnimations().map((animation) => animation.finished)));
    const links = await box('.village-topnav');
    const panel = await box('.village-panel');
    expect(panel.y).toBeGreaterThanOrEqual(links.y + links.height);
    expect(panel.height).toBeGreaterThan(160);
  }
});
