import type { RouteNode } from "./locations";

/** A stop counts as reached slightly early, to absorb visitor clock drift and the short edge cache. */
const REVEAL_LEAD_MS = 15_000;

/**
 * The route as the public feed may send it: the North Pole, every stop Santa has reached, and the next one.
 * Later stops keep only their timing and presents (journey progress and the counter need them). Their position
 * repeats the last one sent, so a page that cannot refresh waits there instead of flying somewhere invented.
 */
export function publicRoute(nodes: RouteNode[], nowMs: number): RouteNode[] {
  const cutoff = nowMs + REVEAL_LEAD_MS;
  const next = nodes.find(node => isDelivery(node) && !isReached(node, cutoff));
  let last = { lat: 90, lng: 0 };
  return nodes.map(node => {
    if (node !== next && isAhead(node, cutoff)) return withheld(node, last);
    if (node.type !== "END") last = { lat: node.location.lat, lng: node.location.lng };
    return node;
  });
}

function isDelivery(node: RouteNode): boolean {
  return node.type !== "START" && node.type !== "END";
}

function isReached(node: RouteNode, cutoff: number): boolean {
  return Date.parse(node.schedule?.arrival_utc ?? node.schedule?.departure_utc ?? "") <= cutoff;
}

function isAhead(node: RouteNode, cutoff: number): boolean {
  return isDelivery(node) && !isReached(node, cutoff);
}

function withheld(node: RouteNode, at: { lat: number; lng: number }): RouteNode {
  return {
    id: node.id,
    type: node.type,
    withheld: true,
    // The time-zone offset follows from the arrival time (Santa visits around midnight), so it gives nothing away.
    location: { name: "", lat: at.lat, lng: at.lng, timezone_offset: node.location.timezone_offset },
    // Only what the presents counter and the timing need; weather and size would hint at the place.
    stop_experience: {
      duration_seconds: node.stop_experience?.duration_seconds ?? 0,
      presents: node.stop_experience?.presents,
      presents_delivered_at_stop: node.stop_experience?.presents_delivered_at_stop,
    },
    schedule: node.schedule,
  };
}

/** True once the loaded feed has fallen behind: the stop after the last reached one has not been sent yet. */
export function routeNeedsRefresh(nodes: RouteNode[], nowMs: number): boolean {
  const ahead = nodes.find(node => node.type === "DELIVERY" && Date.parse(node.schedule?.arrival_utc ?? "") > nowMs);
  return ahead?.withheld === true;
}
