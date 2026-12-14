import { describe, expect, it } from "vitest";
import { deriveJourneyState } from "@santa-tracker/route-engine";
import type { RouteNode } from "../locations";
import { routeNodesToContractRoute } from "../route-bridge";
import { computeSantaPosition } from "../tracker-position";

const sampleNodes: RouteNode[] = [
  {
    id: "north-pole",
    type: "START",
    location: { name: "North Pole", lat: 80, lng: 0, timezone_offset: 0 },
    schedule: { arrival_utc: "2026-12-24T00:00:00.000Z", departure_utc: "2026-12-24T01:00:00.000Z" },
    stop_experience: { duration_seconds: 0 },
  },
  {
    id: "london",
    type: "DELIVERY",
    location: { name: "London", lat: 51.5, lng: -0.1, timezone_offset: 0 },
    schedule: { arrival_utc: "2026-12-24T02:00:00.000Z", departure_utc: "2026-12-24T02:30:00.000Z" },
    stop_experience: { duration_seconds: 0 },
  },
];

describe("tracker position", () => {
  it("derives journey state from published nodes", () => {
    const { route } = routeNodesToContractRoute(sampleNodes);
    const state = deriveJourneyState(route, new Date("2026-12-24T01:30:00.000Z"));
    expect(state.isComplete).toBe(false);
    expect(state.currentIndex).not.toBeNull();
  });

  it("interpolates Santa between timed stops", () => {
    const position = computeSantaPosition(sampleNodes, new Date("2026-12-24T01:30:00.000Z"));
    expect(position).not.toBeNull();
    expect(position?.lat).toBeGreaterThan(51);
    expect(position?.lat).toBeLessThan(80);
  });
});

describe("tracker position across the antimeridian", () => {
  const crossing: RouteNode[] = [
    {
      id: "a",
      type: "START",
      location: { name: "West of line", lat: 0, lng: 179, timezone_offset: 12 },
      schedule: { arrival_utc: "2026-12-24T00:00:00.000Z", departure_utc: "2026-12-24T01:00:00.000Z" },
      stop_experience: { duration_seconds: 0 },
    },
    {
      id: "b",
      type: "DELIVERY",
      location: { name: "East of line", lat: 0, lng: -179, timezone_offset: -12 },
      schedule: { arrival_utc: "2026-12-24T03:00:00.000Z", departure_utc: "2026-12-24T03:30:00.000Z" },
      stop_experience: { duration_seconds: 0 },
    },
  ];

  it("takes the short way across the dateline instead of sweeping through lng 0", () => {
    const position = computeSantaPosition(crossing, new Date("2026-12-24T02:00:00.000Z"));
    expect(position).not.toBeNull();
    expect(Math.abs(position!.lng)).toBeGreaterThan(178);
  });
});

describe("tracker position on the launch and return legs", () => {
  const stop = ({ id, type, lat }: { id: string; type: string; lat: number }, arrival: string | null, departure: string): RouteNode => ({
    id,
    type,
    location: { name: id, lat, lng: 0, timezone_offset: 0 },
    schedule: { arrival_utc: arrival, departure_utc: departure },
  });
  const flight = [
    stop({ id: "pole", type: "START", lat: 80 }, null, "2026-12-24T10:00:00.000Z"),
    stop({ id: "stop", type: "DELIVERY", lat: 0 }, "2026-12-24T11:00:00.000Z", "2026-12-24T11:00:30.000Z"),
    stop({ id: "home", type: "END", lat: 80 }, "2026-12-24T12:00:30.000Z", "2026-12-24T12:00:31.000Z"),
  ];
  const at = (time: string) => {
    const position = computeSantaPosition(flight, new Date(time));
    if (!position) throw new Error(`no position at ${time}`);
    return position;
  };

  it("waits at the launch node before takeoff, heading for the first stop", () => {
    const position = at("2026-12-24T09:00:00.000Z");
    expect(position.lat).toBe(80);
    expect(position.journey).toMatchObject({ currentIndex: null, nextIndex: 1, isComplete: false });
  });

  it("flies the launch leg instead of waiting at the first stop", () => {
    const position = at("2026-12-24T10:30:00.000Z");
    expect(position.lat).toBeCloseTo(40, 5);
    expect(position.journey).toMatchObject({ currentIndex: 0, nextIndex: 1, isComplete: false });
  });

  it("flies the return leg and finishes only on arriving home", () => {
    const returning = at("2026-12-24T11:30:30.000Z");
    expect(returning.lat).toBeCloseTo(40, 5);
    expect(returning.journey).toMatchObject({ currentIndex: 1, nextIndex: 2, isComplete: false });
    expect(at("2026-12-24T13:00:00.000Z").journey.isComplete).toBe(true);
    expect(at("2026-12-24T13:00:00.000Z").lat).toBe(80);
  });
});
