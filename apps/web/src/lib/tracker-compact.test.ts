import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { bottomInsetFor, COMPACT_TRACKER_CSS_QUERY, COMPACT_TRACKER_QUERY } from "./tracker-compact";

const festive = readFileSync(path.join(__dirname, "../app/festive.css"), "utf8");

describe("bottomInsetFor", () => {
  it("is the height from the element's top edge to the bottom of the screen", () => {
    expect(bottomInsetFor(844, 772)).toBe(72);
    expect(bottomInsetFor(740, 282.875)).toBe(457);
    expect(bottomInsetFor(400, -50)).toBe(400);
  });

  it("is zero when the element is below the screen or the measurements are unusable", () => {
    expect(bottomInsetFor(844, 900)).toBe(0);
    expect(bottomInsetFor(Number.NaN, 100)).toBe(0);
    expect(bottomInsetFor(800, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe("compact tracker query", () => {
  it("covers narrow screens and short touch screens, not short desktop windows", () => {
    expect(COMPACT_TRACKER_QUERY).toContain("(max-width: 760px)");
    expect(COMPACT_TRACKER_QUERY).toContain("(max-height: 500px) and (pointer: coarse)");
  });

  it("is the condition the stylesheet uses for the phone rules", () => {
    expect(festive).toContain(`@media ${COMPACT_TRACKER_CSS_QUERY}`);
  });
});
