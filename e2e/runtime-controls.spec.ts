import { expect, test } from "./fixtures";

const NORMAL = { noMap: false, simplifiedTracker: false, killedFeatures: { weather: false, soundscape: false }, updatedAt: "" };

test("an open tracker follows the emergency switches and recovers", async ({ page }) => {
  let controls = NORMAL;
  await page.route("**/api/runtime-controls", route => route.fulfill({ json: controls }));
  await page.clock.install();
  await page.goto("/tracker?mode=immersive");
  const chimes = page.getByRole("button", { name: "Arrival chimes off" });
  const textView = page.getByRole("region", { name: "Show text view" });
  const exitImmersive = page.getByRole("button", { name: "Exit immersive mode" });
  await expect(chimes).toBeAttached();

  controls = { ...NORMAL, killedFeatures: { weather: false, soundscape: true } };
  await page.clock.fastForward(30_000);
  await expect(chimes).not.toBeAttached();

  controls = { ...NORMAL, noMap: true };
  await page.clock.fastForward(30_000);
  await expect(textView).toBeVisible();
  await expect(page.getByRole("application")).not.toBeAttached();

  controls = { ...NORMAL, simplifiedTracker: true };
  await page.clock.fastForward(30_000);
  await expect(exitImmersive).not.toBeAttached();
  await expect(page.getByRole("button", { name: "Enter immersive mode" })).not.toBeAttached();

  controls = NORMAL;
  await page.clock.fastForward(30_000);
  await expect(exitImmersive).toBeAttached();
  await expect(textView).not.toBeAttached();
  await expect(chimes).toBeAttached();
});
