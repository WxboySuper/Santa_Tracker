import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { subscribeTrackerClock, trackerNow } from "../tracker-clock";

const SERVER = Date.parse("2026-12-24T12:00:00.000Z");
const HOUR = 60 * 60 * 1000;

const serverSays = (time: number) => vi.fn(async () => Response.json({ serverTime: new Date(time).toISOString() }));

describe("tracker clock on a device with the wrong time", () => {
  let unsubscribe: () => void = vi.fn();

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(SERVER + HOUR);
  });

  afterEach(() => {
    unsubscribe();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("follows the server clock and tells subscribers", async () => {
    vi.stubGlobal("fetch", serverSays(SERVER));
    const listener = vi.fn();
    unsubscribe = subscribeTrackerClock(listener);
    await vi.advanceTimersByTimeAsync(0);
    expect(trackerNow().getTime()).toBe(SERVER);
    expect(listener).toHaveBeenCalled();
  });
});
