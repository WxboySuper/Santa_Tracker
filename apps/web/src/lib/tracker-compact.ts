import { useSyncExternalStore } from "react";

/**
 * Phones in either orientation: a narrow screen, or a short touch screen (landscape). The short-screen rule needs
 * a coarse pointer so a squat desktop window keeps the full desktop layout.
 */
export const COMPACT_TRACKER_QUERY = "(max-width: 760px), (max-height: 500px) and (pointer: coarse)";

/** The same condition in the range syntax the stylesheets use; a unit test keeps the two in step. */
export const COMPACT_TRACKER_CSS_QUERY = "(width <= 760px), (height <= 500px) and (pointer: coarse)";

/** Subscribes to changes of the compact condition. */
function subscribe(notify: () => void): () => void {
  const query = window.matchMedia(COMPACT_TRACKER_QUERY);
  query.addEventListener("change", notify);
  return () => { query.removeEventListener("change", notify); };
}

/** Whether the tracker should use its phone layout. The server and the first render answer false. */
export function useCompactTracker(): boolean {
  return useSyncExternalStore(subscribe, () => window.matchMedia(COMPACT_TRACKER_QUERY).matches, () => false);
}

/** Pixels at the bottom of the screen that something covers, for an element whose top edge is at `elementTop`. */
export function bottomInsetFor(viewportHeight: number, elementTop: number): number {
  if (!Number.isFinite(viewportHeight) || !Number.isFinite(elementTop)) return 0;
  return Math.min(viewportHeight, Math.max(0, Math.round(viewportHeight - elementTop)));
}
