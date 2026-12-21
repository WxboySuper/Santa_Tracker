/**
 * Keeps an estimate of how far the device clock is from the server's, so a visitor whose clock is wrong still
 * sees Santa where he is. If the server cannot be asked, the last estimate (at first: none) stays in place.
 */
import { createClockSync } from "./tracker-clock-sync";

/** How often a tab left open measures the clock again. */
const RESYNC_MS = 5 * 60 * 1000;
/** Changes smaller than this are network jitter; applying them would nudge Santa back and forth. */
const JITTER_MS = 1000;

let offsetMs = 0;

/** Server time minus device time, in milliseconds. */
export function serverClockOffsetMs(): number {
  return offsetMs;
}

async function measureOffset(): Promise<number | null> {
  try {
    const startedAt = Date.now();
    const response = await fetch("/api/time", { cache: "no-store" });
    if (!response.ok) return null;
    const { serverTime } = await response.json() as { serverTime: string };
    return createClockSync(serverTime, startedAt, Date.now()).offsetMs;
  } catch {
    return null;
  }
}

/** Measure now, every few minutes and when the tab comes back. Returns the stop function. */
export function startServerClockSync(onChange: () => void): () => void {
  let stopped = false;
  let latest = 0;
  const sync = async () => {
    const sample = ++latest;
    const measured = await measureOffset();
    // A slow answer to an older question must not undo a newer one.
    if (stopped || sample !== latest) return;
    if (measured === null) return;
    if (Math.abs(measured - offsetMs) < JITTER_MS) return;
    offsetMs = measured;
    onChange();
  };
  const onVisible = () => { if (!document.hidden) void sync(); };
  void sync();
  const timer = setInterval(sync, RESYNC_MS);
  globalThis.document?.addEventListener("visibilitychange", onVisible);
  return () => {
    stopped = true;
    clearInterval(timer);
    globalThis.document?.removeEventListener("visibilitychange", onVisible);
  };
}
