import type { RouteNode } from "./locations";

/**
 * The route as the page may show it: stops beyond the next one keep their timing and position (the sleigh needs
 * them) but lose their name, region and country, so no view can spoil where he is going.
 */
export function concealAhead(nodes: RouteNode[], timedNodes: RouteNode[], reached: number, surprise: string): RouteNode[] {
  const named = new Set(timedNodes.slice(0, reached < 0 ? 0 : reached + 2).map(node => node.id));
  return nodes.map(node => !node.withheld && (named.has(node.id) || node.type !== "DELIVERY")
    ? node
    : { ...node, location: { ...node.location, name: surprise, region: "", country_code: undefined } });
}
