import { describe, expect, it } from "vitest";
import { clampInset, stepInset, viewOffsetFor } from "./globe-inset";

describe("clampInset", () => {
  it("keeps an inset between zero and most of the canvas", () => {
    expect(clampInset(120, 844)).toBe(120);
    expect(clampInset(-5, 844)).toBe(0);
    expect(clampInset(900, 500)).toBe(400);
  });

  it("ignores unusable input", () => {
    expect(clampInset(Number.NaN, 844)).toBe(0);
    expect(clampInset(100, 0)).toBe(0);
  });
});

describe("stepInset", () => {
  it("moves a fifth of the way toward the target and lands on it", () => {
    expect(stepInset(0, 100, false)).toBe(20);
    expect(stepInset(99.8, 100, false)).toBe(100);
  });

  it("jumps straight to the target with reduced motion", () => {
    expect(stepInset(0, 360, true)).toBe(360);
  });
});

describe("viewOffsetFor", () => {
  it("does nothing with nothing covering the globe", () => {
    expect(viewOffsetFor(0, 844, 560)).toBe(0);
  });

  it("moves the centre up by half the inset when Santa is not followed", () => {
    expect(viewOffsetFor(200, 800, null)).toBe(100);
  });

  it("puts a followed Santa in the middle of the free area", () => {
    // Canvas 800 high, 300 covered: the free area is 500 high, so Santa belongs at y = 250.
    // He sits at 560 with no offset; the offset moves him up by 310.
    const offset = viewOffsetFor(300, 800, 560);
    expect(560 - offset).toBe(250);
  });

  it("eases the steering in for small insets so the view does not jump", () => {
    const small = viewOffsetFor(15, 800, 560);
    expect(small).toBeGreaterThan(7);
    expect(small).toBeLessThan(viewOffsetFor(60, 800, 560));
  });

  it("never pushes the globe out of view when Santa is far off the canvas", () => {
    expect(viewOffsetFor(300, 800, 100_000)).toBe(640);
    expect(viewOffsetFor(300, 800, -100_000)).toBe(-640);
  });

  it("falls back to the plain offset when the projection is not a number", () => {
    expect(viewOffsetFor(300, 800, Number.NaN)).toBe(150);
  });
});
