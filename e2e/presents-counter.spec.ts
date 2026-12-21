import { expect, test } from "./fixtures";
import type { Page } from "@playwright/test";
import { interpolatePresentsDeliveredFromRouteNodes, PRESENTS_TOTAL } from "../packages/route-engine/src/stats";

type ApiNode = { type: string; schedule?: { arrival_utc?: string | null; departure_utc?: string | null }; stop_experience?: { presents?: number | null } };
type Flight = { nodes: ApiNode[]; takeoff: number; landing: number };

const MINUTE = 60_000;

/** The route the open server serves, with takeoff and landing, so each test can pick its moment from the schedule. */
async function loadFlight(page: Page): Promise<Flight> {
  const response = await page.request.get("/api/route");
  expect(response.ok()).toBe(true);
  const { route_nodes: nodes } = await response.json() as { route_nodes: ApiNode[] };
  const takeoff = Date.parse(nodes[0]?.schedule?.departure_utc ?? "");
  const landing = Date.parse(nodes.at(-1)?.schedule?.arrival_utc ?? "");
  expect(Number.isFinite(takeoff) && Number.isFinite(landing)).toBe(true);
  return { nodes, takeoff, landing };
}

// Specs here fake the browser clock; without this the tracker would correct it back to the server's.
test.beforeEach(async ({ page }) => { await page.route("**/api/time", route => route.abort()); });

/** Holds the page's clock still at `at`; the tracker still ticks, so the counter redraws at that instant. */
async function openTrackerAt(page: Page, at: number, path = "/tracker") {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.clock.setFixedTime(at);
  await page.goto(path);
}

/** The first minute at which the route's count reaches `target`. */
function minuteReaching(flight: Flight, target: number): number {
  for (let at = flight.takeoff; at <= flight.landing; at += MINUTE) {
    if (interpolatePresentsDeliveredFromRouteNodes(flight.nodes, at) >= target) return at;
  }
  throw new Error(`The route never reaches ${target} presents`);
}

const counter = (page: Page) => page.getByRole("group", { name: "Presents delivered" });
const figure = (page: Page) => page.locator(".tt-presents-count");

async function shownCount(page: Page): Promise<number> {
  return Number((await figure(page).innerText()).replaceAll(",", ""));
}

test.describe("presents counter", () => {
  test("reads zero before takeoff and says nothing out loud", async ({ page }) => {
    const flight = await loadFlight(page);
    await openTrackerAt(page, flight.takeoff - 60 * MINUTE);
    await expect(counter(page)).toBeVisible();
    await expect(figure(page)).toHaveText("0");
    await expect(counter(page)).toContainText("presents delivered");
    await expect(counter(page).getByRole("status")).toHaveText("");
  });

  test("shows the exact count for the moment, from the same route as the rest of the tracker", async ({ page }) => {
    const flight = await loadFlight(page);
    const at = flight.takeoff + Math.floor((flight.landing - flight.takeoff) / 3);
    await openTrackerAt(page, at);
    const expected = interpolatePresentsDeliveredFromRouteNodes(flight.nodes, at);
    expect(expected).toBeGreaterThan(0);
    expect(expected).toBeLessThan(PRESENTS_TOTAL);
    await expect(figure(page)).toHaveText(new Intl.NumberFormat("en-GB").format(expected));
    await expect(counter(page)).toHaveAttribute("data-phase", "delivering");
  });

  test("shows every present delivered after landing", async ({ page }) => {
    const flight = await loadFlight(page);
    await openTrackerAt(page, flight.landing + 60 * MINUTE);
    await expect(figure(page)).toHaveText("7,000,000,000");
    await expect(counter(page)).toContainText("Merry Christmas");
    await expect(counter(page)).toHaveAttribute("data-phase", "done");
  });

  test("keeps the changing number out of any live region and announces each billion once", async ({ page }) => {
    const flight = await loadFlight(page);
    const second = minuteReaching(flight, 2_000_000_000);
    await openTrackerAt(page, second - 2 * MINUTE);
    await expect(figure(page)).toBeVisible();
    expect(await figure(page).evaluate(element => element.closest("[aria-live], [role='status'], [role='alert']") === null)).toBe(true);
    const announcer = counter(page).getByRole("status");
    // Opening the page part-way through the night is silent.
    await expect(announcer).toHaveText("");
    await page.clock.setFixedTime(second + 2 * MINUTE);
    await expect(announcer).toHaveText("2 billion presents delivered so far.", { timeout: 10_000 });
    // Moving within the same billion does not repeat it.
    await page.clock.setFixedTime(second + 4 * MINUTE);
    await expect.poll(() => shownCount(page)).toBeGreaterThan(2_000_000_000);
    await expect(announcer).toHaveText("2 billion presents delivered so far.");
  });

  test("announces the end of the night", async ({ page }) => {
    const flight = await loadFlight(page);
    await openTrackerAt(page, flight.landing - 120 * MINUTE);
    const announcer = counter(page).getByRole("status");
    await expect(announcer).toHaveText("");
    await page.clock.setFixedTime(flight.landing + 60 * MINUTE);
    await expect(announcer).toHaveText("All 7 billion presents delivered. Merry Christmas.", { timeout: 10_000 });
  });

  test("fits on a phone without covering the nav, the toolbar or the panels", async ({ page }) => {
    const flight = await loadFlight(page);
    await page.clock.setFixedTime(flight.takeoff + (flight.landing - flight.takeoff) / 2);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/tracker");
    await expect(figure(page)).toBeVisible();
    const box = await counter(page).boundingBox();
    expect(box).not.toBeNull();
    expect(box!.x).toBeGreaterThanOrEqual(0);
    expect(box!.x + box!.width).toBeLessThanOrEqual(390);
    const others = await page.locator(".tt-nav, .tl-panel, .tt-card").evaluateAll(elements => elements.map(element => {
      const { x, y, width, height } = element.getBoundingClientRect();
      return { x, y, width, height };
    }));
    expect(others.length).toBeGreaterThan(1);
    for (const other of others) {
      const apart = box!.y + box!.height <= other.y || other.y + other.height <= box!.y || box!.x + box!.width <= other.x || other.x + other.width <= box!.x;
      expect(apart, `counter overlaps ${JSON.stringify(other)}`).toBe(true);
    }
  });

  for (const width of [360, 390]) test(`moves the other left-hand chrome down a row on a ${width}px phone, so the pill never sits on it`, async ({ page }) => {
    const flight = await loadFlight(page);
    await page.clock.setFixedTime(flight.landing + 60 * MINUTE);
    await page.setViewportSize({ width, height: 844 });
    await page.goto("/tracker");
    await expect(figure(page)).toBeVisible();
    // The flight and feed layouts and the flat map's zoom control are not on the public page, so draw stand-ins
    // that the stylesheet treats the same way.
    await page.locator(".tt-root").evaluate(root => {
      for (const [tag, className] of [["aside", "tl-flight"], ["aside", "tl-feed"], ["div", "ol-zoom"]] as const) {
        const element = document.createElement(tag);
        element.className = className === "ol-zoom" ? "ol-zoom ol-control" : className;
        element.dataset.standin = className;
        element.style.display = "block";
        element.style.minHeight = "2rem";
        root.querySelector(".tracker-stage")?.append(element);
      }
    });
    const pill = (await counter(page).boundingBox())!;
    for (const name of ["tl-flight", "tl-feed", "ol-zoom"]) {
      const box = (await page.locator(`[data-standin="${name}"]`).boundingBox())!;
      expect(box.y, `${name} starts below the pill (${JSON.stringify(pill)})`).toBeGreaterThanOrEqual(pill.y + pill.height);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await expect(page.locator('[data-standin="tl-flight"]')).toHaveCSS("margin-top", "0px");
  });

  for (const width of [360, 390, 430, 768, 1024, 1041, 1280]) {
    test(`never overlaps the nav or the toolbar at ${width}px, even with the widest text`, async ({ page }) => {
      const flight = await loadFlight(page);
      await page.clock.setFixedTime(flight.landing + 60 * MINUTE);
      await page.setViewportSize({ width, height: 800 });
      await page.goto("/tracker");
      await expect(counter(page)).toContainText("Merry Christmas");
      const pill = (await counter(page).boundingBox())!;
      for (const selector of [".tt-nav", ".tt-toolbar"]) {
        const other = (await page.locator(selector).boundingBox())!;
        const apart = pill.y + pill.height <= other.y || other.y + other.height <= pill.y || pill.x + pill.width <= other.x || other.x + other.width <= pill.x;
        expect(apart, `${selector} ${JSON.stringify(other)} vs pill ${JSON.stringify(pill)}`).toBe(true);
      }
      expect(pill.x + pill.width).toBeLessThanOrEqual(width);
    });
  }

  test("stays in the top row between the nav and the toolbar on a desktop", async ({ page }) => {
    const flight = await loadFlight(page);
    await openTrackerAt(page, flight.takeoff + (flight.landing - flight.takeoff) / 2);
    await expect(figure(page)).toBeVisible();
    const box = (await counter(page).boundingBox())!;
    const nav = (await page.locator(".tt-nav").boundingBox())!;
    const toolbar = (await page.locator(".tt-toolbar").boundingBox())!;
    expect(box.x).toBeGreaterThan(nav.x + nav.width);
    expect(box.x + box.width).toBeLessThan(toolbar.x);
    expect(box.y).toBeLessThan(nav.y + nav.height);
  });

  test("shows in the text view's own layout, not as a floating pill", async ({ page }) => {
    const flight = await loadFlight(page);
    await openTrackerAt(page, flight.takeoff + (flight.landing - flight.takeoff) / 2);
    await expect(page.locator(".tt-presents-header")).toBeVisible();
    await page.getByRole("button", { name: "Show text view" }).click();
    await expect(page.getByRole("region", { name: "Show text view" })).toBeVisible();
    await expect(page.locator(".tt-presents-header")).toHaveCount(0);
    const inline = page.locator(".tt-textview .tt-presents-inline");
    await expect(inline).toBeVisible();
    await expect(inline.locator(".tt-presents-count")).not.toHaveText("0");
  });

  test("shows in the immersive bar, not as a pill over the fullscreen map", async ({ page }) => {
    const flight = await loadFlight(page);
    await openTrackerAt(page, flight.takeoff + (flight.landing - flight.takeoff) / 2, "/tracker?mode=immersive");
    await expect(page.getByRole("button", { name: "Exit immersive mode" })).toBeVisible();
    await expect(page.locator(".tt-presents-header")).toHaveCount(0);
    await expect(page.locator(".tracker-stage .tt-presents-inline .tt-presents-count")).not.toHaveText("0");
    // The bar is dark in every theme, so the figure is white.
    await expect(page.locator(".tracker-stage .tt-presents-inline")).toHaveCSS("color", "rgb(255, 255, 255)");
  });

  test("stops the sparkle for visitors who ask for reduced motion", async ({ page }) => {
    const flight = await loadFlight(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openTrackerAt(page, flight.takeoff + (flight.landing - flight.takeoff) / 2);
    await expect(counter(page)).toHaveAttribute("data-phase", "delivering");
    await expect(page.locator(".tt-presents-icon")).toHaveCSS("animation-name", "none");
  });

  test("sparkles while delivering for everyone else", async ({ page }) => {
    const flight = await loadFlight(page);
    await page.emulateMedia({ reducedMotion: "no-preference" });
    // A two-core CI runner counts as a low-performance device, which turns the sparkle off by design.
    await page.addInitScript(() => Object.defineProperty(navigator, "hardwareConcurrency", { value: 8 }));
    await openTrackerAt(page, flight.takeoff + (flight.landing - flight.takeoff) / 2);
    await expect(page.locator(".tt-presents-icon")).toHaveCSS("animation-name", "tt-presents-twinkle");
  });
});
