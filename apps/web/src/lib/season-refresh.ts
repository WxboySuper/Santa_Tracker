import { nextSeasonBoundary } from "./season";
import { subscribeTrackerClock, trackerNow } from "./tracker-clock";

/** Longest delay a browser timer accepts (about 24.8 days); longer waits are chained. */
const MAX_TIMER_MS = 2_147_483_647;
/** Refresh slightly after a boundary so the server's own clock has certainly crossed it. */
const REFRESH_SLACK_MS = 2_000;

/** Calls `refresh` whenever a feature opens or closes. Returns the stop function. */
export function refreshAtSeasonBoundaries(refresh: () => void): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let pending: number | null = null;
  const passed = () => pending !== null && trackerNow().getTime() >= pending;
  const schedule = () => {
    const now = trackerNow().getTime();
    const boundary = nextSeasonBoundary(new Date(now));
    pending = boundary;
    if (boundary === null) return;
    const delay = Math.min(boundary - now + REFRESH_SLACK_MS, MAX_TIMER_MS);
    timer = setTimeout(() => {
      // A chained (capped) wait fires before the boundary; only refresh once it has passed.
      if (passed()) refresh();
      schedule();
    }, delay);
  };
  schedule();
  // A corrected clock moves the boundary, so the wait is measured again.
  const unsubscribe = subscribeTrackerClock(() => {
    clearTimeout(timer);
    // The correction may show that the awaited boundary is already behind us.
    if (passed()) refresh();
    schedule();
  });
  return () => {
    unsubscribe();
    clearTimeout(timer);
  };
}
