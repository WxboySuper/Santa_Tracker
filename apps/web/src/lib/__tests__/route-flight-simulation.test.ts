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
const PREFERRED_WINDOW = { startMin: 23 * 60, endMin: 5 * 60 };
const HARD_WINDOW = { startMin: 22 * 60 + 30, endMin: 5 * 60 + 30 };
const BOUNDARY_OFFSETS_MS = [-1000, -1, 0, 1, 1000] as const;
const TRANSIT_NUMERIC_FIELDS = ["duration_seconds", "distance_km", "speed_kmh"] as const;

type ContractRoute = ReturnType<typeof routeNodesToContractRoute>["route"];
type ContractStop = ContractRoute["stops"][number];
type JourneyState = ReturnType<typeof deriveJourneyState>;
type SegmentMatch = NonNullable<ReturnType<typeof findSegment>>;

interface TickFailure {
  check: string;
  timeIso: string;
  nodeId: string;
  nodeName: string;
  detail: string;
}

interface FailureCollector {
  items: TickFailure[];
  record(entry: TickFailure): void;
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
  failures: FailureCollector;
  state: SimState;
}

interface NodeRef {
  id: string;
  name: string;
}

interface TickSample {
  tickMs: number;
  timeIso: string;
  pos: SantaPosition;
  rawJourney: JourneyState;
  segment: SegmentMatch | null;
  ref: NodeRef;
}

interface LegPair {
  prevStop: ContractStop;
  prevName: string;
  node: RouteNode;
  stop: ContractStop;
}

interface ActiveLeg {
  sample: TickSample;
  fromNode: RouteNode;
  toNode: RouteNode;
}

interface TickWindow {
  startMs: number;
  endMs: number;
}

interface LocalInstant {
  instantMs: number;
  offsetMinutes: number;
}

interface WindowBounds {
  startMin: number;
  endMin: number;
}

interface NumericRange {
  value: number;
  min: number;
  max: number;
}

interface SummaryData {
  ticksCount: number;
  windowEntries: WindowEntry[];
  finalPresents: number;
}

function createFailureCollector(): FailureCollector {
  const items: TickFailure[] = [];
  return {
    items,
    record(entry: TickFailure): void {
      items.push(entry);
    },
  };
}

function isFiniteNonNegative(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function isInRange({ value, min, max }: NumericRange): boolean {
  return Number.isFinite(value) && value >= min && value <= max;
}

function isValidLatLng(point: { lat: number; lng: number }): boolean {
  const latOk = isInRange({ value: point.lat, min: -90, max: 90 });
  const lngOk = isInRange({ value: point.lng, min: -180, max: 180 });
  return latOk && lngOk;
}

function addBoundaryTicks(ticks: Set<number>, timestampMs: number, window: TickWindow): void {
  for (const offset of BOUNDARY_OFFSETS_MS) {
    const candidate = timestampMs + offset;
    if (candidate >= window.startMs && candidate <= window.endMs) ticks.add(candidate);
  }
}

function nodeScheduleTimestamps(node: RouteNode): number[] {
  const candidates = [node.schedule?.arrival_utc, node.schedule?.departure_utc];
  return candidates.filter((iso): iso is string => typeof iso === "string").map((iso) => Date.parse(iso));
}

function buildTicks(timedNodes: RouteNode[], window: TickWindow): number[] {
  const ticks = new Set<number>([window.startMs, window.endMs]);
  for (let t = window.startMs; t <= window.endMs; t += MINUTE_MS) ticks.add(t);
  for (const node of timedNodes) {
    for (const ts of nodeScheduleTimestamps(node)) addBoundaryTicks(ticks, ts, window);
  }
  return [...ticks].sort((a, b) => a - b);
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function formatOffset(offsetHours: number): string {
  return `UTC${offsetHours >= 0 ? "+" : ""}${offsetHours}`;
}

function localMinuteOfDay(at: LocalInstant): number {
  const local = new Date(at.instantMs + at.offsetMinutes * MINUTE_MS);
  return local.getUTCHours() * 60 + local.getUTCMinutes() + local.getUTCSeconds() / 60 + local.getUTCMilliseconds() / 60_000;
}

function formatLocalHhMmSs(at: LocalInstant): string {
  const local = new Date(at.instantMs + at.offsetMinutes * MINUTE_MS);
  return `${pad2(local.getUTCHours())}:${pad2(local.getUTCMinutes())}:${pad2(local.getUTCSeconds())}`;
}

function startBoundarySlack(minuteOfDay: number, bounds: WindowBounds): number {
  const delta = minuteOfDay >= bounds.startMin ? minuteOfDay - bounds.startMin : minuteOfDay + 1440 - bounds.startMin;
  return delta * 60;
}

function endBoundarySlack(minuteOfDay: number, bounds: WindowBounds): number {
  const delta = minuteOfDay <= bounds.endMin ? bounds.endMin - minuteOfDay : bounds.endMin + 1440 - minuteOfDay;
  return delta * 60;
}

function slackSeconds(at: LocalInstant, bounds: WindowBounds): number {
  const minute = localMinuteOfDay(at);
  return Math.round(Math.min(startBoundarySlack(minute, bounds), endBoundarySlack(minute, bounds)));
}

function computeHardWindowSlack(at: LocalInstant): number {
  const status = localWindowStatus({ instant: at.instantMs, offsetMinutes: at.offsetMinutes });
  if (status === "RED") return -slackSeconds(at, HARD_WINDOW);
  const deadline = localWindowDeadline({ instant: at.instantMs, offsetMinutes: at.offsetMinutes });
  const endSlack = deadline !== undefined ? Math.round((deadline - at.instantMs) / 1000) : Infinity;
  const startSlack = Math.round(startBoundarySlack(localMinuteOfDay(at), HARD_WINDOW));
  return Math.min(startSlack, endSlack);
}

function checkNodeTimestamps(pair: { node: RouteNode; stop: ContractStop }, failures: FailureCollector): void {
  const arrMs = Date.parse(pair.stop.arrivalIso);
  const depMs = Date.parse(pair.stop.departureIso);
  if (!Number.isFinite(arrMs) || !Number.isFinite(depMs)) {
    failures.record({
      check: "node-timestamps",
      timeIso: pair.stop.arrivalIso,
      nodeId: pair.node.id,
      nodeName: pair.node.location.name,
      detail: `Non-finite arrival/departure: ${pair.stop.arrivalIso} -> ${pair.stop.departureIso}`,
    });
    return;
  }
  if (depMs < arrMs) {
    failures.record({
      check: "node-timestamps",
      timeIso: pair.stop.arrivalIso,
      nodeId: pair.node.id,
      nodeName: pair.node.location.name,
      detail: `Departure before arrival: ${pair.stop.arrivalIso} -> ${pair.stop.departureIso}`,
    });
  }
}

function checkNodeDwell(pair: { node: RouteNode; stop: ContractStop }, failures: FailureCollector): void {
  const dwell = pair.node.stop_experience?.duration_seconds;
  if (isFiniteNonNegative(dwell)) return;
  failures.record({
    check: "node-dwell",
    timeIso: pair.stop.arrivalIso,
    nodeId: pair.node.id,
    nodeName: pair.node.location.name,
    detail: `Invalid duration_seconds: ${String(dwell)}`,
  });
}

function checkLegGap(leg: LegPair, failures: FailureCollector): void {
  const legGapSec = (Date.parse(leg.stop.arrivalIso) - Date.parse(leg.prevStop.departureIso)) / 1000;
  if (isFiniteNonNegative(legGapSec)) return;
  failures.record({
    check: "leg-duration",
    timeIso: leg.stop.arrivalIso,
    nodeId: leg.node.id,
    nodeName: leg.node.location.name,
    detail: `Negative or NaN leg duration (${legGapSec}s) from ${leg.prevName}`,
  });
}

function checkTransitFields(pair: { node: RouteNode; stop: ContractStop }, failures: FailureCollector): void {
  const transit = pair.node.transit_to_here;
  if (!transit) return;
  for (const field of TRANSIT_NUMERIC_FIELDS) {
    const value = transit[field];
    if (isFiniteNonNegative(value)) continue;
    failures.record({
      check: "transit-field",
      timeIso: pair.stop.arrivalIso,
      nodeId: pair.node.id,
      nodeName: pair.node.location.name,
      detail: `Invalid transit_to_here.${field}: ${String(value)}`,
    });
  }
}

function validateNodesAndLegs(ctx: TickContext): void {
  for (let i = 0; i < ctx.timedNodes.length; i++) {
    const node = ctx.timedNodes[i]!;
    const stop = ctx.route.stops[i]!;
    checkNodeTimestamps({ node, stop }, ctx.failures);
    checkNodeDwell({ node, stop }, ctx.failures);
    if (i === 0) continue;
    checkLegGap({ prevStop: ctx.route.stops[i - 1]!, prevName: ctx.timedNodes[i - 1]!.location.name, node, stop }, ctx.failures);
    checkTransitFields({ node, stop }, ctx.failures);
  }
}

function evaluateDeliveryWindow(node: RouteNode, failures: FailureCollector): WindowEntry {
  const arrIso = node.schedule!.arrival_utc!;
  const offsetHours = node.location.timezone_offset ?? 0;
  const at: LocalInstant = { instantMs: Date.parse(arrIso), offsetMinutes: Math.round(offsetHours * 60) };
  const status = localWindowStatus({ instant: at.instantMs, offsetMinutes: at.offsetMinutes });
  const rawPreferred = slackSeconds(at, PREFERRED_WINDOW);
  const entry: WindowEntry = {
    nodeId: node.id,
    name: node.location.name,
    arrivalUtc: arrIso,
    localTime: formatLocalHhMmSs(at),
    offsetHours,
    status,
    hardSlackSeconds: computeHardWindowSlack(at),
    preferredSlackSeconds: status === "GREEN" ? rawPreferred : -rawPreferred,
  };
  if (status === "RED") {
    failures.record({
      check: "local-window-hard",
      timeIso: arrIso,
      nodeId: node.id,
      nodeName: node.location.name,
      detail: `Arrives at ${entry.localTime} local (${formatOffset(offsetHours)}), outside 22:30-05:30 hard window`,
    });
  }
  return entry;
}

function validateDeliveryWindows(ctx: TickContext): WindowEntry[] {
  return ctx.timedNodes
    .filter((node) => node.type === "DELIVERY")
    .map((node) => evaluateDeliveryWindow(node, ctx.failures));
}

function resolveRef(pos: SantaPosition, timedNodes: RouteNode[]): NodeRef {
  const current = pos.journey.currentIndex !== null ? timedNodes[pos.journey.currentIndex] : undefined;
  const next = pos.journey.nextIndex !== null ? timedNodes[pos.journey.nextIndex] : undefined;
  const node = current ?? next;
  return { id: node?.id ?? "unknown", name: node?.location.name ?? "unknown" };
}

function isSameJourney(actual: JourneyState, expected: JourneyState): boolean {
  if (actual.currentIndex !== expected.currentIndex) return false;
  if (actual.isComplete !== expected.isComplete) return false;
  return actual.progress === expected.progress;
}

function checkPositionAndProgress(ctx: TickContext, sample: TickSample): void {
  if (!isValidLatLng(sample.pos)) {
    ctx.failures.record({
      check: "position-bounds",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: `Invalid coordinates (${sample.pos.lat}, ${sample.pos.lng})`,
    });
  }
  const progress = sample.pos.journey.progress;
  if (!isInRange({ value: progress, min: 0, max: 1 }) || progress < ctx.state.prevProgress) {
    ctx.failures.record({
      check: "journey-progress",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: `Progress ${progress} invalid or decreased from ${ctx.state.prevProgress}`,
    });
  }
  ctx.state.prevProgress = progress;

  if (!isSameJourney(sample.pos.journey, sample.rawJourney)) {
    ctx.failures.record({
      check: "journey-mismatch",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: "computeSantaPosition journey differs from deriveJourneyState",
    });
  }
}

function checkDwellPosition(ctx: TickContext, leg: ActiveLeg): void {
  const distKm = haversineKm(leg.sample.pos, leg.fromNode.location);
  if (distKm <= STOP_POSITION_TOLERANCE_KM) return;
  ctx.failures.record({
    check: "position-dwell",
    timeIso: leg.sample.timeIso,
    nodeId: leg.fromNode.id,
    nodeName: leg.fromNode.location.name,
    detail: `Dwelling position ${distKm.toFixed(3)} km from stop`,
  });
}

function checkTransitLegPosition(ctx: TickContext, leg: ActiveLeg): void {
  const direct = haversineKm(leg.fromNode.location, leg.toNode.location);
  const via = haversineKm(leg.fromNode.location, leg.sample.pos) + haversineKm(leg.sample.pos, leg.toNode.location);
  const deviation = via - direct;
  if (deviation <= LEG_DEVIATION_TOLERANCE_KM) return;
  ctx.failures.record({
    check: "position-off-leg",
    timeIso: leg.sample.timeIso,
    nodeId: leg.toNode.id,
    nodeName: `${leg.fromNode.location.name} -> ${leg.toNode.location.name}`,
    detail: `Great-circle deviation ${deviation.toFixed(3)} km`,
  });
}

function checkSegmentAlignment(ctx: TickContext, sample: TickSample): void {
  if (!sample.segment) {
    if (sample.tickMs >= ctx.endDepartureMs) return;
    ctx.failures.record({
      check: "segment-missing",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: "findSegment returned null before END departure",
    });
    return;
  }
  const fromNode = ctx.timedNodes[sample.segment.currentIndex]!;
  const toNode = sample.segment.nextIndex !== null ? ctx.timedNodes[sample.segment.nextIndex]! : fromNode;
  const fromStop = ctx.route.stops[sample.segment.currentIndex]!;
  const isDwelling = sample.tickMs >= Date.parse(fromStop.arrivalIso) && sample.tickMs < Date.parse(fromStop.departureIso);
  const leg: ActiveLeg = { sample, fromNode, toNode };
  if (isDwelling) checkDwellPosition(ctx, leg);
  else checkTransitLegPosition(ctx, leg);
}

function checkCompletedState(ctx: TickContext, sample: TickSample): void {
  if (!sample.pos.journey.isComplete || sample.pos.journey.nextIndex !== null) {
    ctx.failures.record({
      check: "return-complete",
      timeIso: sample.timeIso,
      nodeId: ctx.endNode.id,
      nodeName: ctx.endNode.location.name,
      detail: `Expected isComplete=true nextIndex=null, got isComplete=${sample.pos.journey.isComplete} nextIndex=${sample.pos.journey.nextIndex}`,
    });
  }
  const distKm = haversineKm(sample.pos, ctx.endNode.location);
  if (distKm <= STOP_POSITION_TOLERANCE_KM) return;
  ctx.failures.record({
    check: "return-position",
    timeIso: sample.timeIso,
    nodeId: ctx.endNode.id,
    nodeName: ctx.endNode.location.name,
    detail: `Completed position is ${distKm.toFixed(3)} km from North Pole`,
  });
}

function checkNextStopAndEta(ctx: TickContext, sample: TickSample): void {
  if (sample.tickMs >= ctx.endDepartureMs) {
    checkCompletedState(ctx, sample);
    return;
  }
  const nextIndex = sample.pos.journey.nextIndex;
  if (nextIndex === null) {
    if (sample.pos.journey.currentIndex === ctx.timedNodes.length - 1) return;
    ctx.failures.record({
      check: "next-stop-missing",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: `nextIndex is null before END node (currentIndex=${sample.pos.journey.currentIndex})`,
    });
    return;
  }
  if (ctx.state.prevNextIndex !== null && nextIndex < ctx.state.prevNextIndex) {
    ctx.failures.record({
      check: "next-stop-order",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: `nextIndex moved backwards from ${ctx.state.prevNextIndex} to ${nextIndex}`,
    });
  }
  const target = ctx.timedNodes[nextIndex]!;
  const etaMs = Date.parse(target.schedule!.arrival_utc!) - sample.tickMs;
  if (!isFiniteNonNegative(etaMs)) {
    ctx.failures.record({
      check: "eta-past",
      timeIso: sample.timeIso,
      nodeId: target.id,
      nodeName: target.location.name,
      detail: `ETA is in the past: ${etaMs} ms`,
    });
  }
  ctx.state.prevNextIndex = nextIndex;
}

function checkLaunchState(ctx: TickContext, sample: TickSample): void {
  if (sample.tickMs !== ctx.takeoffMs) return;
  if (sample.pos.journey.currentIndex === 0 && sample.pos.journey.nextIndex === 1) return;
  const start = ctx.timedNodes[0]!;
  ctx.failures.record({
    check: "launch-state",
    timeIso: sample.timeIso,
    nodeId: start.id,
    nodeName: start.location.name,
    detail: `Expected currentIndex=0 nextIndex=1 at takeoff, got ${sample.pos.journey.currentIndex}/${sample.pos.journey.nextIndex}`,
  });
}

function checkTickSpeed(ctx: TickContext, sample: TickSample): void {
  const { prevPos, prevTickMs } = ctx.state;
  ctx.state.prevPos = { lat: sample.pos.lat, lng: sample.pos.lng };
  ctx.state.prevTickMs = sample.tickMs;
  if (!prevPos) return;
  if (prevTickMs === null) return;
  if (sample.tickMs <= prevTickMs) return;

  const dtSeconds = (sample.tickMs - prevTickMs) / 1000;
  const distKm = haversineKm(prevPos, sample.pos);
  const speedKmh = distKm / (dtSeconds / 3600);
  if (Number.isFinite(speedKmh) && speedKmh > ctx.state.maxObservedSpeedKmh) {
    ctx.state.maxObservedSpeedKmh = speedKmh;
    ctx.state.maxSpeedInfo = `${sample.timeIso} near ${sample.ref.name} (${distKm.toFixed(3)} km in ${dtSeconds}s)`;
  }
  if (speedKmh <= HARD_SPEED_CAP_KMH + 1) return;
  ctx.failures.record({
    check: "speed-cap",
    timeIso: sample.timeIso,
    nodeId: sample.ref.id,
    nodeName: sample.ref.name,
    detail: `Implied speed ${Math.round(speedKmh)} km/h exceeds ${HARD_SPEED_CAP_KMH} km/h cap (${distKm.toFixed(3)} km in ${dtSeconds}s)`,
  });
}

function checkPresentsAtTick(ctx: TickContext, sample: TickSample): void {
  const presents = presentsCount(ctx.nodes, sample.tickMs);
  const presentsFromTimed = presentsCount(ctx.timedNodes, sample.tickMs);
  if (!presents || !presentsFromTimed) {
    ctx.failures.record({
      check: "presents-null",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: "presentsCount returned null during flight",
    });
    return;
  }
  if (presents.delivered !== presentsFromTimed.delivered) {
    ctx.failures.record({
      check: "presents-mismatch",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: `nodes (${presents.delivered}) != timedNodes (${presentsFromTimed.delivered})`,
    });
  }
  const deliveredOk = isInRange({ value: presents.delivered, min: 0, max: PRESENTS_TOTAL });
  const fractionOk = isInRange({ value: presents.fraction, min: 0, max: 1 });
  if (!deliveredOk || !fractionOk) {
    ctx.failures.record({
      check: "presents-bounds",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: `Invalid presents value: ${presents.delivered} (fraction ${presents.fraction})`,
    });
  }
  if (presents.delivered < ctx.state.prevPresents) {
    ctx.failures.record({
      check: "presents-monotonic",
      timeIso: sample.timeIso,
      nodeId: sample.ref.id,
      nodeName: sample.ref.name,
      detail: `Presents decreased from ${ctx.state.prevPresents} to ${presents.delivered}`,
    });
  }
  ctx.state.prevPresents = presents.delivered;
}

function simulateTick(ctx: TickContext, tickMs: number): void {
  const timeIso = new Date(tickMs).toISOString();
  const pos = computeSantaPosition(ctx.nodes, new Date(tickMs));
  if (!pos) {
    ctx.failures.record({
      check: "position-null",
      timeIso,
      nodeId: "route",
      nodeName: "route",
      detail: "computeSantaPosition returned null",
    });
    return;
  }
  const sample: TickSample = {
    tickMs,
    timeIso,
    pos,
    rawJourney: deriveJourneyState(ctx.route, new Date(tickMs)),
    segment: findSegment(ctx.route, tickMs),
    ref: resolveRef(pos, ctx.timedNodes),
  };
  checkPositionAndProgress(ctx, sample);
  checkSegmentAlignment(ctx, sample);
  checkNextStopAndEta(ctx, sample);
  checkLaunchState(ctx, sample);
  checkTickSpeed(ctx, sample);
  checkPresentsAtTick(ctx, sample);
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

function logSummary(ctx: TickContext, summary: SummaryData): void {
  const yellowStops = summary.windowEntries.filter((entry) => entry.status === "YELLOW");
  const redCount = summary.windowEntries.filter((entry) => entry.status === "RED").length;
  const greenCount = summary.windowEntries.length - yellowStops.length - redCount;
  const tightestFive = [...summary.windowEntries].sort((a, b) => a.hardSlackSeconds - b.hardSlackSeconds).slice(0, 5);

  console.log(`\nFlight simulation summary`);
  console.log(`- Ticks checked: ${summary.ticksCount}`);
  console.log(`- Takeoff: ${TAKEOFF_ISO}`);
  console.log(`- Return arrival: ${ctx.endNode.schedule!.arrival_utc} (departure: ${ctx.endNode.schedule!.departure_utc})`);
  console.log(`- Max observed tick-to-tick speed: ${ctx.state.maxObservedSpeedKmh.toFixed(1)} km/h at ${ctx.state.maxSpeedInfo}`);
  console.log(`- Final presents: ${summary.finalPresents} / ${PRESENTS_TOTAL}`);
  console.log(`- Preferred window (23:00-05:00): ${greenCount}/${summary.windowEntries.length} GREEN, ${yellowStops.length} YELLOW (22:30-23:00 or 05:00-05:30), ${redCount} RED`);
  console.log(`- Tightest 5 stops (hard 22:30-05:30 window slack):`);
  for (const s of tightestFive) {
    console.log(`  * ${s.name} (${s.nodeId}): ${s.arrivalUtc} / ${s.localTime} local (${formatOffset(s.offsetHours)}) [${s.status}] slack ${formatSlack(s.hardSlackSeconds)}`);
  }
  logYellowStops(yellowStops);
  logFailures(ctx.failures.items);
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
        failures: createFailureCollector(),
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

      validateNodesAndLegs(ctx);
      const windowEntries = validateDeliveryWindows(ctx);
      const ticks = buildTicks(timedNodes, { startMs: takeoffMs, endMs: endDepartureMs });
      for (const tickMs of ticks) simulateTick(ctx, tickMs);

      const finalPresents = assertEndpoints(ctx, endArrivalMs);
      logSummary(ctx, { ticksCount: ticks.length, windowEntries, finalPresents });
      expect(ctx.failures.items).toEqual([]);
    },
    120_000,
  );
});
