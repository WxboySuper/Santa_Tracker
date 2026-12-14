"use client";

import { createContext, useEffect, useState } from "react";
import { NORMAL_CONTROLS, parseRuntimeControls, type RuntimeControls } from "./runtime-controls";

/** How long an already-open tracker can take to follow a switch. */
export const RUNTIME_CONTROLS_POLL_MS = 30_000;

/** Optional features switched off, for components far below the tracker root. */
export const KilledFeaturesContext = createContext(NORMAL_CONTROLS.killedFeatures);

/** Fetches the switches, or null if the request fails: the page then keeps what it last knew. */
async function fetchRuntimeControls(signal: AbortSignal): Promise<RuntimeControls | null> {
  try {
    const response = await fetch("/api/runtime-controls", { cache: "no-store", signal });
    return response.ok ? parseRuntimeControls(await response.json()) : null;
  } catch {
    return null;
  }
}

/** Keeps an open page in step with the emergency controls. `enabled` is false for the route demo. */
export function useRuntimeControls(initial: RuntimeControls = NORMAL_CONTROLS, enabled = true): RuntimeControls {
  const [controls, setControls] = useState(initial);
  useEffect(() => {
    if (!enabled) return undefined;
    const controller = new AbortController();
    let latest = 0;
    const refresh = async () => {
      const request = ++latest;
      const next = await fetchRuntimeControls(controller.signal);
      // A slow earlier answer must not undo a newer one. An aborted request has no answer.
      const superseded = request !== latest;
      if (next && !superseded) setControls(previous => (JSON.stringify(previous) === JSON.stringify(next) ? previous : next));
    };
    const onVisibilityChange = () => { if (document.visibilityState === "visible") refresh().catch(() => undefined); };
    refresh().catch(() => undefined);
    const timer = window.setInterval(() => { refresh().catch(() => undefined); }, RUNTIME_CONTROLS_POLL_MS);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      controller.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [enabled]);
  return controls;
}
