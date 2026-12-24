"use client";

import { useEffect, useRef, type RefObject } from "react";
import type { RouteNode } from "@/lib/locations";
import type { SantaPosition } from "@/lib/tracker-position";
import type { TrackerMapAdapter } from "@/lib/tracker-map-adapter";
import { activeTrackerTheme } from "@/lib/tracker-theme";
import { trackerNow } from "@/lib/tracker-clock";
import { createGlobe, type GlobeHandle } from "./globe-scene";
import { watchContextLoss } from "./context-loss";

interface GlobeViewProps {
  /** Timed route nodes (the same list the journey indexes). */
  nodes: RouteNode[];
  position: SantaPosition | null;
  adapter: RefObject<TrackerMapAdapter | null>;
  label: string;
  onStopFollowing: () => void;
  onUnavailable: () => void;
  /** Pixels at the bottom of the screen that a sheet or bar covers; the globe centres Santa above them. */
  bottomInset?: number;
}

/** Globe adapter (local helper). */
function globeAdapter(globe: GlobeHandle): TrackerMapAdapter {
  return {
    mount: () => Promise.resolve(),
    setRoute: () => undefined,
    setSantaPosition: () => undefined,
    follow: () => globe.follow(),
    visitPole: () => globe.visitPole(),
    stopFollowing: () => undefined,
    fitToRoute: () => undefined,
    destroy: () => globe.dispose(),
  };
}

/** The 3D globe layout's map surface. Falls back to the flat map when WebGL is unavailable. */
const TURN = 0.12;
/** Arrow keys turn the globe and plus/minus zoom, matching the map's keyboard instructions. */
const GLOBE_KEYS: Record<string, { east?: number; north?: number; zoom?: number }> = {
  ArrowLeft: { east: -TURN },
  ArrowRight: { east: TURN },
  ArrowUp: { north: TURN },
  ArrowDown: { north: -TURN },
  "+": { zoom: 0.85 },
  "=": { zoom: 0.85 },
  "-": { zoom: 1.18 },
  _: { zoom: 1.18 },
};

/** Globe view component. */
export function GlobeView({ nodes, position, adapter, label, onStopFollowing, onUnavailable, bottomInset = 0 }: GlobeViewProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const globe = useRef<GlobeHandle | null>(null);
  const stop = useRef(onStopFollowing);
  stop.current = onStopFollowing;
  const inset = useRef(bottomInset);
  inset.current = bottomInset;

  useEffect(() => {
    if (!canvas.current) return undefined;
    const handle = createGlobe(canvas.current, activeTrackerTheme(), () => stop.current());
    if (!handle) {
      onUnavailable();
      return undefined;
    }
    globe.current = handle;
    handle.setBottomInset(inset.current);
    adapter.current = globeAdapter(handle);
    const stopWatching = watchContextLoss(canvas.current, onUnavailable);
    return () => {
      stopWatching();
      handle.dispose();
      globe.current = null;
      adapter.current = null;
    };
  }, [adapter, onUnavailable]);

  useEffect(() => { globe.current?.setRoute(nodes); }, [nodes]);
  useEffect(() => { globe.current?.setPosition(position, trackerNow()); }, [position]);
  useEffect(() => { globe.current?.setBottomInset(bottomInset); }, [bottomInset]);

  return <canvas
    ref={canvas}
    className="tt-globe"
    role="application"
    aria-label={label}
    aria-describedby="map-instructions"
    tabIndex={0}
    onKeyDown={event => {
      const step = GLOBE_KEYS[event.key];
      if (!step || !globe.current) return;
      event.preventDefault();
      globe.current.nudge(step);
    }}
  />;
}
