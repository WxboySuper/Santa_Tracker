import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { PRESENTS_TOTAL } from "@santa-tracker/route-engine";
import { loadRouteNodesRaw, type RouteNode } from "../locations";
import { routeNodesToContractRoute } from "../route-bridge";
import { highestMilestone, milestoneToAnnounce, presentsCount, presentsMilestone } from "../tracker-presents";

const published = path.resolve(__dirname, "../../../data/santa_route.json");

/** A START, two deliveries and an END. The deliveries split the total 3 to 1. */
function route(allocations: [number, number] = [5_250_000_000, 1_750_000_000]): RouteNode[] {
  const place = (name: string) => ({ name, lat: 10, lng: 10, timezone_offset: 0 });
  return [
    { id: "start", type: "START", location: place("North Pole"), schedule: { arrival_utc: null, departure_utc: "2026-12-24T10:00:00.000Z" }, stop_experience: { presents_delivered_at_stop: 0 } },
    { id: "a", type: "DELIVERY", location: place("A"), schedule: { arrival_utc: "2026-12-24T11:00:00.000Z", departure_utc: "2026-12-24T12:00:00.000Z" }, stop_experience: { presents: allocations[0] } },
    { id: "b", type: "DELIVERY", location: place("B"), schedule: { arrival_utc: "2026-12-24T13:00:00.000Z", departure_utc: "2026-12-24T14:00:00.000Z" }, stop_experience: { presents: allocations[1] } },
    { id: "end", type: "END", location: place("North Pole"), schedule: { arrival_utc: "2026-12-24T15:00:00.000Z", departure_utc: "2026-12-24T15:00:01.000Z" }, stop_experience: { presents_delivered_at_stop: 0 } },
  ];
}

const at = (iso: string) => Date.parse(iso);

describe("presents counter", () => {
  it("reads zero before takeoff, and at takeoff", () => {
    expect(presentsCount(route(), at("2026-12-24T09:00:00.000Z"))).toEqual({ delivered: 0, total: PRESENTS_TOTAL, fraction: 0, phase: "before" });
    expect(presentsCount(route(), at("2026-12-24T10:00:00.000Z"))?.phase).toBe("before");
  });

  it("grows through the flight and the stops", () => {
    const samples = ["10:30", "11:00", "11:30", "12:00", "12:30", "13:00", "13:30", "14:00"].map(time => presentsCount(route(), at(`2026-12-24T${time}:00.000Z`)));
    const values = samples.map(sample => sample?.delivered ?? -1);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values[0]).toBeGreaterThan(0);
    expect(samples.every(sample => sample?.phase === "delivering" || sample?.delivered === PRESENTS_TOTAL)).toBe(true);
  });

  it("puts 30% of a stop's presents down on arrival and the rest while Santa is there", () => {
    expect(presentsCount(route(), at("2026-12-24T11:00:00.000Z"))?.delivered).toBe(Math.floor(5_250_000_000 * 0.3));
    expect(presentsCount(route(), at("2026-12-24T11:30:00.000Z"))?.delivered).toBe(Math.floor(5_250_000_000 * 0.65));
  });

  it("is deterministic: the same route and instant always give the same count", () => {
    const instant = at("2026-12-24T11:23:45.000Z");
    expect(presentsCount(route(), instant)).toEqual(presentsCount(route(), instant));
  });

  it("is exactly the full total once the last stop is done, and stays there", () => {
    const done = presentsCount(route(), at("2026-12-24T14:00:00.000Z"));
    expect(done).toEqual({ delivered: PRESENTS_TOTAL, total: PRESENTS_TOTAL, fraction: 1, phase: "done" });
    expect(presentsCount(route(), at("2026-12-25T20:00:00.000Z"))?.delivered).toBe(PRESENTS_TOTAL);
  });

  it("leaves the counter off when the route cannot support it", () => {
    expect(presentsCount(route([1, 2]), at("2026-12-24T12:00:00.000Z"))).toBeNull();
    expect(presentsCount([], at("2026-12-24T12:00:00.000Z"))).toBeNull();
    expect(presentsCount(route(), Number.NaN)).toBeNull();
    const missing = route();
    missing[1] = { ...missing[1]!, stop_experience: {} };
    expect(presentsCount(missing, at("2026-12-24T12:00:00.000Z"))).toBeNull();
  });

  it("leaves the counter off for allocations that are not whole, non-negative counts", () => {
    // They sum to the total, but one of them is negative.
    const odd = route([PRESENTS_TOTAL + 5, -5]);
    expect(presentsCount(odd, at("2026-12-24T12:30:00.000Z"))).toBeNull();
  });

  it("counts the same from the timed stops the tracker passes as from the whole route, including the launch leg", async () => {
    const nodes = await loadRouteNodesRaw(await readFile(published, "utf8"));
    const { timedNodes } = routeNodesToContractRoute(nodes);
    expect(timedNodes[0]?.type).toBe("START");
    const takeoff = at("2026-12-24T10:00:00.000Z");
    for (const offset of [1, 30, 60, 90, 120, 600, 1200, 1700]) {
      const instant = takeoff + offset * 1000;
      expect(presentsCount(timedNodes, instant)).toEqual(presentsCount(nodes, instant));
    }
    expect(presentsCount(timedNodes, takeoff + 60_000)!.delivered).toBeGreaterThan(0);
  });

  it("counts the published 654-stop route from zero to 7 billion, never backwards", async () => {
    const nodes = await loadRouteNodesRaw(await readFile(published, "utf8"));
    expect(nodes.filter(node => node.type === "DELIVERY")).toHaveLength(654);
    const takeoff = at("2026-12-24T10:00:00.000Z");
    expect(presentsCount(nodes, takeoff - 1)?.delivered).toBe(0);
    let previous = 0;
    for (let minutes = 0; minutes <= 29 * 60; minutes += 7) {
      const count = presentsCount(nodes, takeoff + minutes * 60_000);
      expect(count).not.toBeNull();
      expect(count!.delivered).toBeGreaterThanOrEqual(previous);
      previous = count!.delivered;
    }
    expect(previous).toBe(PRESENTS_TOTAL);
    expect(presentsCount(nodes, at("2026-12-25T13:05:05.000Z"))?.phase).toBe("done");
  });
});

describe("presents milestones", () => {
  it("counts whole billions", () => {
    expect(presentsMilestone(0)).toBe(0);
    expect(presentsMilestone(999_999_999)).toBe(0);
    expect(presentsMilestone(1_000_000_000)).toBe(1);
    expect(presentsMilestone(PRESENTS_TOTAL)).toBe(7);
  });

  it("announces only a billion crossed on the way up", () => {
    expect(milestoneToAnnounce(null, 3)).toBeNull();
    expect(milestoneToAnnounce(2, 2)).toBeNull();
    expect(milestoneToAnnounce(2, 3)).toBe(3);
    expect(milestoneToAnnounce(5, 2)).toBeNull();
  });

  it("does not repeat a billion after a clock that ran backwards and forwards again", () => {
    // 3 billion heard, clock seeks back to 1, then runs forward through 2 and 3 again.
    let seen: number | null = null;
    const heard: number[] = [];
    for (const milestone of [2, 3, 1, 1, 2, 3, 4]) {
      const announce = milestoneToAnnounce(seen, milestone);
      seen = highestMilestone(seen, milestone);
      if (announce !== null) heard.push(announce);
    }
    expect(heard).toEqual([3, 4]);
  });
});

describe("presents survive an admin edit", () => {
  it("keeps each stop's allocation when the route is loaded as a flat list and saved back", async () => {
    const { mkdtemp, readFile: read, rm } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const { loadSantaRouteFromJson, saveSantaRouteToJson } = await import("../locations");
    const source = await read(published, "utf8");
    const dir = await mkdtemp(path.join(tmpdir(), "presents-roundtrip-"));
    try {
      const target = path.join(dir, "santa_route.json");
      await saveSantaRouteToJson(await loadSantaRouteFromJson(source), target);
      const saved = await loadRouteNodesRaw(await read(target, "utf8"));
      const original = await loadRouteNodesRaw(source);
      const allocations = (nodes: RouteNode[]) => nodes.filter(node => node.type === "DELIVERY").map(node => node.stop_experience?.presents);
      expect(allocations(saved)).toEqual(allocations(original));
      const delivered = (nodes: RouteNode[]) => nodes.filter(node => node.type === "DELIVERY").map(node => node.stop_experience?.presents_delivered_at_stop);
      // The route audit expects each stop's two fields to agree.
      expect(delivered(saved)).toEqual(allocations(saved));
      expect(allocations(saved).reduce((sum, value) => sum! + (value ?? 0), 0)).toBe(PRESENTS_TOTAL);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
  it("keeps a stop's allocation from an admin create or import payload", async () => {
    const { createLocationFromPayload } = await import("../locations");
    const entry = createLocationFromPayload({ name: "Dili", latitude: -8.55, longitude: 125.57, utc_offset: 9, presents: 1234 });
    expect(entry.presents).toBe(1234);
    const older = createLocationFromPayload({ name: "Dili", latitude: -8.55, longitude: 125.57, utc_offset: 9, presents_delivered_at_stop: 99 });
    expect(older.presents).toBe(99);
  });

  it("reads an older document that only has presents_delivered_at_stop", async () => {
    const [node] = await loadRouteNodesRaw({
      route_nodes: [
        { id: "a", type: "DELIVERY", location: { name: "A", lat: 1, lng: 2, timezone_offset: 0 }, stop_experience: { presents_delivered_at_stop: 500 } },
      ],
    });
    expect(node?.stop_experience?.presents).toBe(500);
    expect(node?.stop_experience?.presents_delivered_at_stop).toBe(500);
  });

  it("keeps the allocation in a legacy flat route document", async () => {
    const { loadSantaRouteFromJson, saveSantaRouteToJson } = await import("../locations");
    const { mkdtemp, readFile: read, rm, writeFile } = await import("node:fs/promises");
    const { tmpdir } = await import("node:os");
    const dir = await mkdtemp(path.join(tmpdir(), "presents-legacy-"));
    try {
      const target = path.join(dir, "santa_route.json");
      await writeFile(target, JSON.stringify({ route: [{ name: "A", latitude: 1, longitude: 2, utc_offset: 0, presents: 42 }] }));
      await saveSantaRouteToJson(await loadSantaRouteFromJson(JSON.parse(await read(target, "utf8"))), target);
      const saved = JSON.parse(await read(target, "utf8"));
      expect(saved.route[0].presents).toBe(42);
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});
