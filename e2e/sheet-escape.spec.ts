import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";

// Phone viewports below 760px wide trigger the bottom sheet on Chromium, Firefox, and WebKit without requiring `isMobile`.
const VIEWPORTS = [
  { name: "portrait 390x664", width: 390, height: 664 },
  { name: "landscape 750x342", width: 750, height: 342 },
];

/** Opens the tracker with the browser clock set 4 hours after takeoff. */
async function openMidFlight(page: Page): Promise<void> {
  const route = await (await page.request.get("/api/route")).json() as {
    route_nodes: { schedule?: { departure_utc?: string | null } }[];
  };
  const takeoff = Date.parse(route.route_nodes[0]?.schedule?.departure_utc ?? "");
  expect(Number.isFinite(takeoff)).toBe(true);
  await page.clock.install({ time: new Date(takeoff + 4 * 60 * 60 * 1000) });
  await page.goto("/tracker");
}

for (const viewport of VIEWPORTS) {
  test.describe(`bottom sheet Escape (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("closes on Escape after pointer activation and returns focus to toggle", async ({ page, hasTouch }) => {
      await openMidFlight(page);
      const toggle = page.locator(".tl-sheet-toggle");
      await expect(toggle).toBeVisible({ timeout: 30_000 });
      await expect(toggle).toHaveAttribute("aria-expanded", "false");

      if (hasTouch) {
        await toggle.tap();
      } else {
        await toggle.click();
      }
      await expect(toggle).toHaveAttribute("aria-expanded", "true");
      await expect(page.locator(".tl-panel-now")).toBeVisible();

      await page.keyboard.press("Escape");
      await expect(toggle).toHaveAttribute("aria-expanded", "false");
      await expect(toggle).toBeFocused();
    });
  });
}

test.describe("bottom sheet Escape focus preservation", () => {
  test.use({ viewport: { width: 390, height: 664 } });

  test("does not steal focus when Escape is pressed from outside the sheet", async ({ page, hasTouch }) => {
    await openMidFlight(page);
    const toggle = page.locator(".tl-sheet-toggle");
    await expect(toggle).toBeVisible({ timeout: 30_000 });
    if (hasTouch) {
      await toggle.tap();
    } else {
      await toggle.click();
    }
    await expect(toggle).toHaveAttribute("aria-expanded", "true");

    const navLink = page.locator(".tt-nav a").first();
    await navLink.focus();
    await expect(navLink).toBeFocused();

    await page.keyboard.press("Escape");
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(navLink).toBeFocused();
  });
});
