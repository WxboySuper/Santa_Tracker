import type { RouteNode } from "./locations";

/**
 * The route as the page may show it: stops Santa has not reached keep their timing and position (the sleigh needs
 * them) but lose their name, region and country, so no view can spoil where he is going.
 */
export function concealAhead(nodes: RouteNode[], timedNodes: RouteNode[], reached: number, surprise: string): RouteNode[] {
  const visited = new Set(timedNodes.slice(0, reached + 1).map(node => node.id));
  return nodes.map(node => visited.has(node.id) || node.type !== "DELIVERY"
    ? node
    : { ...node, location: { ...node.location, name: surprise, region: "", country_code: undefined } });
}
