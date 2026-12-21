import { afterEach, describe, expect, it, vi } from "vitest";
import { nextSeasonBoundary } from "../season";
import { refreshAtSeasonBoundaries } from "../season-refresh";
import { subscribeTrackerClock } from "../tracker-clock";

const DAY = 24 * 60 * 60 * 1000;
const MINUTE = 60 * 1000;

describe("season refresh on a device with the wrong time", () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("re-arms for the real boundary once the server clock is known", async () => {
    const boundary = nextSeasonBoundary(new Date("2026-12-24T09:30:00.000Z"))!;
    const server = boundary - 5 * MINUTE;
    vi.useFakeTimers();
    vi.setSystemTime(server + DAY);
    // The server clock keeps running, so a later resync measures the same day of error.
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ serverTime: new Date(Date.now() - DAY).toISOString() })));
    const refresh = vi.fn();

    const stop = refreshAtSeasonBoundaries(refresh);
    const unsubscribe = subscribeTrackerClock(vi.fn());
    await vi.advanceTimersByTimeAsync(6 * MINUTE);

    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
    unsubscribe();
  });

  it("refreshes at once when the correction shows the boundary has already passed", async () => {
    const boundary = nextSeasonBoundary(new Date("2026-12-24T09:30:00.000Z"))!;
    vi.useFakeTimers();
    vi.setSystemTime(boundary - MINUTE);
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ serverTime: new Date(Date.now() + 2 * MINUTE).toISOString() })));
    const refresh = vi.fn();

    const stop = refreshAtSeasonBoundaries(refresh);
    await vi.advanceTimersByTimeAsync(0);

    expect(refresh).toHaveBeenCalledTimes(1);
    stop();
  });
});
