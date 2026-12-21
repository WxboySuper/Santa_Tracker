import { afterEach, describe, expect, it, vi } from "vitest";
import { CONTROLS, saveControl } from "./tracker-controls";

const values = { noMap: false, simplifiedTracker: false, killedFeatures: { weather: false, soundscape: false } };

afterEach(() => vi.unstubAllGlobals());

describe("tracker controls", () => {
  it("saves one flipped switch with the current etag and a reason", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ ...values, noMap: true }, { headers: { etag: '"b"' } }));
    vi.stubGlobal("fetch", fetchMock);
    const saved = await saveControl({ values, etag: '"a"' }, CONTROLS[0]!);
    expect(saved).toMatchObject({ etag: '"b"', values: { noMap: true } });
    const [, init] = fetchMock.mock.calls[0]!;
    expect(init.headers["If-Match"]).toBe('"a"');
    expect(JSON.parse(init.body)).toMatchObject({ ...values, noMap: true, reason: "No map (text view only): switched on from /admin" });
  });

  it("rejects a save the server refused", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(Response.json({ error: "changed" }, { status: 412 })));
    await expect(saveControl({ values, etag: '"a"' }, CONTROLS[3]!)).rejects.toThrow();
  });
});
