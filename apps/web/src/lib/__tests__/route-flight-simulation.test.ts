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
import { computeSantaPosition } from "../tracker-position";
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
const HARD_WINDOW_END_MIN = 5 * 60 + 30;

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

function buildTicks(timedNodes: RouteNode[], startMs: number, endMs: number): number[] {
  const ticks = new Set<number>();

  for (let t = startMs; t <= endMs; t += MINUTE_MS) {
    ticks.add(t);
  }
  ticks.add(startMs);
  ticks.add(endMs);

  for (const node of timedNodes) {
    const timestamps = [node.schedule?.arrival_utc, node.schedule?.departure_utc]
      .filter((iso): iso is string => typeof iso === "string")
      .map((iso) => Date.parse(iso));
    for (const ts of timestamps) {
      for (const offset of [-1000, -1, 0, 1, 1000]) {
        const candidate = ts + offset;
        if (candidate >= startMs && candidate <= endMs) {
          ticks.add(candidate);
        }
      }
    }
  }

  return [...ticks].sort((a, b) => a - b);
}

function formatLocalHhMmSs(instantMs: number, offsetMinutes: number): string {
  const local = new Date(instantMs + offsetMinutes * MINUTE_MS);
  const hh = String(local.getUTCHours()).padStart(2, "0");
  const mm = String(local.getUTCMinutes()).padStart(2, "0");
  const ss = String(local.getUTCSeconds()).padStart(2, "0");
  return `${hh}:${mm}:${ss}`;
}

function slackSeconds(instantMs: number, offsetMinutes: number, startMin: number, endMin: number): number {
  const local = new Date(instantMs + offsetMinutes * MINUTE_MS);
  const minuteOfDay =
    local.getUTCHours() * 60 + local.getUTCMinutes() + local.getUTCSeconds() / 60 + local.getUTCMilliseconds() / 60_000;
  const startSlack = minuteOfDay >= startMin ? (minuteOfDay - startMin) * 60 : (minuteOfDay + 1440 - startMin) * 60;
  const endSlack = minuteOfDay <= endMin ? (endMin - minuteOfDay) * 60 : (endMin + 1440 - minuteOfDay) * 60;
  return Math.round(Math.min(startSlack, endSlack));
}

function computeHardWindowSlack(instantMs: number, offsetMinutes: number): number {
  const status = localWindowStatus({ instant: instantMs, offsetMinutes });
  if (status === "RED") {
    return -slackSeconds(instantMs, offsetMinutes, HARD_WINDOW_START_MIN, HARD_WINDOW_END_MIN);
  }
  const deadline = localWindowDeadline({ instant: instantMs, offsetMinutes });
  const endSlack = deadline !== undefined ? Math.round((deadline - instantMs) / 1000) : Infinity;
  const local = new Date(instantMs + offsetMinutes * MINUTE_MS);
  const minuteOfDay =
    local.getUTCHours() * 60 + local.getUTCMinutes() + local.getUTCSeconds() / 60 + local.getUTCMilliseconds() / 60_000;
  const startSlack =
    minuteOfDay >= HARD_WINDOW_START_MIN
      ? Math.round((minuteOfDay - HARD_WINDOW_START_MIN) * 60)
      : Math.round((minuteOfDay + 1440 - HARD_WINDOW_START_MIN) * 60);
  return Math.min(startSlack, endSlack);
}

describe("2026 published route full flight simulation", () => {
  it(
    "flies all 654 deliveries from takeoff to return with no tracker, timing, speed, or presents failures",
    async () => {
      const raw = await readFile(publishedRoutePath, "utf8");
      const nodes = await loadRouteNodesRaw(raw);
      const { route, timedNodes } = routeNodesToContractRoute(nodes);

      expect(nodes).toHaveLength(656);
      expect(timedNodes).toHaveLength(656);
      expect(timedNodes[0]?.type).toBe("START");
      expect(timedNodes[timedNodes.length - 1]?.type).toBe("END");

      const takeoffMs = Date.parse(TAKEOFF_ISO);
      expect(Date.parse(timedNodes[0]!.schedule!.departure_utc!)).toBe(takeoffMs);

      const endNode = timedNodes[timedNodes.length - 1]!;
      const endArrivalMs = Date.parse(endNode.schedule!.arrival_utc!);
      const endDepartureMs = Date.parse(endNode.schedule!.departure_utc!);
      expect(Number.isFinite(endArrivalMs)).toBe(true);
      expect(Number.isFinite(endDepartureMs)).toBe(true);

      const failures: TickFailure[] = [];
      const warnings: string[] = [];

      // 1. Validate node durations and leg metadata for NaN/undefined/negative values.
      for (let i = 0; i < timedNodes.length; i++) {
        const node = timedNodes[i]!;
        const stop = route.stops[i]!;
        const arrMs = Date.parse(stop.arrivalIso);
        const depMs = Date.parse(stop.departureIso);
        if (!Number.isFinite(arrMs) || !Number.isFinite(depMs) || depMs < arrMs) {
          failures.push({
            check: "node-timestamps",
            timeIso: stop.arrivalIso,
            nodeId: node.id,
            nodeName: node.location.name,
            detail: `Invalid arrival/departure: ${stop.arrivalIso} -> ${stop.departureIso}`,
          });
        }
        const dwell = node.stop_experience?.duration_seconds;
        if (typeof dwell !== "number" || !Number.isFinite(dwell) || dwell < 0) {
          failures.push({
            check: "node-dwell",
            timeIso: stop.arrivalIso,
            nodeId: node.id,
            nodeName: node.location.name,
            detail: `Invalid duration_seconds: ${String(dwell)}`,
          });
        }
        if (i > 0) {
          const prevStop = route.stops[i - 1]!;
          const prevDepMs = Date.parse(prevStop.departureIso);
          const legGapSec = (arrMs - prevDepMs) / 1000;
          if (!Number.isFinite(legGapSec) || legGapSec < 0) {
            failures.push({
              check: "leg-duration",
              timeIso: stop.arrivalIso,
              nodeId: node.id,
              nodeName: node.location.name,
              detail: `Negative or NaN leg duration (${legGapSec}s) from ${timedNodes[i - 1]!.location.name}`,
            });
          }
          const transit = node.transit_to_here;
          if (transit) {
            for (const field of ["duration_seconds", "distance_km", "speed_kmh"] as const) {
              const value = transit[field];
              if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
                failures.push({
                  check: "transit-field",
                  timeIso: stop.arrivalIso,
                  nodeId: node.id,
                  nodeName: node.location.name,
                  detail: `Invalid transit_to_here.${field}: ${String(value)}`,
                });
              }
            }
          }
        }
      }

      // 2. Local delivery window check for every DELIVERY node.
      const windowEntries: WindowEntry[] = [];
      for (const node of timedNodes) {
        if (node.type !== "DELIVERY") continue;
        const arrIso = node.schedule!.arrival_utc!;
        const arrMs = Date.parse(arrIso);
        const offsetHours = node.location.timezone_offset ?? 0;
        const offsetMinutes = Math.round(offsetHours * 60);
        const status = localWindowStatus({ instant: arrMs, offsetMinutes });
        const hardSlackSeconds = computeHardWindowSlack(arrMs, offsetMinutes);
        const preferredSlackSeconds =
          status === "GREEN"
            ? slackSeconds(arrMs, offsetMinutes, PREFERRED_WINDOW_START_MIN, PREFERRED_WINDOW_END_MIN)
            : -slackSeconds(arrMs, offsetMinutes, PREFERRED_WINDOW_START_MIN, PREFERRED_WINDOW_END_MIN);
        const entry: WindowEntry = {
          nodeId: node.id,
          name: node.location.name,
          arrivalUtc: arrIso,
          localTime: formatLocalHhMmSs(arrMs, offsetMinutes),
          offsetHours,
          status,
          hardSlackSeconds,
          preferredSlackSeconds,
        };
        windowEntries.push(entry);
        if (status === "RED") {
          failures.push({
            check: "local-window-hard",
            timeIso: arrIso,
            nodeId: node.id,
            nodeName: node.location.name,
            detail: `Arrives at ${entry.localTime} local (UTC${offsetHours >= 0 ? "+" : ""}${offsetHours}), outside 22:30-05:30 hard window`,
          });
        }
      }

      const sortedByHardSlack = [...windowEntries].sort((a, b) => a.hardSlackSeconds - b.hardSlackSeconds);
      const amberStops = windowEntries.filter((e) => e.status === "YELLOW");

      // 3. Build tick timeline from takeoff through END departure.
      const ticks = buildTicks(timedNodes, takeoffMs, endDepartureMs);

      let prevNextIndex: number | null = 1;
      let prevProgress = -1;
      let prevPresents = 0;
      let prevPos: { lat: number; lng: number } | null = null;
      let prevTickMs: number | null = null;
      let maxObservedSpeedKmh = 0;
      let maxSpeedInfo = "";

      for (const tickMs of ticks) {
        const timeIso = new Date(tickMs).toISOString();
        const pos = computeSantaPosition(nodes, new Date(tickMs));
        const rawJourney = deriveJourneyState(route, new Date(tickMs));
        const segment = findSegment(route, tickMs);

        if (!pos) {
          failures.push({
            check: "position-null",
            timeIso,
            nodeId: "route",
            nodeName: "route",
            detail: "computeSantaPosition returned null",
          });
          continue;
        }

        const currentNode =
          pos.journey.currentIndex !== null ? timedNodes[pos.journey.currentIndex] : undefined;
        const nextNode =
          pos.journey.nextIndex !== null ? timedNodes[pos.journey.nextIndex] : undefined;
        const refId = currentNode?.id ?? nextNode?.id ?? "unknown";
        const refName = currentNode?.location.name ?? nextNode?.location.name ?? "unknown";

        // Position finite & in bounds
        if (
          !Number.isFinite(pos.lat) ||
          !Number.isFinite(pos.lng) ||
          pos.lat < -90 ||
          pos.lat > 90 ||
          pos.lng < -180 ||
          pos.lng > 180
        ) {
          failures.push({
            check: "position-bounds",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: `Invalid coordinates (${pos.lat}, ${pos.lng})`,
          });
        }

        // Progress finite, in [0, 1], monotonic
        if (
          !Number.isFinite(pos.journey.progress) ||
          pos.journey.progress < 0 ||
          pos.journey.progress > 1 ||
          pos.journey.progress < prevProgress
        ) {
          failures.push({
            check: "journey-progress",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: `Progress ${pos.journey.progress} invalid or decreased from ${prevProgress}`,
          });
        }
        prevProgress = pos.journey.progress;

        // Consistency with deriveJourneyState
        if (
          pos.journey.currentIndex !== rawJourney.currentIndex ||
          pos.journey.isComplete !== rawJourney.isComplete ||
          pos.journey.progress !== rawJourney.progress
        ) {
          failures.push({
            check: "journey-mismatch",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: "computeSantaPosition journey differs from deriveJourneyState",
          });
        }

        // On-leg great-circle check
        if (segment) {
          const fromNode = timedNodes[segment.currentIndex]!;
          const toNode = segment.nextIndex !== null ? timedNodes[segment.nextIndex]! : fromNode;
          const fromStop = route.stops[segment.currentIndex]!;
          const isDwelling = tickMs >= Date.parse(fromStop.arrivalIso) && tickMs < Date.parse(fromStop.departureIso);

          if (isDwelling) {
            const distFromStop = haversineKm(pos, fromNode.location);
            if (distFromStop > STOP_POSITION_TOLERANCE_KM) {
              failures.push({
                check: "position-dwell",
                timeIso,
                nodeId: fromNode.id,
                nodeName: fromNode.location.name,
                detail: `Dwelling position ${distFromStop.toFixed(3)} km from stop`,
              });
            }
          } else {
            const direct = haversineKm(fromNode.location, toNode.location);
            const via = haversineKm(fromNode.location, pos) + haversineKm(pos, toNode.location);
            const deviation = via - direct;
            if (deviation > LEG_DEVIATION_TOLERANCE_KM) {
              failures.push({
                check: "position-off-leg",
                timeIso,
                nodeId: toNode.id,
                nodeName: `${fromNode.location.name} -> ${toNode.location.name}`,
                detail: `Great-circle deviation ${deviation.toFixed(3)} km`,
              });
            }
          }
        } else if (tickMs < endDepartureMs) {
          failures.push({
            check: "segment-missing",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: "findSegment returned null before END departure",
          });
        }

        // Next-stop monotonic advance and ETA not in the past
        const isDone = tickMs >= endDepartureMs;
        if (isDone) {
          if (!pos.journey.isComplete || pos.journey.nextIndex !== null) {
            failures.push({
              check: "return-complete",
              timeIso,
              nodeId: endNode.id,
              nodeName: endNode.location.name,
              detail: `At/after END departure expected isComplete=true nextIndex=null, got isComplete=${pos.journey.isComplete} nextIndex=${pos.journey.nextIndex}`,
            });
          }
          const distFromEnd = haversineKm(pos, endNode.location);
          if (distFromEnd > STOP_POSITION_TOLERANCE_KM) {
            failures.push({
              check: "return-position",
              timeIso,
              nodeId: endNode.id,
              nodeName: endNode.location.name,
              detail: `Completed position is ${distFromEnd.toFixed(3)} km from North Pole`,
            });
          }
        } else {
          if (pos.journey.nextIndex === null) {
            // Only valid while dwelling at the END node itself (between END.arrival_utc and END.departure_utc)
            if (pos.journey.currentIndex !== timedNodes.length - 1) {
              failures.push({
                check: "next-stop-missing",
                timeIso,
                nodeId: refId,
                nodeName: refName,
                detail: `nextIndex is null before END node (currentIndex=${pos.journey.currentIndex})`,
              });
            }
          } else {
            if (prevNextIndex !== null && pos.journey.nextIndex < prevNextIndex) {
              failures.push({
                check: "next-stop-order",
                timeIso,
                nodeId: refId,
                nodeName: refName,
                detail: `nextIndex moved backwards from ${prevNextIndex} to ${pos.journey.nextIndex}`,
              });
            }
            const target = timedNodes[pos.journey.nextIndex]!;
            const etaMs = Date.parse(target.schedule!.arrival_utc!) - tickMs;
            if (!Number.isFinite(etaMs) || etaMs < 0) {
              failures.push({
                check: "eta-past",
                timeIso,
                nodeId: target.id,
                nodeName: target.location.name,
                detail: `ETA is in the past: ${etaMs} ms`,
              });
            }
            prevNextIndex = pos.journey.nextIndex;
          }
        }

        // Launch leg spot checks
        if (tickMs === takeoffMs) {
          if (pos.journey.currentIndex !== 0 || pos.journey.nextIndex !== 1) {
            failures.push({
              check: "launch-state",
              timeIso,
              nodeId: timedNodes[0]!.id,
              nodeName: timedNodes[0]!.location.name,
              detail: `Expected currentIndex=0 nextIndex=1 at takeoff, got ${pos.journey.currentIndex}/${pos.journey.nextIndex}`,
            });
          }
        }

        // Consecutive-position speed (no teleport jumps)
        if (prevPos !== null && prevTickMs !== null && tickMs > prevTickMs) {
          const dtHours = (tickMs - prevTickMs) / 3_600_000;
          const distKm = haversineKm(prevPos, pos);
          const speedKmh = distKm / dtHours;
          if (Number.isFinite(speedKmh) && speedKmh > maxObservedSpeedKmh) {
            maxObservedSpeedKmh = speedKmh;
            maxSpeedInfo = `${timeIso} near ${refName} (${distKm.toFixed(3)} km in ${(tickMs - prevTickMs) / 1000}s)`;
          }
          if (speedKmh > HARD_SPEED_CAP_KMH + 1) {
            failures.push({
              check: "speed-cap",
              timeIso,
              nodeId: refId,
              nodeName: refName,
              detail: `Implied speed ${Math.round(speedKmh)} km/h exceeds ${HARD_SPEED_CAP_KMH} km/h cap (${distKm.toFixed(3)} km in ${(tickMs - prevTickMs) / 1000}s)`,
            });
          }
        }
        prevPos = { lat: pos.lat, lng: pos.lng };
        prevTickMs = tickMs;

        // Presents counter monotonic, bounded, matches timedNodes
        const presents = presentsCount(nodes, tickMs);
        const presentsFromTimed = presentsCount(timedNodes, tickMs);
        if (!presents || !presentsFromTimed) {
          failures.push({
            check: "presents-null",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: "presentsCount returned null during flight",
          });
          continue;
        }
        if (presents.delivered !== presentsFromTimed.delivered) {
          failures.push({
            check: "presents-mismatch",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: `nodes (${presents.delivered}) != timedNodes (${presentsFromTimed.delivered})`,
          });
        }
        if (
          !Number.isFinite(presents.delivered) ||
          presents.delivered < 0 ||
          presents.delivered > PRESENTS_TOTAL ||
          !Number.isFinite(presents.fraction) ||
          presents.fraction < 0 ||
          presents.fraction > 1
        ) {
          failures.push({
            check: "presents-bounds",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: `Invalid presents value: ${presents.delivered} (fraction ${presents.fraction})`,
          });
        }
        if (presents.delivered < prevPresents) {
          failures.push({
            check: "presents-monotonic",
            timeIso,
            nodeId: refId,
            nodeName: refName,
            detail: `Presents decreased from ${prevPresents} to ${presents.delivered}`,
          });
        }
        prevPresents = presents.delivered;
      }

      // 4. Pre-launch and post-return endpoint checks
      const beforeTakeoff = computeSantaPosition(nodes, new Date(takeoffMs - 1));
      expect(beforeTakeoff?.journey.currentIndex).toBeNull();
      expect(beforeTakeoff?.journey.nextIndex).toBe(1);
      expect(haversineKm(beforeTakeoff!, timedNodes[0]!.location)).toBeLessThan(STOP_POSITION_TOLERANCE_KM);
      expect(presentsCount(nodes, takeoffMs - 1)?.delivered).toBe(0);

      const atEndArrival = computeSantaPosition(nodes, new Date(endArrivalMs));
      expect(atEndArrival?.journey.currentIndex).toBe(timedNodes.length - 1);
      expect(atEndArrival?.journey.nextIndex).toBeNull();
      expect(haversineKm(atEndArrival!, endNode.location)).toBeLessThan(STOP_POSITION_TOLERANCE_KM);

      const finalPresents = presentsCount(nodes, endDepartureMs);
      expect(finalPresents?.delivered).toBe(PRESENTS_TOTAL);
      expect(finalPresents?.phase).toBe("done");

      // Report summary to stdout for test logs
      const tightestFive = sortedByHardSlack.slice(0, 5);
      console.log(`\nFlight simulation summary`);
      console.log(`- Ticks checked: ${ticks.length}`);
      console.log(`- Takeoff: ${TAKEOFF_ISO}`);
      console.log(`- Return arrival: ${endNode.schedule!.arrival_utc} (departure: ${endNode.schedule!.departure_utc})`);
      console.log(`- Max observed tick-to-tick speed: ${maxObservedSpeedKmh.toFixed(1)} km/h at ${maxSpeedInfo}`);
      console.log(`- Final presents: ${finalPresents?.delivered} / ${PRESENTS_TOTAL}`);
      console.log(`- Preferred window (23:00-05:00): ${windowEntries.length - amberStops.length - windowEntries.filter((e) => e.status === "RED").length}/${windowEntries.length} GREEN, ${amberStops.length} YELLOW (22:30-23:00 or 05:00-05:30), ${windowEntries.filter((e) => e.status === "RED").length} RED`);
      console.log(`- Tightest 5 stops (hard 22:30-05:30 window slack):`);
      for (const s of tightestFive) {
        const mins = Math.floor(Math.abs(s.hardSlackSeconds) / 60);
        const secs = Math.abs(s.hardSlackSeconds) % 60;
        const sign = s.hardSlackSeconds < 0 ? "-" : "";
        console.log(`  * ${s.name} (${s.nodeId}): ${s.arrivalUtc} / ${s.localTime} local (UTC${s.offsetHours >= 0 ? "+" : ""}${s.offsetHours}) [${s.status}] slack ${sign}${mins}m${String(secs).padStart(2, "0")}s`);
      }
      if (amberStops.length > 0) {
        console.log(`- YELLOW shoulder stops (outside 23:00-05:00, inside 22:30-05:30):`);
        for (const s of amberStops) {
          console.log(`  * ${s.name} (${s.nodeId}): ${s.localTime} local (UTC${s.offsetHours >= 0 ? "+" : ""}${s.offsetHours})`);
        }
      }
      if (warnings.length > 0) {
        console.log(`- Warnings: ${warnings.length}`);
        for (const w of warnings.slice(0, 20)) console.log(`  * ${w}`);
      }
      if (failures.length > 0) {
        console.log(`- FAILURES (${failures.length}):`);
        for (const f of failures.slice(0, 50)) {
          console.log(`  * [${f.check}] ${f.timeIso} ${f.nodeName} (${f.nodeId}): ${f.detail}`);
        }
      }

      expect(failures).toEqual([]);
    },
    120_000,
  );
});
