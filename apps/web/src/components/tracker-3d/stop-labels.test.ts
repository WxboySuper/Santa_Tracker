import { describe, expect, it } from "vitest";
import { pickLabels } from "./stop-labels";

describe("pickLabels", () => {
  it("keeps the first of two overlapping names and respects the limit", () => {
    const first = { x: 0, y: 0, width: 50 };
    const overlapping = { x: 20, y: 5, width: 50 };
    const below = { x: 0, y: 40, width: 50 };
    expect(pickLabels([first, overlapping, below])).toEqual([first, below]);
    expect(pickLabels([first, below], 1)).toEqual([first]);
  });
});
