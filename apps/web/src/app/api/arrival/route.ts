import { NextResponse } from "next/server";
import { closedResponse, featureAccess } from "@/lib/access";
import { loadRouteNodesRaw } from "@/lib/locations";
import { estimateArrival, type ChosenPlace } from "@/lib/tracker-arrival";

export const dynamic = "force-dynamic";

const HEADERS = { "Cache-Control": "private, no-store" };

/**
 * "When does Santa reach me": the browser no longer holds the stops ahead, so the server answers with a time and
 * nothing about the stop. The place arrives in the body (rounded by the client) and is not stored or logged.
 */
export async function POST(request: Request) {
  if (await featureAccess("tracker", request) === "closed") return closedResponse();
  const place = readPlace(await request.json().catch(() => null));
  if (!place) return NextResponse.json({ error: "Invalid place" }, { status: 400, headers: HEADERS });
  try {
    const estimate = estimateArrival(place, await loadRouteNodesRaw(), new Date());
    return NextResponse.json({ arrival_utc: estimate?.at.toISOString() ?? null }, { headers: HEADERS });
  } catch (error: unknown) {
    console.error("Santa arrival error", error);
    return NextResponse.json({ error: "Santa route data not found" }, { status: 404, headers: HEADERS });
  }
}

function readPlace(value: unknown): ChosenPlace | null {
  const body = (value ?? {}) as Record<string, unknown>;
  const { lat, lng, timezone } = body;
  if (typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng)) return { name: "", lat, lng };
  return typeof timezone === "string" && timezone.length < 64 ? { name: "", timezone } : null;
}
