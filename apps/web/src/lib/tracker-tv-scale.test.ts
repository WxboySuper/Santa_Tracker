import { describe, expect, it } from "vitest";
import { tvMapScale } from "./tracker-tv-scale";

describe("tvMapScale", () => {
  it("enlarges the map with the height of the screen", () => {
    expect(tvMapScale(1920, 1080)).toBeCloseTo(1.6875);
    expect(tvMapScale(3840, 2160)).toBeCloseTo(3.375);
  });

  it("leaves phones and short windows alone", () => {
    expect(tvMapScale(390, 844)).toBe(1);
    expect(tvMapScale(1280, 600)).toBe(1);
  });
});
