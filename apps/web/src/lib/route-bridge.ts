import type { Route } from "@santa-tracker/contracts";
import { createLocationId, SCHEMA_VERSION } from "@santa-tracker/contracts/ids";
import type { RouteNode } from "./locations";

export function routeNodesToContractRoute(nodes: RouteNode[], season = 2026): { route: Route; timedNodes: RouteNode[] } {
  const timedNodes: RouteNode[] = [];
  const stops = nodes.flatMap((node, index) => {
    const departureIso = node.schedule?.departure_utc;
    // The launch node has no arrival: Santa is at the North Pole until he departs. Without it, and without
    // the END node, the launch and return legs would not be flown.
    const arrivalIso = node.schedule?.arrival_utc ?? (node.type === "START" ? departureIso : null);
    if (!arrivalIso || !departureIso) return [];
    timedNodes.push(node);
    return [{
      // Legacy IDs are not guaranteed to satisfy the public contract's syntax.
      // Journey calculations only need a unique identifier within this route.
      locationId: createLocationId(`stop-${index}`),
      arrivalIso,
      departureIso,
      durationSeconds: node.stop_experience?.duration_seconds ?? 0,
    }];
  });
  return {
    route: {
      schemaVersion: SCHEMA_VERSION,
      season,
      stops,
    },
    timedNodes,
  };
}
