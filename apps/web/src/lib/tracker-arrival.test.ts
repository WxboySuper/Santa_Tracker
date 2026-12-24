import { describe, expect, it } from "vitest";
import { estimateArrival } from "./tracker-arrival";
import { validateStoredPlace } from "./tracker-place";
import type { RouteNode } from "./locations";

const route = [
  { id: "east", type: "DELIVERY", location: { name: "East", lat: 40, lng: -73, timezone_offset: -5 }, schedule: { arrival_utc: "2026-12-25T02:00:00Z" } },
  { id: "west", type: "DELIVERY", location: { name: "West", lat: 37, lng: -122, timezone_offset: -8 }, schedule: { arrival_utc: "2026-12-25T07:00:00Z" } },
] as RouteNode[];

describe("estimateArrival", () => {
  it("never points a visitor at the North Pole start or end", () => {
    const withPole = [
      { id: "end", type: "END", location: { name: "North Pole", lat: 89, lng: 0, timezone_offset: 0 }, schedule: { arrival_utc: "2026-12-25T14:00:00Z" } },
      ...route,
    ] as RouteNode[];
    const result = estimateArrival({ name: "Svalbard", lat: 78, lng: 15 }, withPole, new Date("2026-12-25T00:00:00Z"));
    expect(result?.stop.id).not.toBe("end");
  });

  it("selects the nearest future stop by coordinates using the injected clock", () => {
    const result = estimateArrival({ name: "San Francisco", lat: 37.7, lng: -122.4 }, route, new Date("2026-12-25T00:00:00Z"));
    expect(result?.stop.location.name).toBe("West");
    expect(result?.at.toISOString()).toBe("2026-12-25T07:00:00.000Z");
  });

  it("keeps the closest stop after Santa has been, instead of moving to a later one", () => {
    const result = estimateArrival({ name: "New York", lat: 40.7, lng: -74 }, route, new Date("2026-12-25T03:00:00Z"));
    expect(result?.at.toISOString()).toBe("2026-12-25T02:00:00.000Z");
  });

  it("uses timezone offset when coordinates are unavailable", () => {
    const result = estimateArrival({ name: "New York", timezone: "America/New_York" }, route, new Date("2026-12-25T00:00:00Z"));
    expect(result?.stop.location.name).toBe("East");
  });

  it("measures coordinate distance across the antimeridian", () => {
    const crossingRoute = [
      { id: "dateline", type: "DELIVERY", location: { name: "Dateline", lat: 0, lng: -179.8 }, schedule: { arrival_utc: "2030-12-25T02:00:00Z" } },
      { id: "far", type: "DELIVERY", location: { name: "Far", lat: 0, lng: 0 }, schedule: { arrival_utc: "2030-12-25T03:00:00Z" } },
    ] as RouteNode[];
    const result = estimateArrival({ name: "Island", lat: 0, lng: 179.8 }, crossingRoute, new Date("2030-12-25T00:00:00Z"));
    expect(result?.stop.location.name).toBe("Dateline");
  });
});

describe("validateStoredPlace", () => {
  it("accepts route stops and curated cities with valid fields", () => {
    expect(validateStoredPlace({ name: "East", lat: 40, lng: -73 }, route)?.name).toBe("East");
    expect(validateStoredPlace({ name: "East", lat: 40.01, lng: -73 }, route)?.name).toBe("East");
    expect(validateStoredPlace({ name: "London", lat: 51.5072, lng: -0.1276, timezone: "Europe/London" }, route)?.name).toBe("London");
    expect(validateStoredPlace({ name: "America/New_York", timezone: "America/New_York" }, route)?.timezone).toBe("America/New_York");
  });

  it.each([
    null,
    { name: "", lat: 40, lng: -73 },
    { name: "East", lat: Number.NaN, lng: -73 },
    { name: "East", lat: 40 },
    { name: "East", lat: 40, lng: -73, timezone: "Mars/Olympus" },
    { name: "Removed Stop", lat: 40, lng: -73 },
    { name: "New York", lat: 40, lng: -73 },
    { name: "Local", timezone: "Unknown/Zone" },
    { name: "Someone Else", timezone: "America/New_York" },
  ])("rejects malformed or stale stored choices: %o", value => {
    expect(validateStoredPlace(value, route)).toBeNull();
  });
});
