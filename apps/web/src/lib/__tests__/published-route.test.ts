import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { loadRouteNodesRaw, validateLocations } from "../locations";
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

  it("keeps the approved 2026 stop additions, order, and territory tags", async () => {
    const snapshot = JSON.parse(await readFile(published, "utf8")) as {
      route_nodes: { type: string; location: { name: string; country_code?: string } }[];
    };
    const deliveries = snapshot.route_nodes.filter((node) => node.type === "DELIVERY");
    const indexOf = (name: string) => deliveries.findIndex((node) => node.location.name === name);
    expect(snapshot.route_nodes).toHaveLength(656);
    expect(deliveries).toHaveLength(654);
    expect(deliveries.slice(indexOf("Lumbini"), indexOf("Bengaluru") + 1).map((node) => node.location.name))
      .toEqual(["Lumbini", "Delhi", "Jaipur", "Bengaluru"]);
    expect(indexOf("Stephenville")).toBeLessThan(indexOf("Halifax"));
    expect(indexOf("L'Anse aux Meadows")).toBeGreaterThan(indexOf("Halifax"));
    const territories = Object.fromEntries(deliveries
      .filter((node) => ["Dzaoudzi", "St.-Denis", "St.-Benoit", "Fort-de-France", "Basse-Terre", "Pointe-à-Pitre"].includes(node.location.name))
      .map((node) => [node.location.name, node.location.country_code]));
    expect(territories).toEqual({
      Dzaoudzi: "YT", "St.-Denis": "RE", "St.-Benoit": "RE", "Fort-de-France": "MQ",
      "Basse-Terre": "GP", "Pointe-à-Pitre": "GP",
    });
  });

  const pole = (type: string, lat: number | string = 90) => ({ type, name: "North Pole", lat, lng: 0, utc_offset: 0 });
  const delivery = { type: "DELIVERY", name: "Town", lat: 1, lng: 1, utc_offset: 0 };

  it("accepts a return to the start whether coordinates are numbers or strings", () => {
    expect(validateLocations([pole("START"), delivery, pole("END", "90")]).errors).toEqual([]);
  });

  it("only lets the final node repeat the start", () => {
    expect(validateLocations([pole("START"), pole("END"), delivery, pole("END")]).valid).toBe(false);
  });

  it("still rejects a repeated stop name", async () => {
    const stop = (id: string, type: string) => ({ id, type, location: { name: "Same", lat: 1, lng: 1, timezone_offset: 0 } });
    const report = await validateRouteSnapshot(JSON.stringify({ meta: { year: 2026 }, route_nodes: [stop("a", "START"), stop("b", "DELIVERY")] }));
    expect(report.valid).toBe(false);
  });
});
