"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import type { RouteNode } from "@/lib/locations";
import { demoClockSettings, setDemoClock } from "@/lib/tracker-clock";
import { validRouteNodes } from "@/lib/tracker-route-validation";
import { localTimeAt } from "@/lib/tracker-local-time";
import { useTrackerNow } from "@/lib/use-tracker-now";
import TrackerMap from "../tracker-map";
import { DEFAULT_TRACKER_LAYOUT, isTrackerLayoutId, TRACKER_LAYOUT_IDS, TRACKER_LAYOUT_NAMES, type TrackerLayoutId } from "@/lib/tracker-layout";
import { DEFAULT_TRACKER_THEME, isTrackerThemeId, TRACKER_THEME_IDS, trackerTheme, type TrackerThemeId } from "@/lib/tracker-theme";
import "./route-demo.css";

const SOURCE = "/api/demo-route";
const SPEEDS = [1, 60, 300, 1200, 3600] as const;
const DEFAULT_SPEED = 300;
const LEAD_IN_MS = 2 * 60_000;

type Stop = { index: number; at: number; node: RouteNode };
type DemoClockUpdate = Partial<{ atMs: number; rate: number; paused: boolean }>;
type DemoKeyboardOptions = { event: KeyboardEvent; index: number; paused: boolean; seekStop: (target: number) => void; update: (value: DemoClockUpdate) => void };

/** Handler for demo key. */
function handleDemoKey({ event, index, paused, seekStop, update }: DemoKeyboardOptions): void {
  if (event.target instanceof HTMLInputElement || event.target instanceof HTMLButtonElement) return;
  switch (event.key) {
    case " ":
      event.preventDefault();
      update({ paused: !paused });
      break;
    case "ArrowRight":
      seekStop(index + 1);
      break;
    case "ArrowLeft":
      seekStop(index - 1);
      break;
    default:
      break;
  }
}

/** React hook that provides demo keyboard. */
function useDemoKeyboard(index: number, paused: boolean, seekStop: (target: number) => void, update: (value: DemoClockUpdate) => void): void {
  useEffect(() => {
    /** Handler for key. */
    const onKey = (event: KeyboardEvent) => handleDemoKey({ event, index, paused, seekStop, update });
    window.addEventListener("keydown", onKey);
    return () => { window.removeEventListener("keydown", onKey); };
  }, [index, paused, seekStop, update]);
}

/** Playback label (local helper). */
function playbackLabel(paused: boolean): string {
  return paused ? "Play" : "Pause";
}

/** Demo readout component. */
function DemoReadout({ current, index, stops, now }: { current: Stop | null; index: number; stops: Stop[]; now: number }) {
  if (!current) return <div className="route-demo-readout" aria-live="off"><span>On the runway at the North Pole. {stops.length} stops tonight.</span></div>;
  return <div className="route-demo-readout" aria-live="off">
    <strong>{current.node.location.name}</strong>
    <span>{current.node.location.region}</span>
    <span>local {localTimeAt(current.node, now)}</span>
    {stopTier(current.node) && <span>{stopTier(current.node)}</span>}
    <span className="route-demo-count">stop {Math.min(index + 1, stops.length)} of {stops.length}</span>
  </div>;
}

/** React hook that provides draft route. */
function useDraftRoute(): RouteNode[] {
  const [nodes, setNodes] = useState<RouteNode[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    fetch(SOURCE, { signal: controller.signal })
      .then(response => (response.ok ? response.json() : { route_nodes: [] }))
      .then((data: unknown) => setNodes(validRouteNodes((data as { route_nodes?: unknown } | null)?.route_nodes)))
      .catch(() => undefined);
    return () => { controller.abort(); };
  }, []);
  return nodes;
}

/** Time of (local helper). */
function timeOf(node: RouteNode): number {
  const stamp = node.schedule?.arrival_utc ?? node.schedule?.departure_utc;
  return stamp ? Date.parse(stamp) : Number.NaN;
}

/** Journey bounds (local helper). */
function journeyBounds(nodes: RouteNode[]): { start: number; end: number; stops: Stop[] } | null {
  const takeoff = nodes[0]?.schedule?.departure_utc;
  const last = nodes.at(-1);
  if (!takeoff || !last) return null;
  const stops = nodes
    .map((node, index) => ({ index, at: timeOf(node), node }))
    .filter(stop => stop.node.type === "DELIVERY" && Number.isFinite(stop.at));
  const start = Date.parse(takeoff);
  const end = Math.max(timeOf(last), stops.at(-1)?.at ?? start);
  return { start, end, stops };
}

/** Current stop index (local helper). */
function currentStopIndex(stops: Stop[], now: number): number {
  let found = -1;
  stops.forEach((stop, i) => { if (stop.at <= now) found = i; });
  return found;
}

/** Formats the utc. */
function formatUtc(ms: number): string {
  return new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(ms);
}

/** Stop tier (local helper). */
function stopTier(node: RouteNode): string | null {
  const tier = (node.stop_experience as { stop_tier?: string } | undefined)?.stop_tier;
  const seconds = node.stop_experience?.duration_seconds;
  if (tier) return `${tier} stop, ${seconds ?? "?"} s`;
  return seconds ? `${seconds} s stop` : null;
}

/** Keeps the demo clock in step with play, pause, speed and seek, and restores the wall clock on exit. */
function useDemoClock(start: number | null) {
  const [paused, setPaused] = useState(false);
  const [rate, setRate] = useState<number>(DEFAULT_SPEED);
  useEffect(() => {
    if (start === null) return undefined;
    setDemoClock({ atMs: start - LEAD_IN_MS, rate: DEFAULT_SPEED, paused: false });
    return () => { setDemoClock(null); };
  }, [start]);
  const update = useCallback((patch: Partial<{ atMs: number; rate: number; paused: boolean }>) => {
    const current = demoClockSettings();
    if (!current) return;
    const next = { ...current, ...patch };
    setDemoClock(next);
    setPaused(next.paused);
    setRate(next.rate);
  }, []);
  return { paused, rate, update };
}

/** A demo choice from ?<param>= or the last one picked, kept in the URL so a reload or a shared link keeps it. */
function useDemoChoice<T extends string>(param: string, fallback: T, valid: (value: unknown) => value is T): [T, (value: T) => void] {
  const [value, setValue] = useState<T>(fallback);
  const key = `santa-tracker-demo-${param}`;
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get(param);
    const initial = [fromUrl, window.localStorage.getItem(key)].find(valid);
    if (initial) setValue(initial);
  }, [key, param, valid]);
  const choose = useCallback((next: T) => {
    setValue(next);
    window.localStorage.setItem(key, next);
    const url = new URL(window.location.href);
    url.searchParams.set(param, next);
    window.history.replaceState(null, "", url);
  }, [key, param]);
  return [value, choose];
}

/** Picker component. */
function Picker<T extends string>({ label, ids, names, value, onChange }: { label: string; ids: readonly T[]; names: (id: T) => string; value: T; onChange: (id: T) => void }) {
  return (
    <div className="route-demo-picker" role="group" aria-label={label}>
      <span>{label}</span>
      {ids.map(id => (
        <button key={id} type="button" aria-pressed={value === id} onClick={() => onChange(id)}>{names(id)}</button>
      ))}
    </div>
  );
}

interface Choices { theme: TrackerThemeId; onTheme: (theme: TrackerThemeId) => void; layout: TrackerLayoutId; onLayout: (layout: TrackerLayoutId) => void }

/** Demo controls component. */
function DemoControls({ nodes, choices }: { nodes: RouteNode[]; choices: Choices }) {
  const bounds = useMemo(() => journeyBounds(nodes), [nodes]);
  const { paused, rate, update } = useDemoClock(bounds?.start ?? null);
  const now = useTrackerNow().getTime();
  const stops = useMemo(() => bounds?.stops ?? [], [bounds]);
  const index = currentStopIndex(stops, now);
  const current = index >= 0 ? stops[index] : null;
  const seekStop = useCallback((target: number) => {
    const stop = stops[Math.max(0, Math.min(stops.length - 1, target))];
    if (stop) update({ atMs: stop.at });
  }, [stops, update]);
  useDemoKeyboard(index, paused, seekStop, update);
  if (!bounds) return <div className="route-demo-bar" role="status">Loading the draft route...</div>;
  const span = bounds.end - bounds.start + LEAD_IN_MS;
  const position = Math.min(1, Math.max(0, (now - bounds.start + LEAD_IN_MS) / span));
  return (
    <div className="route-demo-bar" role="region" aria-label="Route demo controls">
      <div className="route-demo-pickers">
        <Picker label="Layout" ids={TRACKER_LAYOUT_IDS} names={id => TRACKER_LAYOUT_NAMES[id]} value={choices.layout} onChange={choices.onLayout} />
        <Picker label="Look" ids={TRACKER_THEME_IDS} names={id => trackerTheme(id).name} value={choices.theme} onChange={choices.onTheme} />
      </div>
      <div className="route-demo-row">
        <button type="button" className="route-demo-play" onClick={() => update({ paused: !paused })} aria-label={playbackLabel(paused)}>
          {paused ? "▶" : "❚❚"}
        </button>
        <button type="button" className="route-demo-step" onClick={() => seekStop(index - 1)} aria-label="Previous stop">{"‹"}</button>
        <button type="button" className="route-demo-step" onClick={() => seekStop(index + 1)} aria-label="Next stop">{"›"}</button>
        <div className="route-demo-speeds" role="group" aria-label="Playback speed">
          {SPEEDS.map(speed => (
            <button key={speed} type="button" aria-pressed={rate === speed} className="route-demo-speed" onClick={() => update({ rate: speed })}>
              {speed}{"×"}
            </button>
          ))}
        </div>
        <span className="route-demo-clock">{formatUtc(now)} UTC</span>
      </div>
      <input
        type="range"
        className="route-demo-scrub"
        aria-label="Time in the journey"
        min={0}
        max={1000}
        value={Math.round(position * 1000)}
        onChange={event => update({ atMs: bounds.start - LEAD_IN_MS + (Number(event.target.value) / 1000) * span })}
      />
      <DemoReadout current={current ?? null} index={index} stops={stops} now={now} />
    </div>
  );
}

/** The real tracker flying the draft route, with playback controls along the bottom. */
export default function RouteDemo({ locale }: { locale: string }) {
  const nodes = useDraftRoute();
  const [theme, setTheme] = useDemoChoice<TrackerThemeId>("theme", DEFAULT_TRACKER_THEME, isTrackerThemeId);
  const [layout, setLayout] = useDemoChoice<TrackerLayoutId>("layout", DEFAULT_TRACKER_LAYOUT, isTrackerLayoutId);
  return (
    <>
      <TrackerMap key={`${theme}-${layout}`} adventEnabled={false} locale={locale} routeSource={SOURCE} theme={theme} layout={layout} />
      <div className={`tt-root tt-${theme}`}>
        <DemoControls nodes={nodes} choices={{ theme, onTheme: setTheme, layout, onLayout: setLayout }} />
      </div>
    </>
  );
}
