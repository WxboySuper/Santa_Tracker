import { describe, expect, it } from "vitest";
import type { RouteNode } from "./locations";
import { concealAhead } from "./tracker-conceal";

const node = (id: string, type = "DELIVERY") => ({ id, type, location: { name: id, region: "Land", lat: 1, lng: 2 } }) as unknown as RouteNode;

describe("concealAhead", () => {
  const nodes = [node("pole", "START"), node("a"), node("b"), node("c")];

  it("names only the stops Santa has reached", () => {
    const shown = concealAhead(nodes, nodes, 1, "A surprise");
    expect(shown.map(item => item.location.name)).toEqual(["pole", "a", "A surprise", "A surprise"]);
    expect(shown[2]?.location).toMatchObject({ region: "", lat: 1, lng: 2 });
  });

  it("hides every delivery before takeoff", () => {
    expect(concealAhead(nodes, nodes, -1, "?").map(item => item.location.name)).toEqual(["pole", "?", "?", "?"]);
  });
});
