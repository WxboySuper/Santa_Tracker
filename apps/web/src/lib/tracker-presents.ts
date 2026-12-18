import { interpolatePresentsDeliveredFromRouteNodes, PRESENTS_TOTAL } from "@santa-tracker/route-engine";
import type { RouteNode } from "./locations";

/** Where the night is: sleigh still loading, presents going out, or every present delivered. */
export type PresentsPhase = "before" | "delivering" | "done";

export interface PresentsCount {
  delivered: number;
  total: number;
  /** 0 to 1, for the ribbon under the number. */
  fraction: number;
  phase: PresentsPhase;
}

/** One billion: the counter announces itself to screen readers at each of these, and at no other time. */
export const PRESENTS_MILESTONE = 1_000_000_000;

/**
 * The presents delivered at `now`, worked out from the route's schedule and each stop's allocation, the same
 * clock and route the rest of the tracker uses. Returns null when the route has no usable allocation (a draft
 * route, an edit that no longer sums to the total): the counter is then left off the screen instead of guessing.
 */
export function presentsCount(nodes: RouteNode[], now: number): PresentsCount | null {
  if (!Number.isFinite(now) || !hasDeliveries(nodes)) return null;
  let delivered: number;
  try {
    delivered = interpolatePresentsDeliveredFromRouteNodes(nodes, now);
  } catch {
    return null;
  }
  if (!isUsableCount(delivered)) return null;
  return { delivered, total: PRESENTS_TOTAL, fraction: delivered / PRESENTS_TOTAL, phase: phaseOf(delivered) };
}

/** A real count between none and all of the presents. */
function isUsableCount(delivered: number): boolean {
  return Number.isFinite(delivered) && delivered >= 0 && delivered <= PRESENTS_TOTAL;
}

/** Local helper `hasDeliveries` for this module: a route still loading has none. */
function hasDeliveries(nodes: RouteNode[]): boolean {
  return nodes.some(node => node.type === "DELIVERY");
}

/** Local helper `phaseOf` for this module. */
function phaseOf(delivered: number): PresentsPhase {
  if (delivered <= 0) return "before";
  return delivered >= PRESENTS_TOTAL ? "done" : "delivering";
}

/** Whole billions delivered so far. */
export function presentsMilestone(delivered: number): number {
  return Math.floor(delivered / PRESENTS_MILESTONE);
}

/**
 * The billion to announce when the count moves from `previous` to `current`, or null for nothing. A first reading
 * (`previous` null) is never announced, so a visitor who opens the page mid-flight hears nothing; neither does
 * a clock that runs backwards, as the route demo's can.
 */
export function milestoneToAnnounce(previous: number | null, current: number): number | null {
  if (previous === null || current <= previous) return null;
  return current;
}

/** The highest billion seen so far, so a clock that runs backwards and forwards again does not repeat one. */
export function highestMilestone(previous: number | null, current: number): number {
  return previous === null ? current : Math.max(previous, current);
}
