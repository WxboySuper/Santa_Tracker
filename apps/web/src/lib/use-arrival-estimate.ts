"use client";

import { useEffect, useMemo, useState } from "react";
import type { RouteNode } from "./locations";
import { estimateArrival, type ChosenPlace } from "./tracker-arrival";

const RETRY_MS = 30_000;

/**
 * When Santa reaches the chosen place. A complete route (the demo, an admin preview) answers on the device; the
 * trimmed public feed cannot, so the server does.
 */
export function useArrivalEstimate(place: ChosenPlace | null, nodes: RouteNode[], now: Date): { at: Date } | null {
  const trimmed = useMemo(() => nodes.some(node => node.withheld), [nodes]);
  const local = useMemo(() => place && !trimmed ? estimateArrival(place, nodes, now) : null, [place, nodes, now, trimmed]);
  const remote = useServerArrival(trimmed ? place : null, now.getTime());
  return trimmed ? remote : local;
}

/** Asks the server once per place, and again after that time has passed, as the next closest stop takes over. */
function useServerArrival(place: ChosenPlace | null, nowMs: number): { at: Date } | null {
  // Compared by value: a route refresh re-reads the saved place into a new object.
  const key = place ? requestBody(place) : null;
  const [answer, setAnswer] = useState<{ key: string; at: Date | null } | null>(null);
  const current = answer?.key === key ? answer : null;
  const due = isDue(current, nowMs);
  useEffect(() => {
    if (!key || !due) return;
    return askUntilAnswered(key, at => { setAnswer({ key, at }); });
  }, [key, due]);
  return current?.at ? { at: current.at } : null;
}

/** Asks now and retries until the effect is cleared. Wall time, so a fast or skewed tracker clock cannot flood the server. */
function askUntilAnswered(body: string, answer: (at: Date | null) => void): () => void {
  const controller = new AbortController();
  /** Local helper `ask` for this module. */
  const ask = () => { requestArrival(body, controller.signal).then(answer).catch(() => undefined); };
  ask();
  const timer = window.setInterval(ask, RETRY_MS);
  return () => { window.clearInterval(timer); controller.abort(); };
}

/** A null time is final (no stop left); a passed one is replaced by the next closest stop. */
function isDue(answer: { at: Date | null } | null, nowMs: number): boolean {
  if (!answer) return true;
  return answer.at !== null && answer.at.getTime() < nowMs;
}

/** A whole degree (about 100 km) is plenty to find the closest stop, and keeps the visitor's exact spot private. */
function requestBody(place: ChosenPlace): string {
  return JSON.stringify(place.lat !== undefined && place.lng !== undefined
    ? { lat: Math.round(place.lat), lng: Math.round(place.lng) }
    : { timezone: place.timezone });
}

async function requestArrival(body: string, signal: AbortSignal): Promise<Date | null> {
  const response = await fetch("/api/arrival", { method: "POST", body, signal });
  if (!response.ok) throw new Error("Arrival request failed");
  const data = await response.json() as { arrival_utc: string | null };
  return data.arrival_utc ? new Date(data.arrival_utc) : null;
}
