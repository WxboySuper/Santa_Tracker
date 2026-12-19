import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  PRESENTS_TOTAL,
  deriveJourneyState,
  findSegment,
  haversineKm,
} from "@santa-tracker/route-engine";
import { localWindowDeadline, localWindowStatus } from "../../../../../packages/route-engine/src/generate/sweep";
import { loadRouteNodesRaw, type RouteNode } from "../locations";
import { routeNodesToContractRoute } from "../route-bridge";
import { computeSantaPosition, type SantaPosition } from "../tracker-position";
import { presentsCount } from "../tracker-presents";

const publishedRoutePath = path.resolve(__dirname, "../../../data/santa_route.json");
const TAKEOFF_ISO = "2026-12-24T10:00:00.000Z";
const HARD_SPEED_CAP_KMH = 25_000;
const MINUTE_MS = 60_000;
const LEG_DEVIATION_TOLERANCE_KM = 0.05;
const STOP_POSITION_TOLERANCE_KM = 0.01;
const PREFERRED_WINDOW_START_MIN = 23 * 60;
const PREFERRED_WINDOW_END_MIN = 5 * 60;
const HARD_WINDOW_START_MIN = 22 * 60 + 30;
const BOUNDARY_OFFSETS_MS = [-1000, -1, 0, 1, 1000] as const;
const TRANSIT_NUMERIC_FIELDS = ["duration_seconds", "distance_km", "speed_kmh"] as const;

type ContractRoute = ReturnType<typeof routeNodesToContractRoute>["route"];
type SegmentMatch = NonNullable<ReturnType<typeof findSegment>>;

interface TickFailure {
  check: string;
  timeIso: string;
  nodeId: string;
  nodeName: string;
  detail: string;
}

interface WindowEntry {
  nodeId: string;
  name: string;
  arrivalUtc: string;
  localTime: string;
  offsetHours: number;
  status: "GREEN" | "YELLOW" | "RED";
  hardSlackSeconds: number;
  preferredSlackSeconds: number;
}

interface SimState {
  prevNextIndex: number | null;
  prevProgress: number;
  prevPresents: number;
  prevPos: { lat: number; lng: number } | null;
  prevTickMs: number | null;
  maxObservedSpeedKmh: number;
  maxSpeedInfo: string;
}

interface TickContext {
  nodes: RouteNode[];
  timedNodes: RouteNode[];
  route: ContractRoute;
  endNode: RouteNode;
  takeoffMs: number;
  endDepartureMs: number;
  failures: TickFailure[];
  state: SimState;
}

interface NodeRef {
  id: string;
  name: string;
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isInRange(value: number, min: number, max: number): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

function isValidLatLng(lat: number, lng: number): boolean {
  return isInRange(lat, -90, 90) && isInRange(lng, -180, 180);
}

function addBoundaryTicks(ticks: Set<number>, timestampMs: number, startMs: number, endMs: number): void {
  for (const offset of BOUNDARY_OFFSETS_MS) {
    const candidate = timestampMs + offset;
    if (candidate >= startMs && candidate <= endMs) ticks.add(candidate);
  }
}

function nodeScheduleTimestamps(node: RouteNode): number[] {
  const candidates = [node.schedule?.arrival_utc, node.schedule?.departure_utc];
  return candidates.filter((iso): iso is string => typeof iso === "string").map((iso) => Date.parse(iso));
}

function buildTicks(timedNodes: RouteNode[], startMs: number, endMs: number): number[] {
  const ticks = new Set<number>([startMs, endMs]);
  for (let t = startMs; t <= endMs; t += MINUTE_MS) ticks.add(t);
  for (const node of timedNodes) {
    for (const ts of nodeScheduleTimestamps(node)) addBoundaryTicks(ticks, ts, startMs, endMs);
  }
  return [...ticks].sort((a, b) => a - b);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatOffset(offsetHours: number): string {
  return `UTC${offsetHours >= 0 ? "+" : ""}${offsetHours}`;
}

function localMinuteOfDay(instantMs: number, offsetMinutes: number): number {
  const local = new Date(instantMs + offsetMinutes * MINUTE_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes() + local.getUTCSeconds() / 60 + local.getUTCMilliseconds() / 60_000;
}

function formatLocalHhMmSs(instantMs: number, offsetMinutes: number): string {
  const local = new Date(instantMs + offsetMinutes * MINUTE_MS);
  return `${pad2(local.getUTCHours())}:${pad2(local.getUTCMinutes())}:${pad2(local.getUTCSeconds())}`;
}

function startBoundarySlack(minuteOfDay: number, startMin: number): number {
  const delta = minuteOfDay >= startMin ? minuteOfDay - startMin : minuteOfDay + 1440 - startMin;
  return delta * 60;
}

function endBoundarySlack(minuteOfDay: number, endMin: number): number {
  const delta = minuteOfDay <= endMin ? endMin - minuteOfDay : endMin + 1440 - minuteOfDay;
  return delta * 60;
}

function slackSeconds(instantMs: number, offsetMinutes: number, startMin: number, endMin: number): number {
  const minute = localMinuteOfDay(instantMs, offsetMinutes);
  return Math.round(Math.min(startBoundarySlack(minute, startMin), endBoundarySlack(minute, endMin)));
}

function computeHardWindowSlack(instantMs: number, offsetMinutes: number): number {
  if (localWindowStatus({ instant: instantMs, offsetMinutes }) === "RED") {
    return -slackSeconds(instantMs, offsetMinutes, HARD_WINDOW_START_MIN, 5 * 60 + 30);
  }
  const deadline = localWindowDeadline({ instant: instantMs, offsetMinutes });
  const endSlack = deadline !== undefined ? Math.round((deadline - instantMs) / 1000) : Infinity;
  const startSlack = Math.round(startBoundarySlack(localMinuteOfDay(instantMs, offsetMinutes), HARD_WINDOW_START_MIN));
  return Math.min(startSlack, endSlack);
}

function recordFailure(failures: TickFailure[], check: string, timeIso: string, ref: NodeRef, detail: string): void {
  failures.push({ check, timeIso, nodeId: ref.id, nodeName: ref.name, detail });
}

function checkNodeTimestamps(node: RouteNode, stop: ContractRoute["stops"][number], failures: TickFailure[]): void {
  const arrMs = Date.parse(stop.arrivalIso);
  const depMs = Date.parse(stop.departureIso);
  const valid = Number.isFinite(arrMs) && Number.isFinite(depMs) && depMs >= arrMs;
  if (!valid) {
    recordFailure(failures, "node-timestamps", stop.arrivalIso, { id: node.id, name: node.location.name },
      `Invalid arrival/departure: ${stop.arrivalIso} -> ${stop.departureIso}`);
  }
}

function checkNodeDwell(node: RouteNode, arrivalIso: string, failures: TickFailure[]): void {
  const dwell = node.stop_experience?.duration_seconds;
  if (!isFiniteNonNegative(dwell)) {
    recordFailure(failures, "node-dwell", arrivalIso, { id: node.id, name: node.location.name },
      `Invalid duration_seconds: ${String(dwell)}`);
  }
}

function checkLegGap(prevStop: ContractRoute["stops"][number], prevName: string, node: RouteNode, stop: ContractRoute["stops"][number], failures: TickFailure[]): void {
  const legGapSec = (Date.parse(stop.arrivalIso) - Date.parse(prevStop.departureIso)) / 1000;
  if (!isFiniteNonNegative(legGapSec)) {
    recordFailure(failures, "leg-duration", stop.arrivalIso, { id: node.id, name: node.location.name },
      `Negative or NaN leg duration (${legGapSec}s) from ${prevName}`);
  }
}

function checkTransitFields(node: RouteNode, arrivalIso: string, failures: TickFailure[]): void {
  const transit = node.transit_to_here;
  if (!transit) return;
  for (const field of TRANSIT_NUMERIC_FIELDS) {
    const value = transit[field];
    if (!isFiniteNonNegative(value)) {
      recordFailure(failures, "transit-field", arrivalIso, { id: node.id, name: node.location.name },
        `Invalid transit_to_here.${field}: ${String(value)}`);
    }
  }
}

function validateNodesAndLegs(timedNodes: RouteNode[], route: ContractRoute, failures: TickFailure[]): void {
  for (let i = 0; i < timedNodes.length; i++) {
    const node = timedNodes[i]!;
    const stop = route.stops[i]!;
    checkNodeTimestamps(node, stop, failures);
    checkNodeDwell(node, stop.arrivalIso, failures);
    if (i === 0) continue;
    checkLegGap(route.stops[i - 1]!, timedNodes[i - 1]!.location.name, node, stop, failures);
    checkTransitFields(node, stop.arrivalIso, failures);
  }
}

function evaluateDeliveryWindow(node: RouteNode, failures: TickFailure[]): WindowEntry {
  const arrIso = node.schedule!.arrival_utc!;
  const arrMs = Date.parse(arrIso);
  const offsetHours = node.location.timezone_offset ?? 0;
  const offsetMinutes = Math.round(offsetHours * 60);
  const status = localWindowStatus({ instant: arrMs, offsetMinutes });
  const hardSlackSeconds = computeHardWindowSlack(arrMs, offsetMinutes);
  const rawPreferred = slackSeconds(arrMs, offsetMinutes, PREFERRED_WINDOW_START_MIN, PREFERRED_WINDOW_END_MIN);
  const entry: WindowEntry = {
    nodeId: node.id,
    name: node.location.name,
    arrivalUtc: arrIso,
    localTime: formatLocalHhMmSs(arrMs, offsetMinutes),
    offsetHours,
    status,
    hardSlackSeconds,
    preferredSlackSeconds: status === "GREEN" ? rawPreferred : -rawPreferred,
  };
  if (status === "RED") {
    recordFailure(failures, "local-window-hard", arrIso, { id: node.id, name: node.location.name },
      `Arrives at ${entry.localTime} local (${formatOffset(offsetHours)}), outside 22:30-05:30 hard window`);
  }
  return entry;
}

function validateDeliveryWindows(timedNodes: RouteNode[], failures: TickFailure[]): WindowEntry[] {
  return timedNodes
    .filter((node) => node.type === "DELIVERY")
    .map((node) => evaluateDeliveryWindow(node, failures));
}

function resolveRef(pos: SantaPosition, timedNodes: RouteNode[]): NodeRef {
  const current = pos.journey.currentIndex !== null ? timedNodes[pos.journey.currentIndex] : undefined;
  const next = pos.journey.nextIndex !== null ? timedNodes[pos.journey.nextIndex] : undefined;
  const node = current ?? next;
  return { id: node?.id ?? "unknown", name: node?.location.name ?? "unknown" };
}

function checkPositionAndProgress(pos: SantaPosition, rawJourney: ReturnType<typeof deriveJourneyState>, timeIso: string, ref: NodeRef, ctx: TickContext): void {
  if (!isValidLatLng(pos.lat, pos.lng)) {
    recordFailure(ctx.failures, "position-bounds", timeIso, ref, `Invalid coordinates (${pos.lat}, ${pos.lng})`);
  }
  const progress = pos.journey.progress;
  if (!isInRange(progress, 0, 1) || progress < ctx.state.prevProgress) {
    recordFailure(ctx.failures, "journey-progress", timeIso, ref, `Progress ${progress} invalid or decreased from ${ctx.state.prevProgress}`);
  }
  ctx.state.prevProgress = progress;

  const sameJourney =
    pos.journey.currentIndex === rawJourney.currentIndex &&
    pos.journey.isComplete === rawJourney.isComplete &&
    pos.journey.progress === rawJourney.progress;
  if (!sameJourney) {
    recordFailure(ctx.failures, "journey-mismatch", timeIso, ref, "computeSantaPosition journey differs from deriveJourneyState");
  }
}

function checkDwellPosition(pos: SantaPosition, fromNode: RouteNode, timeIso: string, failures: TickFailure[]): void {
  const distKm = haversineKm(pos, fromNode.location);
  if (distKm > STOP_POSITION_TOLERANCE_KM) {
    recordFailure(failures, "position-dwell", timeIso, { id: fromNode.id, name: fromNode.location.name },
      `Dwelling position ${distKm.toFixed(3)} km from stop`);
  }
}

function checkTransitLegPosition(pos: SantaPosition, fromNode: RouteNode, toNode: RouteNode, timeIso: string, failures: TickFailure[]): void {
  const direct = haversineKm(fromNode.location, toNode.location);
  const via = haversineKm(fromNode.location, pos) + haversineKm(pos, toNode.location);
  const deviation = via - direct;
  if (deviation > LEG_DEVIATION_TOLERANCE_KM) {
    recordFailure(failures, "position-off-leg", timeIso, { id: toNode.id, name: `${fromNode.location.name} -> ${toNode.location.name}` },
      `Great-circle deviation ${deviation.toFixed(3)} km`);
  }
}

function checkSegmentAlignment(segment: SegmentMatch | null, pos: SantaPosition, tickMs: number, timeIso: string, ref: NodeRef, ctx: TickContext): void {
  if (!segment) {
    if (tickMs < ctx.endDepartureMs) {
      recordFailure(ctx.failures, "segment-missing", timeIso, ref, "findSegment returned null before END departure");
    }
    return;
  }
  const fromNode = ctx.timedNodes[segment.currentIndex]!;
  const toNode = segment.nextIndex !== null ? ctx.timedNodes[segment.nextIndex]! : fromNode;
  const fromStop = ctx.route.stops[segment.currentIndex]!;
  const isDwelling = tickMs >= Date.parse(fromStop.arrivalIso) && tickMs < Date.parse(fromStop.departureIso);
  if (isDwelling) checkDwellPosition(pos, fromNode, timeIso, ctx.failures);
  else checkTransitLegPosition(pos, fromNode, toNode, timeIso, ctx.failures);
}

function checkCompletedState(pos: SantaPosition, timeIso: string, ctx: TickContext): void {
  const endRef = { id: ctx.endNode.id, name: ctx.endNode.location.name };
  if (!pos.journey.isComplete || pos.journey.nextIndex !== null) {
    recordFailure(ctx.failures, "return-complete", timeIso, endRef,
      `At/after END departure expected isComplete=true nextIndex=null, got isComplete=${pos.journey.isComplete} nextIndex=${pos.journey.nextIndex}`);
  }
  const distKm = haversineKm(pos, ctx.endNode.location);
  if (distKm > STOP_POSITION_TOLERANCE_KM) {
    recordFailure(ctx.failures, "return-position", timeIso, endRef, `Completed position is ${distKm.toFixed(3)} km from North Pole`);
  }
}

function checkNextStopAndEta(pos: SantaPosition, tickMs: number, timeIso: string, ref: NodeRef, ctx: TickContext): void {
  if (tickMs >= ctx.endDepartureMs) {
    checkCompletedState(pos, timeIso, ctx);
    return;
  }
  const nextIndex = pos.journey.nextIndex;
  if (nextIndex === null) {
    if (pos.journey.currentIndex !== ctx.timedNodes.length - 1) {
      recordFailure(ctx.failures, "next-stop-missing", timeIso, ref, `nextIndex is null before END node (currentIndex=${pos.journey.currentIndex})`);
    }
    return;
  }
  if (ctx.state.prevNextIndex !== null && nextIndex < ctx.state.prevNextIndex) {
    recordFailure(ctx.failures, "next-stop-order", timeIso, ref, `nextIndex moved backwards from ${ctx.state.prevNextIndex} to ${nextIndex}`);
  }
  const target = ctx.timedNodes[nextIndex]!;
  const etaMs = Date.parse(target.schedule!.arrival_utc!) - tickMs;
  if (!isFiniteNonNegative(etaMs)) {
    recordFailure(ctx.failures, "eta-past", timeIso, { id: target.id, name: target.location.name }, `ETA is in the past: ${etaMs} ms`);
  }
  ctx.state.prevNextIndex = nextIndex;
}

function checkLaunchState(pos: SantaPosition, tickMs: number, timeIso: string, ctx: TickContext): void {
  if (tickMs !== ctx.takeoffMs) return;
  if (pos.journey.currentIndex === 0 && pos.journey.nextIndex === 1) return;
  const start = ctx.timedNodes[0]!;
  recordFailure(ctx.failures, "launch-state", timeIso, { id: start.id, name: start.location.name },
    `Expected currentIndex=0 nextIndex=1 at takeoff, got ${pos.journey.currentIndex}/${pos.journey.nextIndex}`);
}

function checkTickSpeed(pos: SantaPosition, tickMs: number, timeIso: string, ref: NodeRef, ctx: TickContext): void {
  const { prevPos, prevTickMs } = ctx.state;
  ctx.state.prevPos = { lat: pos.lat, lng: pos.lng };
  ctx.state.prevTickMs = tickMs;
  if (!prevPos || prevTickMs === null || tickMs <= prevTickMs) return;

  const dtSeconds = (tickMs - prevTickMs) / 1000;
  const distKm = haversineKm(prevPos, pos);
  const speedKmh = distKm / (dtSeconds / 3600);
  if (Number.isFinite(speedKmh) && speedKmh > ctx.state.maxObservedSpeedKmh) {
    ctx.state.maxObservedSpeedKmh = speedKmh;
    ctx.state.maxSpeedInfo = `${timeIso} near ${ref.name} (${distKm.toFixed(3)} km in ${dtSeconds}s)`;
  }
  if (speedKmh > HARD_SPEED_CAP_KMH + 1) {
    recordFailure(ctx.failures, "speed-cap", timeIso, ref,
      `Implied speed ${Math.round(speedKmh)} km/h exceeds ${HARD_SPEED_CAP_KMH} km/h cap (${distKm.toFixed(3)} km in ${dtSeconds}s)`);
  }
}

function checkPresentsAtTick(tickMs: number, timeIso: string, ref: NodeRef, ctx: TickContext): void {
  const presents = presentsCount(ctx.nodes, tickMs);
  const presentsFromTimed = presentsCount(ctx.timedNodes, tickMs);
  if (!presents || !presentsFromTimed) {
    recordFailure(ctx.failures, "presents-null", timeIso, ref, "presentsCount returned null during flight");
    return;
  }
  if (presents.delivered !== presentsFromTimed.delivered) {
    recordFailure(ctx.failures, "presents-mismatch", timeIso, ref, `nodes (${presents.delivered}) != timedNodes (${presentsFromTimed.delivered})`);
  }
  const inBounds = isInRange(presents.delivered, 0, PRESENTS_TOTAL) && isInRange(presents.fraction, 0, 1);
  if (!inBounds) {
    recordFailure(ctx.failures, "presents-bounds", timeIso, ref, `Invalid presents value: ${presents.delivered} (fraction ${presents.fraction})`);
  }
  if (presents.delivered < ctx.state.prevPresents) {
    recordFailure(ctx.failures, "presents-monotonic", timeIso, ref, `Presents decreased from ${ctx.state.prevPresents} to ${presents.delivered}`);
  }
  ctx.state.prevPresents = presents.delivered;
}

function simulateTick(tickMs: number, ctx: TickContext): void {
  const timeIso = new Date(tickMs).toISOString();
  const pos = computeSantaPosition(ctx.nodes, new Date(tickMs));
  if (!pos) {
    recordFailure(ctx.failures, "position-null", timeIso, { id: "route", name: "route" }, "computeSantaPosition returned null");
    return;
  }
  const ref = resolveRef(pos, ctx.timedNodes);
  checkPositionAndProgress(pos, deriveJourneyState(ctx.route, new Date(tickMs)), timeIso, ref, ctx);
  checkSegmentAlignment(findSegment(ctx.route, tickMs), pos, tickMs, timeIso, ref, ctx);
  checkNextStopAndEta(pos, tickMs, timeIso, ref, ctx);
  checkLaunchState(pos, tickMs, timeIso, ctx);
  checkTickSpeed(pos, tickMs, timeIso, ref, ctx);
  checkPresentsAtTick(tickMs, timeIso, ref, ctx);
}

function assertEndpoints(ctx: TickContext, endArrivalMs: number): number {
  const beforeTakeoff = computeSantaPosition(ctx.nodes, new Date(ctx.takeoffMs - 1));
  expect(beforeTakeoff?.journey.currentIndex).toBeNull();
  expect(beforeTakeoff?.journey.nextIndex).toBe(1);
  expect(haversineKm(beforeTakeoff!, ctx.timedNodes[0]!.location)).toBeLessThan(STOP_POSITION_TOLERANCE_KM);
  expect(presentsCount(ctx.nodes, ctx.takeoffMs - 1)?.delivered).toBe(0);

  const atEndArrival = computeSantaPosition(ctx.nodes, new Date(endArrivalMs));
  expect(atEndArrival?.journey.currentIndex).toBe(ctx.timedNodes.length - 1);
  expect(atEndArrival?.journey.nextIndex).toBeNull();
  expect(haversineKm(atEndArrival!, ctx.endNode.location)).toBeLessThan(STOP_POSITION_TOLERANCE_KM);

  const finalPresents = presentsCount(ctx.nodes, ctx.endDepartureMs);
  expect(finalPresents?.delivered).toBe(PRESENTS_TOTAL);
  expect(finalPresents?.phase).toBe("done");
  return finalPresents!.delivered;
}

function formatSlack(seconds: number): string {
  const sign = seconds < 0 ? "-" : "";
  const abs = Math.abs(seconds);
  return `${sign}${Math.floor(abs / 60)}m${pad2(abs % 60)}s`;
}

function logSummary(ticksCount: number, windowEntries: WindowEntry[], finalPresents: number, ctx: TickContext): void {
  const yellowStops = windowEntries.filter((entry) => entry.status === "YELLOW");
  const redCount = windowEntries.filter((entry) => entry.status === "RED").length;
  const greenCount = windowEntries.length - yellowStops.length - redCount;
  const tightestFive = [...windowEntries].sort((a, b) => a.hardSlackSeconds - b.hardSlackSeconds).slice(0, 5);

  console.log(`\nFlight simulation summary`);
  console.log(`- Ticks checked: ${ticksCount}`);
  console.log(`- Takeoff: ${TAKEOFF_ISO}`);
  console.log(`- Return arrival: ${ctx.endNode.schedule!.arrival_utc} (departure: ${ctx.endNode.schedule!.departure_utc})`);
  console.log(`- Max observed tick-to-tick speed: ${ctx.state.maxObservedSpeedKmh.toFixed(1)} km/h at ${ctx.state.maxSpeedInfo}`);
  console.log(`- Final presents: ${finalPresents} / ${PRESENTS_TOTAL}`);
  console.log(`- Preferred window (23:00-05:00): ${greenCount}/${windowEntries.length} GREEN, ${yellowStops.length} YELLOW (22:30-23:00 or 05:00-05:30), ${redCount} RED`);
  console.log(`- Tightest 5 stops (hard 22:30-05:30 window slack):`);
  for (const s of tightestFive) {
    console.log(`  * ${s.name} (${s.nodeId}): ${s.arrivalUtc} / ${s.localTime} local (${formatOffset(s.offsetHours)}) [${s.status}] slack ${formatSlack(s.hardSlackSeconds)}`);
  }
  logYellowStops(yellowStops);
  logFailures(ctx.failures);
}

function logYellowStops(yellowStops: WindowEntry[]): void {
  if (yellowStops.length === 0) return;
  console.log(`- YELLOW shoulder stops (outside 23:00-05:00, inside 22:30-05:30):`);
  for (const s of yellowStops) console.log(`  * ${s.name} (${s.nodeId}): ${s.localTime} local (${formatOffset(s.offsetHours)})`);
}

function logFailures(failures: TickFailure[]): void {
  if (failures.length === 0) return;
  console.log(`- FAILURES (${failures.length}):`);
  for (const f of failures.slice(0, 50)) console.log(`  * [${f.check}] ${f.timeIso} ${f.nodeName} (${f.nodeId}): ${f.detail}`);
}

describe("2026 published route full flight simulation", () => {
  it(
    "flies all 654 deliveries from takeoff to return with no tracker, timing, speed, or presents failures",
    async () => {
      const nodes = await loadRouteNodesRaw(await readFile(publishedRoutePath, "utf8"));
      const { route, timedNodes } = routeNodesToContractRoute(nodes);
      const takeoffMs = Date.parse(TAKEOFF_ISO);
      const endNode = timedNodes[timedNodes.length - 1]!;
      const endArrivalMs = Date.parse(endNode.schedule!.arrival_utc!);
      const endDepartureMs = Date.parse(endNode.schedule!.departure_utc!);

      expect(nodes).toHaveLength(656);
      expect(timedNodes).toHaveLength(656);
      expect(timedNodes[0]?.type).toBe("START");
      expect(endNode.type).toBe("END");
      expect(Date.parse(timedNodes[0]!.schedule!.departure_utc!)).toBe(takeoffMs);
      expect(Number.isFinite(endArrivalMs)).toBe(true);
      expect(Number.isFinite(endDepartureMs)).toBe(true);

      const ctx: TickContext = {
        nodes,
        timedNodes,
        route,
        endNode,
        takeoffMs,
        endDepartureMs,
        failures: [],
        state: {
          prevNextIndex: 1,
          prevProgress: -1,
          prevPresents: 0,
          prevPos: null,
          prevTickMs: null,
          maxObservedSpeedKmh: 0,
          maxSpeedInfo: "",
        },
      };

      validateNodesAndLegs(timedNodes, route, ctx.failures);
      const windowEntries = validateDeliveryWindows(timedNodes, ctx.failures);
      const ticks = buildTicks(timedNodes, takeoffMs, endDepartureMs);
      for (const tickMs of ticks) simulateTick(tickMs, ctx);

      const finalPresents = assertEndpoints(ctx, endArrivalMs);
      logSummary(ticks.length, windowEntries, finalPresents, ctx);
      expect(ctx.failures).toEqual([]);
    },
    120_000,
  );
});
