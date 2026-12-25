import { describe, expect, it } from "vitest";
import { FLIGHT_DURATION_MS, hasLanded, takeoffForYear } from "./countdown";
import { deriveHomeCards } from "./home-cards";
import { loadRouteNodesRaw } from "./locations";

const tracker = (at: string) => deriveHomeCards({ now: new Date(at), adventAllowed: true, trackerAllowed: true }).tracker.status;

describe("landing", () => {
  it("matches the published route's last arrival", async () => {
    const last = (await loadRouteNodesRaw()).at(-1)?.schedule?.arrival_utc ?? "";
    expect(Date.parse(last)).toBe(takeoffForYear(2026) + FLIGHT_DURATION_MS);
  });

  it("says Santa is home only after the last arrival", () => {
    expect(tracker("2026-12-25T13:00:00Z")).toBe("open");
    expect(tracker("2026-12-25T13:20:00Z")).toBe("landed");
    expect(tracker("2027-01-03T12:00:00Z")).toBe("landed");
    expect(hasLanded(new Date("2026-12-24T12:00:00Z"))).toBe(false);
  });
});
