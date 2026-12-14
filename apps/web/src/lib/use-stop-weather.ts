"use client";

import { useContext, useEffect, useState } from "react";
import type { RouteNode } from "./locations";
import { KilledFeaturesContext } from "./use-runtime-controls";

export interface StopWeather {
  temperatureC: number;
  temperatureF: number;
  code: number;
  label: string;
}

/** Wait this long on a stop before asking, so fast replays and quick hops don't spend the provider's rate limit. */
const SETTLE_MS = 1500;
const memo = new Map<string, StopWeather | null>();

/** Whether weather. */
function isWeather(value: unknown): value is StopWeather {
  const candidate = value as Partial<StopWeather> | null;
  return Boolean(candidate && typeof candidate.temperatureC === "number" && typeof candidate.temperatureF === "number" && typeof candidate.label === "string");
}

/** Request weather (local helper). */
async function requestWeather(key: string, onResult: (value: StopWeather | null) => void): Promise<void> {
  const [lat, lon] = key.split(",");
  try {
    const response = await fetch(`/api/weather?lat=${lat}&lon=${lon}`);
    const data: unknown = response.ok ? await response.json() : null;
    const value = isWeather(data) ? data : null;
    memo.set(key, value);
    onResult(value);
  } catch {
    // Weather is optional. Leave the stop without a reading if the request fails.
  }
}

/** Cache key for a stop's coordinates, or empty when there is nothing to ask for. */
function stopKey(node: RouteNode | null | undefined): string {
  return node ? `${node.location.lat.toFixed(2)},${node.location.lng.toFixed(2)}` : "";
}

/** Current weather at the stop Santa is over, from the cached /api/weather endpoint. Null while loading or unavailable. */
export function useStopWeather(node: RouteNode | null | undefined): StopWeather | null {
  const killed = useContext(KilledFeaturesContext).weather;
  const key = stopKey(killed ? null : node);
  const [weather, setWeather] = useState<{ key: string; value: StopWeather | null }>({ key: "", value: null });

  // Depend on the coordinates only: route nodes are rebuilt on every clock tick, which would cancel the timer.
  useEffect(() => {
    if (!key || memo.has(key)) return undefined;
    let live = true;
    // Once asked, let the request finish and remember the answer even if Santa moves on: it is cheap and cached.
    const timer = setTimeout(() => {
      requestWeather(key, value => {
        if (live) setWeather({ key, value });
      });
    }, SETTLE_MS);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [key]);

  if (!key) return null;
  if (memo.has(key)) return memo.get(key) ?? null;
  return weather.key === key ? weather.value : null;
}
