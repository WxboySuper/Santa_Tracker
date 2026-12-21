/**
 * The tracker's notion of "now". Normally the server's clock as estimated from this device; in the route demo a simulated clock that can run at any
 * speed, pause and seek. Components read `trackerNow()` and re-render on `subscribeTrackerClock` changes (seek,
 * pause, speed) as well as on their own interval.
 */
import { serverClockOffsetMs, startServerClockSync } from "./tracker-server-clock";

type Listener = () => void;

interface DemoState {
  /** Simulated epoch milliseconds at `baseWall`. */
  baseSim: number;
  /** `performance.now()` when the state was last set. */
  baseWall: number;
  rate: number;
  paused: boolean;
}

export interface DemoClockSettings {
  atMs: number;
  rate: number;
  paused: boolean;
}

let demo: DemoState | null = null;
const listeners = new Set<Listener>();
let stopSync: (() => void) | null = null;

const notify = () => listeners.forEach(listener => listener());

/** Simulated ms (local helper). */
function simulatedMs(state: DemoState): number {
  return state.paused ? state.baseSim : state.baseSim + (performance.now() - state.baseWall) * state.rate;
}

/** Tracker now (local helper). */
export function trackerNow(): Date {
  return demo ? new Date(simulatedMs(demo)) : new Date(Date.now() + serverClockOffsetMs());
}

/** Whether demo clock. */
export function isDemoClock(): boolean {
  return demo !== null;
}

/** Current demo settings, or null when the tracker is on the wall clock. */
export function demoClockSettings(): DemoClockSettings | null {
  return demo ? { atMs: simulatedMs(demo), rate: demo.rate, paused: demo.paused } : null;
}

/** Switch to a simulated clock (or back to the wall clock with null) and notify subscribers. */
export function setDemoClock(settings: DemoClockSettings | null): void {
  demo = settings ? { baseSim: settings.atMs, baseWall: performance.now(), rate: settings.rate, paused: settings.paused } : null;
  notify();
}

/** Subscribe tracker clock (local helper). */
export function subscribeTrackerClock(listener: Listener): () => void {
  listeners.add(listener);
  // The clock is only measured while something is showing it.
  stopSync ??= startServerClockSync(notify);
  return () => {
    listeners.delete(listener);
    if (listeners.size > 0) return;
    stopSync?.();
    stopSync = null;
  };
}

/** How often clock-driven UI should refresh: once a second live, ten times a second in the demo. */
export function trackerTickMs(): number {
  return demo ? 100 : 1000;
}
