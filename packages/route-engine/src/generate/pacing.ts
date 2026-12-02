import { scheduledTravelMilliseconds, type TimedCandidate } from './order-shared';
import { NORTH_POLE, TAKEOFF_UTC, type GeneratorConfig } from './types';

const HOLD_THRESHOLD_MS = 1_000;

function at(values: readonly number[], index: number): number {
  const value = values[index];
  if (value === undefined) throw new Error(`Timeline index ${index} is out of range`);
  return value;
}

type Timeline = { arrivals: number[]; dwells: number[]; flights: number[] };

function timelineOf(places: TimedCandidate[], config: GeneratorConfig): Timeline {
  return {
    arrivals: places.map((place) => Date.parse(place.plannedArrivalUtc)),
    dwells: places.map((place) => place.plannedStopDurationSeconds * 1000),
    flights: places.map((place, index) => scheduledTravelMilliseconds(places[index - 1] ?? NORTH_POLE, place, config)),
  };
}

function departureBefore(timeline: Timeline, index: number): number {
  if (index === 0) return Date.parse(TAKEOFF_UTC);
  return at(timeline.arrivals, index - 1) + at(timeline.dwells, index - 1);
}

function sum(values: number[], from: number, to: number): number {
  return values.slice(from, to).reduce((total, value) => total + value, 0);
}

/**
 * Spreads one wait over the legs that lead up to it: every leg from the previous waiting stop (or take-off)
 * up to `holdIndex` is slowed by the same factor, so the destination still arrives at its window opening.
 */
function stretchSegment(timeline: Timeline, segmentStart: number, holdIndex: number, segmentDeparture: number): void {
  const total = at(timeline.arrivals, holdIndex) - segmentDeparture;
  const factor = (total - sum(timeline.dwells, segmentStart, holdIndex)) / sum(timeline.flights, segmentStart, holdIndex + 1);
  let departure = segmentDeparture;
  for (let index = segmentStart; index < holdIndex; index++) {
    timeline.arrivals[index] = Math.round((departure + at(timeline.flights, index) * factor) / 1000) * 1000;
    departure = at(timeline.arrivals, index) + at(timeline.dwells, index);
  }
}

/**
 * Removes every schedule hold. A stop that would wait for its local window to open no longer makes Santa
 * sit still: the wait is spread across the legs before it as slower flying, so the tracker never freezes.
 */
export function absorbHolds(places: TimedCandidate[], config: GeneratorConfig): TimedCandidate[] {
  const timeline = timelineOf(places, config);
  let segmentStart = 0;
  let segmentDeparture = Date.parse(TAKEOFF_UTC);
  for (let index = 0; index < places.length; index++) {
    const hold = at(timeline.arrivals, index) - departureBefore(timeline, index) - at(timeline.flights, index);
    if (hold <= HOLD_THRESHOLD_MS) continue;
    stretchSegment(timeline, segmentStart, index, segmentDeparture);
    segmentStart = index + 1;
    segmentDeparture = at(timeline.arrivals, index) + at(timeline.dwells, index);
  }
  return places.map((place, index) => ({ ...place, plannedArrivalUtc: new Date(at(timeline.arrivals, index)).toISOString() }));
}
