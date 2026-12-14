import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadRouteNodesRaw } from "../locations";
import { validateRouteSnapshot } from "../route-snapshot-release";
import { takeoffForYear } from "../countdown";

const published = path.resolve(__dirname, "../../../data/santa_route.json");

describe("published route file", () => {
  it("passes the snapshot validation that admin activation and rollback require", async () => {
    const report = await validateRouteSnapshot(await readFile(published, "utf8"));
    expect(report.issues).toEqual([]);
    expect(report.valid).toBe(true);
  });

  it("takes off when the countdown says it does", async () => {
    const nodes = await loadRouteNodesRaw(await readFile(published, "utf8"));
    expect(Date.parse(nodes[0]?.schedule?.departure_utc ?? "")).toBe(takeoffForYear(2026));
  });

  it("still rejects a repeated stop name", async () => {
    const stop = (id: string, type: string) => ({ id, type, location: { name: "Same", lat: 1, lng: 1, timezone_offset: 0 } });
    const report = await validateRouteSnapshot(JSON.stringify({ meta: { year: 2026 }, route_nodes: [stop("a", "START"), stop("b", "DELIVERY")] }));
    expect(report.valid).toBe(false);
  });
});
