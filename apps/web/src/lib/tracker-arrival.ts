import type { RouteNode } from "./locations";

/** A visitor's selected location, kept on the device. */
export interface ChosenPlace { name: string; lat?: number; lng?: number; timezone?: string }
/** The closest route stop and its scheduled arrival. */
export interface ArrivalEstimate { stop: RouteNode; at: Date }

/** Finds the closest stop for a coordinate or time-zone choice. A time already past means Santa has been. */
export function estimateArrival(place: ChosenPlace, route: RouteNode[], now: Date): ArrivalEstimate | null {
  const candidates = route.filter(node => isDeliveryStop(node) && node.schedule?.arrival_utc);
  if (!candidates.length) return null;
  const stop = candidates.reduce((best, node) => isCloser(place, node, best, now) ? node : best);
  const arrival = stop.schedule?.arrival_utc;
  return arrival ? { stop, at: new Date(arrival) } : null;
}

/** Nearer wins. Equally close stops (same time zone): one still to come beats one already passed. */
function isCloser(place: ChosenPlace, node: RouteNode, best: RouteNode, now: Date): boolean {
  const difference = distance(place, node) - distance(place, best);
  if (difference !== 0) return difference < 0;
  return hasPassed(best, now) && !hasPassed(node, now);
}

function hasPassed(node: RouteNode, now: Date): boolean {
  return Date.parse(node.schedule?.arrival_utc ?? "") < now.getTime();
}

/** START and END are the North Pole, not somewhere a visitor can be visited. */
function isDeliveryStop(node: RouteNode): boolean {
  return node.type !== "START" && node.type !== "END";
}

/** Measures coordinate distance or time-zone offset when coordinates are absent. */
function distance(place: ChosenPlace, node: RouteNode): number {
  if (place.lat !== undefined && place.lng !== undefined) return greatCircleDistance(place.lat, place.lng, node.location.lat, node.location.lng);
  const arrival = node.schedule?.arrival_utc;
  const offset = place.timezone && arrival ? timezoneOffset(place.timezone, new Date(arrival)) : 0;
  return Math.abs(offset - (node.location.timezone_offset ?? 0));
}

function greatCircleDistance(fromLatitude: number, fromLongitude: number, toLatitude: number, toLongitude: number): number {
  const radians = Math.PI / 180;
  const latitudeDifference = (toLatitude - fromLatitude) * radians;
  const longitudeDifference = ((toLongitude - fromLongitude + 540) % 360 - 180) * radians;
  const fromRadians = fromLatitude * radians;
  const toRadians = toLatitude * radians;
  const haversine = Math.sin(latitudeDifference / 2) ** 2
    + Math.cos(fromRadians) * Math.cos(toRadians) * Math.sin(longitudeDifference / 2) ** 2;
  return 2 * Math.atan2(Math.sqrt(haversine), Math.sqrt(1 - haversine));
}

/** Reads a time zone's UTC offset at the candidate stop's arrival instant. */
function timezoneOffset(timezone: string, instant: Date): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23" }).formatToParts(instant);
    const value = (type: Intl.DateTimeFormatPartTypes) => Number(parts.find(part => part.type === type)?.value);
    const localAsUtc = Date.UTC(value("year"), value("month") - 1, value("day"), value("hour"), value("minute"), value("second"));
    if (!Number.isFinite(localAsUtc)) return 0;
    return (localAsUtc - Math.floor(instant.getTime() / 1000) * 1000) / 3_600_000;
  } catch { return 0; }
}
