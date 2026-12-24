"use client";

import { useEffect, useState } from "react";
import type { ChosenPlace } from "./tracker-arrival";

/** When Santa reaches the chosen place. Asks again once that time has passed, as the next closest stop takes over. */
export function useArrivalEstimate(place: ChosenPlace | null, now: Date): { at: Date } | null {
  const [answer, setAnswer] = useState<{ place: ChosenPlace; at: Date } | null>(null);
  const current = answer && answer.place === place ? answer : null;
  const due = !current || current.at.getTime() < now.getTime();
  // Retries at most twice a minute, so a failed request or a finished flight does not hammer the server.
  const slot = due ? Math.floor(now.getTime() / 30_000) : null;
  useEffect(() => {
    if (!place || slot === null) return;
    const controller = new AbortController();
    requestArrival(place, controller.signal).then(at => { if (at) setAnswer({ place, at }); }).catch(() => undefined);
    return () => { controller.abort(); };
  }, [place, slot]);
  return current;
}

async function requestArrival(place: ChosenPlace, signal: AbortSignal): Promise<Date | null> {
  // A whole degree (about 100 km) is plenty to find the closest stop, and keeps the visitor's exact spot private.
  const body = place.lat !== undefined && place.lng !== undefined
    ? { lat: Math.round(place.lat), lng: Math.round(place.lng) }
    : { timezone: place.timezone };
  const response = await fetch("/api/arrival", { method: "POST", body: JSON.stringify(body), signal });
  if (!response.ok) return null;
  const data = await response.json() as { arrival_utc: string | null };
  return data.arrival_utc ? new Date(data.arrival_utc) : null;
}
