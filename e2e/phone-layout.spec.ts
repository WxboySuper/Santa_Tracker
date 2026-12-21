import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";
import { expectNoSeriousAxeIssues } from "./axe-check";

// The globe needs WebGL; software rendering keeps these tests working on machines and CI runners without a GPU.
test.use({ launchOptions: { args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] } });
// Software WebGL is slow on CI and every test waits for the globe to ease into place, so give each one triple the time.
test.beforeEach(() => { test.slow(); });
test.skip(({ browserName }) => browserName !== "chromium", "The software WebGL flags are Chromium flags.");

type Rect = { left: number; top: number; right: number; bottom: number };
type Cover = { selector: string; rect: Rect };

const PHONES = [
  { name: "360x740", width: 360, height: 740 },
  { name: "390x844", width: 390, height: 844 },
  { name: "430x932", width: 430, height: 932 },
  { name: "landscape 844x390", width: 844, height: 390 },
];
const MOMENTS = [
  { name: "at takeoff", offsetMs: 30_000 },
  { name: "mid-flight", offsetMs: 4 * 60 * 60 * 1000 },
];
// Half the sleigh's width and height, with its reindeer, in CSS pixels.
const MARKER = { x: 40, y: 16 };

/** Opens the tracker with the browser clock set `offsetMs` after takeoff. */
async function openTracker(page: Page, offsetMs: number, query = ""): Promise<void> {
  const route = await (await page.request.get("/api/route")).json() as { route_nodes: { schedule?: { departure_utc?: string | null } }[] };
  const takeoff = Date.parse(route.route_nodes[0]?.schedule?.departure_utc ?? "");
  expect(Number.isFinite(takeoff)).toBe(true);
  await page.clock.install({ time: new Date(takeoff + offsetMs) });
  // Without this the tracker would correct the faked clock back to the server's.
  await page.route("**/api/time", route => route.abort());
  await page.goto(`/tracker${query}`);
}

/** Santa's position on the canvas, once the globe has drawn him. */
async function santa(page: Page): Promise<{ x: number; y: number }> {
  const canvas = page.locator("canvas.tt-globe");
  await expect(canvas).toHaveAttribute("data-santa-y", /\d+/, { timeout: 30_000 });
  return page.evaluate(() => {
    const element = document.querySelector<HTMLCanvasElement>("canvas.tt-globe");
    return { x: Number(element?.dataset.santaX), y: Number(element?.dataset.santaY) };
  });
}

/** Everything that floats over the globe and is on screen now. */
async function covers(page: Page): Promise<Cover[]> {
  return page.evaluate(() => {
    const selectors = [".tl-sheet", ".tt-nav", ".tt-toolbar button", ".tl-panel", ".tracker-audio-toggle", ".tl-immersive-stack", ".tracker-arrival-card"];
    return selectors.flatMap(selector => [...document.querySelectorAll(selector)].flatMap(element => {
      const box = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const empty = !box.width || !box.height;
      if (empty) return [];
      if (style.visibility === "hidden") return [];
      return [{ selector, rect: { left: box.left, top: box.top, right: box.right, bottom: box.bottom } }];
    }));
  });
}

/** The first thing lying over Santa's marker, or null. */
async function coveredBy(page: Page): Promise<string | null> {
  const point = await santa(page);
  const hit = (await covers(page)).find(({ rect }) => point.x + MARKER.x > rect.left && point.x - MARKER.x < rect.right && point.y + MARKER.y > rect.top && point.y - MARKER.y < rect.bottom);
  return hit ? hit.selector : null;
}

/** Waits for the globe to settle with nothing over Santa. The globe eases toward its target, so this polls. */
async function expectSantaClear(page: Page): Promise<void> {
  await expect.poll(() => coveredBy(page), { timeout: 30_000, intervals: [250, 500, 1000] }).toBeNull();
}

for (const phone of PHONES) {
  test.describe(phone.name, () => {
    test.use({ viewport: { width: phone.width, height: phone.height }, isMobile: true, hasTouch: true });
    for (const moment of MOMENTS) {
      test(`nothing covers Santa ${moment.name}, and the sheet opens and closes`, async ({ page }) => {
        await openTracker(page, moment.offsetMs);
        const toggle = page.locator(".tl-sheet-toggle");
        await expect(toggle).toBeVisible({ timeout: 30_000 });
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        await expect(page.locator(".tl-panel").first()).toBeHidden();
        await expectSantaClear(page);

        await toggle.tap();
        await expect(toggle).toHaveAttribute("aria-expanded", "true");
        await expect(page.locator(".tl-panel-now")).toBeVisible();
        await expectSantaClear(page);
        // The globe eases toward its target on a slow software renderer, so poll instead of reading once.
        await expect.poll(async () => {
          const sheetTop = await page.locator(".tl-sheet").evaluate(element => element.getBoundingClientRect().top);
          return sheetTop - (await santa(page)).y;
        }, { timeout: 30_000, intervals: [250, 500, 1000] }).toBeGreaterThan(0);

        await page.keyboard.press("Escape");
        await expect(toggle).toHaveAttribute("aria-expanded", "false");
        await expect(toggle).toBeFocused();
        await expectSantaClear(page);
      });
    }
  });
}

test.describe("keyboard and reduced motion", () => {
  test.use({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });
  test("the sheet works from the keyboard, names what it controls, and respects reduced motion", async ({ page }) => {
    await openTracker(page, 4 * 60 * 60 * 1000);
    const toggle = page.locator(".tl-sheet-toggle");
    await expect(toggle).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".tl-sheet")).toHaveAccessibleName("Santa's flight details");
    const bodyId = await toggle.getAttribute("aria-controls");
    expect(bodyId).toBeTruthy();
    await toggle.focus();
    await page.keyboard.press("Enter");
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    const body = page.locator(`[id="${bodyId}"]`);
    await expect(body).toBeVisible();
    await expect(body).toHaveCSS("animation-name", "none");
    await expectNoSeriousAxeIssues(page);
    await page.keyboard.press("Tab");
    await expect(page.locator(":focus")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(body).toBeHidden();
    await expect(toggle).toBeFocused();
  });
});

test.describe("narrow phone toolbar", () => {
  test.use({ viewport: { width: 360, height: 740 }, isMobile: true, hasTouch: true });
  test("the toolbar no longer runs into the nav", async ({ page }) => {
    await openTracker(page, 4 * 60 * 60 * 1000);
    await expect(page.locator(".tt-toolbar button").first()).toBeVisible({ timeout: 30_000 });
    const overlaps = await page.evaluate(() => {
      const nav = (document.querySelector(".tt-nav")!).getBoundingClientRect();
      return [...document.querySelectorAll(".tt-toolbar button")].map(button => {
        const box = button.getBoundingClientRect();
        return box.left < nav.right && box.right > nav.left && box.top < nav.bottom && box.bottom > nav.top;
      });
    });
    expect(overlaps.length).toBeGreaterThan(0);
    expect(overlaps.some(Boolean)).toBe(false);
  });
});

test.describe("desktop", () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test("keeps both side panels and no sheet, with Santa clear of them", async ({ page }) => {
    await openTracker(page, 4 * 60 * 60 * 1000);
    await expect(page.locator(".tl-panel-now")).toBeVisible({ timeout: 30_000 });
    await expect(page.locator(".tl-panel-here")).toBeVisible();
    await expect(page.locator(".tl-sheet")).toHaveCount(0);
    await expectSantaClear(page);
  });
});

test.describe("immersive on a phone", () => {
  test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  test("find-me rests as one line, opens above the journey bar and keeps Santa clear", async ({ page }) => {
    await openTracker(page, 4 * 60 * 60 * 1000, "?mode=immersive");
    const toggle = page.getByRole("button", { name: /See when Santa reaches me/ });
    await expect(toggle).toBeVisible({ timeout: 30_000 });
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(page.getByRole("textbox", { name: "Choose a city or route stop" })).toBeHidden();
    await expectSantaClear(page);

    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-expanded", "true");
    await expect(page.getByRole("textbox", { name: "Choose a city or route stop" })).toBeVisible();
    await expectSantaClear(page);
    await expectNoSeriousAxeIssues(page);
    const [search, bar] = await page.evaluate(() => ["#tracker-city", "[aria-label='Journey progress']"].map(selector => document.querySelector(selector)?.getBoundingClientRect().top ?? -1));
    expect(search).toBeGreaterThan(0);
    expect(search).toBeLessThan(bar ?? 0);
  });

  test("the closed find-me sheet shows the visitor's arrival estimate, and the choice survives a resize", async ({ page }) => {
    await openTracker(page, 4 * 60 * 60 * 1000, "?mode=immersive");
    const toggle = page.getByRole("button", { name: /See when Santa reaches me/ });
    await expect(toggle).toBeVisible({ timeout: 30_000 });
    await toggle.tap();
    await page.getByRole("button", { name: "Use my time zone" }).tap();
    await expect(page.getByText(/Santa reaches you at/).first()).toBeVisible();
    await toggle.tap();
    await expect(toggle).toHaveAttribute("aria-expanded", "false");
    await expect(toggle).toContainText(/Santa reaches you at/);

    // Rotating or resizing past the phone breakpoint moves the panel; the visitor's choice stays.
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.getByRole("region", { name: "See when Santa reaches me" })).toContainText(/Santa reaches you at/);
  });
});

test.describe("immersive on the narrowest phone", () => {
  test.use({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  test("the chime toggle does not run into the toolbar", async ({ page }) => {
    await openTracker(page, 4 * 60 * 60 * 1000, "?mode=immersive");
    const chimes = page.locator(".tracker-audio-toggle");
    await expect(chimes).toBeVisible({ timeout: 30_000 });
    const boxes = await page.evaluate(() => [...document.querySelectorAll(".tt-toolbar button")].map(button => button.getBoundingClientRect()).filter(box => box.width > 0).map(box => ({ left: box.left, top: box.top, right: box.right, bottom: box.bottom })));
    const chime = await chimes.boundingBox();
    expect(boxes.length).toBeGreaterThan(0);
    for (const box of boxes) {
      const overlaps = chime !== null && chime.x < box.right && chime.x + chime.width > box.left && chime.y < box.bottom && chime.y + chime.height > box.top;
      expect(overlaps).toBe(false);
    }
  });
});

const TAP_TARGET_MIN_PX = 44;
const TAP_TARGET_PHONES = [
  { name: "narrow 360x740", width: 360, height: 740 },
  { name: "portrait 390x844", width: 390, height: 844 },
  { name: "landscape 844x390", width: 844, height: 390 },
];

/** Returns bounding boxes of visible interactive controls that are smaller than 44x44 CSS px. */
async function smallTapTargets(page: Page): Promise<{ label: string; selector: string; width: number; height: number }[]> {
  return page.evaluate((minPx) => {
    const isHidden = (style: CSSStyleDeclaration): boolean =>
      [style.display === "none", style.visibility === "hidden", style.opacity === "0"].some(Boolean);
    const isTooSmall = (box: DOMRect): boolean =>
      Math.min(box.width, box.height) > 0 && Math.min(box.width, box.height) < minPx - 0.1;
    const describe = (el: HTMLElement, box: DOMRect) => {
      const label = (el.getAttribute("aria-label") ?? el.textContent ?? el.tagName).trim().slice(0, 60);
      const selector = el.className ? `${el.tagName.toLowerCase()}.${el.className.trim().split(/\s+/).join(".")}` : el.tagName.toLowerCase();
      return { label, selector, width: Math.round(box.width * 10) / 10, height: Math.round(box.height * 10) / 10 };
    };
    return [...document.querySelectorAll<HTMLElement>("a, button, [role='button']")].flatMap((el) => {
      if (isHidden(getComputedStyle(el))) return [];
      const box = el.getBoundingClientRect();
      return isTooSmall(box) ? [describe(el, box)] : [];
    });
  }, TAP_TARGET_MIN_PX);
}

for (const phone of TAP_TARGET_PHONES) {
  test.describe(`tap targets ${phone.name}`, () => {
    test.use({ viewport: { width: phone.width, height: phone.height }, isMobile: true, hasTouch: true });

    test("tracker controls are at least 44x44 px", async ({ page }) => {
      await openTracker(page, 4 * 60 * 60 * 1000);
      await expect(page.locator(".tt-nav-link").first()).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".tt-toolbar button").first()).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".tl-sheet-toggle")).toBeVisible({ timeout: 30_000 });
      expect(await smallTapTargets(page)).toEqual([]);
    });

    test("immersive tracker controls are at least 44x44 px", async ({ page }) => {
      await openTracker(page, 4 * 60 * 60 * 1000, "?mode=immersive");
      await expect(page.locator(".tracker-audio-toggle")).toBeVisible({ timeout: 30_000 });
      await expect(page.locator(".tt-toolbar button").first()).toBeVisible({ timeout: 30_000 });
      expect(await smallTapTargets(page)).toEqual([]);
    });
  });
}
