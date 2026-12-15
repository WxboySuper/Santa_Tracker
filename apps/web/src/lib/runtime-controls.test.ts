import { describe, expect, it } from "vitest";
import { NORMAL_CONTROLS, parseRuntimeControls, SAFE_CONTROLS } from "./runtime-controls";

describe("parseRuntimeControls", () => {
  it("keeps only the public switches", () => {
    expect(parseRuntimeControls({ ...SAFE_CONTROLS, updatedAt: "" })).toEqual(SAFE_CONTROLS);
    expect(parseRuntimeControls(NORMAL_CONTROLS)).toEqual(NORMAL_CONTROLS);
  });

  it("rejects a body that is missing a switch", () => {
    expect(parseRuntimeControls(null)).toBeNull();
    expect(parseRuntimeControls({ error: "Unauthorized" })).toBeNull();
    expect(parseRuntimeControls({ ...NORMAL_CONTROLS, killedFeatures: { weather: true } })).toBeNull();
    expect(parseRuntimeControls({ ...NORMAL_CONTROLS, noMap: "true" })).toBeNull();
  });
});
