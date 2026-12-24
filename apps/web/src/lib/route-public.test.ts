import { describe, expect, it } from "vitest";
import type { RouteNode } from "./locations";
import { publicRoute, routeNeedsRefresh } from "./route-public";

const at = (minute: number) => new Date(Date.UTC(2026, 11, 24, 10, minute)).toISOString();
const node = (id: string, minute: number, type = "DELIVERY") => ({
  id, type, candidate_id: `Q-${id}`, comment: id, notes: id,
  location: { name: id, region: "Land", country_code: "LL", timezone: "Etc/UTC", lat: minute, lng: minute, timezone_offset: 1 },
  stop_experience: { presents: 5 },
  schedule: { arrival_utc: type === "START" ? null : at(minute), departure_utc: at(minute) },
}) as unknown as RouteNode;
const nodes = [node("pole", 0, "START"), node("a", 10), node("b", 20), node("c", 30), node("d", 40), node("home", 50, "END")];
const now = (minute: number) => Date.parse(at(minute));

describe("publicRoute", () => {
  it("sends the reached stops and the next one, and nothing that names a later one", () => {
    const sent = publicRoute(nodes, now(15));
    expect(sent.map(item => item.location.name)).toEqual(["pole", "a", "b", "", "", "home"]);
    expect(sent[3]).toEqual({ id: "c", type: "DELIVERY", withheld: true, location: { name: "", lat: 20, lng: 20, timezone_offset: 1 }, stop_experience: { duration_seconds: 0, presents: 5 }, schedule: nodes[3]?.schedule });
    expect(sent[4]?.location).toMatchObject({ lat: 20, lng: 20 });
    expect(JSON.stringify(sent)).not.toMatch(/Q-c|Q-d/);
  });

  it("sends only the first stop before takeoff and everything after landing", () => {
    expect(publicRoute(nodes, now(-60)).map(item => item.location.name)).toEqual(["pole", "a", "", "", "", "home"]);
    expect(publicRoute(nodes, now(60))).toEqual(nodes);
  });

  it("asks for a new copy once the next stop is one it was not sent", () => {
    const sent = publicRoute(nodes, now(15));
    expect(routeNeedsRefresh(sent, now(19))).toBe(false);
    expect(routeNeedsRefresh(sent, now(20))).toBe(true);
    expect(routeNeedsRefresh(publicRoute(nodes, now(20)), now(20))).toBe(false);
  });
});
