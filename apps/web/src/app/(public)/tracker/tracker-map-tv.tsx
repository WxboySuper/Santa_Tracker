import { useContext, useEffect, useMemo, useRef, useState } from "react";
import type { createTranslator } from "@santa-tracker/localization";
import type { ChosenPlace } from "@/lib/tracker-arrival";
import { validateStoredPlace } from "@/lib/tracker-place";
import type { RouteNode } from "@/lib/locations";
import type { SantaPosition } from "@/lib/tracker-position";
import { deriveTvDashboard } from "@/lib/tracker-tv";
import { HERE_MS, useArrivalEstimate } from "@/lib/use-arrival-estimate";
import { useTrackerNow } from "@/lib/use-tracker-now";
import { KilledFeaturesContext } from "@/lib/use-runtime-controls";
import { routeNodesToContractRoute } from "@/lib/route-bridge";
import { PresentsCounter } from "./tracker-presents";
import { ArrivalNoticeCard, playArrivalNoticeChime, useArrivalChimes } from "./tracker-map-immersive";

type Translator = ReturnType<typeof createTranslator>;
type WakeLockSentinel = { release: () => Promise<void>; released: boolean; addEventListener: (type: "release", listener: () => void) => void };
type WakeLockNavigator = Navigator & { wakeLock?: { request: (type: "screen") => Promise<WakeLockSentinel> } };
type ArrivalDisplayInput = { place: ChosenPlace; arrival: Date | null; routeComplete: boolean; now: Date; locale: string; translator: Translator };

/** Renders the read-only route dashboard and keeps the display awake when supported. */
export function TvTrackerDashboard({ locale, nodes, position, translator }: { locale: string; nodes: RouteNode[]; position: SantaPosition | null; translator: Translator }) {
  const now = useTrackerNow();
  const [place, setPlace] = useState<ChosenPlace | null>(null);
  const { chimes, setChimes, audible } = useArrivalChimes();
  const [arrivalNotice, setArrivalNotice] = useState<RouteNode | null>(null);
  const previousStop = useRef<number | null>(null);
  const wakeLock = useRef<WakeLockSentinel | null>(null);
  const visitorArrival = useArrivalEstimate(place, nodes, now)?.at ?? null;
  const dashboard = useMemo(() => deriveTvDashboard({
    nodes,
    currentIndex: position?.journey.currentIndex ?? null,
    progress: position?.journey.progress ?? 0,
    now,
    locale,
  }), [locale, nodes, now, position]);

  // The same schedule-filtered stops the map pill and the text view count from, so every surface shows one number.
  const timedNodes = useMemo(() => routeNodesToContractRoute(nodes).timedNodes, [nodes]);
  useEffect(() => readSavedPlace(nodes, setPlace), [nodes]);
  useEffect(() => showArrivalOnStopChange(position?.journey.currentIndex ?? null, previousStop, nodes, setArrivalNotice), [nodes, position]);
  useEffect(() => clearArrivalCard(arrivalNotice, audible.current, setArrivalNotice), [arrivalNotice, audible]);
  useEffect(() => keepScreenAwake(wakeLock), []);

  return <section className="tracker-tv-panel" aria-label={translator.t("tracker.tvPanel")}>
    <TvDashboardHeader current={dashboard.current?.location.name} localTime={dashboard.santaLocalTime} translator={translator} />
    <TvProgress progress={dashboard.progressPercent} translator={translator} />
    <PresentsCounter nodes={timedNodes} translator={translator} locale={locale} variant="tv" />
    <TvNextStops stops={dashboard.nextStops} complete={dashboard.routeComplete} translator={translator} />
    <TvVisitorEstimate place={place} arrival={visitorArrival} routeComplete={dashboard.routeComplete} now={now} locale={locale} translator={translator} />
    <TvAudioToggle chimes={chimes} toggle={() => setChimes(value => !value)} translator={translator} />
    <TvArrivalNotice node={arrivalNotice} translator={translator} />
  </section>;
}

/** Tv dashboard header component. */
function TvDashboardHeader({ current, localTime, translator }: { current?: string; localTime: string; translator: Translator }) {
  const name = current ?? translator.t("tracker.notStarted");
  return <div className="tracker-tv-topline">
    <div>
      <p className="tracker-tv-eyebrow">{translator.t("tracker.current")}</p>
      <h1 className="tracker-tv-current">{name}</h1>
    </div>
    <div className="tracker-tv-clock" aria-live="off">
      <p className="tracker-tv-eyebrow">{translator.t("tracker.localTime")}</p>
      <p className="tracker-tv-clock-time">{localTime}</p>
    </div>
  </div>;
}

/** Tv progress component. */
function TvProgress({ progress, translator }: { progress: number; translator: Translator }) {
  return <div className="tracker-tv-progress" aria-label={`${translator.t("tracker.progress")}: ${progress}%`}>
    <div className="tracker-tv-progress-label"><span>{translator.t("tracker.progress")}</span><span>{progress}%</span></div>
    <div className="tracker-tv-progress-track" aria-hidden="true"><div className="tracker-tv-progress-value" style={{ width: `${progress}%` }} /></div>
  </div>;
}

/** Tv next stops component. */
function TvNextStops({ stops, complete, translator }: { stops: ReturnType<typeof deriveTvDashboard>["nextStops"]; complete: boolean; translator: Translator }) {
  if (!stops.length) return <section className="tracker-tv-stops"><h2>{translator.t("tracker.next")}</h2><p className="tracker-tv-muted">{translator.t(complete ? "tracker.complete" : "tracker.nextWaiting")}</p></section>;
  return <section className="tracker-tv-stops">
    <h2>{translator.t("tracker.next")}</h2>
    <ol>{stops.map(stop => <li key={stop.id}>
      <span className="tracker-tv-stop-name" title={stop.name} aria-label={stop.name}>{stop.name}</span>
      <time className="tracker-tv-stop-time" dateTime={stop.arrival?.toISOString()}>{stop.localArrival}</time>
    </li>)}</ol>
  </section>;
}

/** Tv visitor estimate component. */
function TvVisitorEstimate({ place, arrival, routeComplete, now, locale, translator }: Omit<ArrivalDisplayInput, "place"> & { place: ChosenPlace | null }) {
  if (!place) return <section className="tracker-tv-visitor" aria-live="polite"><h2>{translator.t("tracker.findMe")}</h2><p className="tracker-tv-muted">{translator.t("tracker.tvFindMeHint")}</p></section>;
  return <section className="tracker-tv-visitor" aria-live="polite">
    <h2>{translator.t("tracker.findMe")}</h2>
    <p>{place.name}: {formatVisitorArrival({ place, arrival, routeComplete, now, locale, translator })}</p>
  </section>;
}

/** Tv audio toggle component. */
function TvAudioToggle({ chimes, toggle, translator }: { chimes: boolean; toggle: () => void; translator: Translator }) {
  const label = translator.t(chimes ? "tracker.audioOn" : "tracker.audioOff");
  if (useContext(KilledFeaturesContext).soundscape) return null;
  return <button className="tracker-tv-audio" type="button" onClick={toggle} aria-pressed={chimes}>{label}</button>;
}

/** Tv arrival notice component. */
function TvArrivalNotice({ node, translator }: { node: RouteNode | null; translator: Translator }) {
  if (!node) return null;
  return <ArrivalNoticeCard node={node} translator={translator} large />;
}

/** Read saved place (local helper). */
function readSavedPlace(nodes: RouteNode[], save: (place: ChosenPlace | null) => void): () => void {
  if (!nodes.length) return () => undefined;
  try {
    const saved = window.localStorage.getItem("tracker:place");
    save(saved ? validateStoredPlace(JSON.parse(saved), nodes) : null);
  } catch {
    save(null);
  }
  return () => undefined;
}

/** Show arrival on stop change (local helper). */
function showArrivalOnStopChange(current: number | null, previous: { current: number | null }, nodes: RouteNode[], show: (node: RouteNode | null) => void): void {
  if (hasPreviousStopChanged(current, previous.current)) show(nodes[current] ?? null);
  previous.current = current;
}

/** Whether previous stop changed. */
function hasPreviousStopChanged(current: number | null, previous: number | null): current is number {
  if (current === null) return false;
  if (previous === null) return false;
  return current !== previous;
}

/** Clears the arrival card. */
function clearArrivalCard(node: RouteNode | null, chimes: boolean, clear: (node: RouteNode | null) => void): () => void {
  if (!node) return () => undefined;
  playArrivalNoticeChime(chimes);
  const timeout = window.setTimeout(() => clear(null), 6500);
  return () => { window.clearTimeout(timeout); };
}

/** Keep screen awake (local helper). */
function keepScreenAwake(lock: { current: WakeLockSentinel | null }): () => void {
  const state: WakeLockRequestState = { lock, mounted: true, requestPending: false, retryRequested: false };
  /** Local helper `request` for this module. */
  const request = () => requestWakeLock(state);
  /** Local helper `release` for this module. */
  const release = () => {
    const active = state.lock.current;
    state.lock.current = null;
    releaseSentinel(active);
  };
  /** Handler for visibility change. */
  const onVisibilityChange = () => {
    release();
    if (document.visibilityState === "visible") request().catch(() => undefined);
  };
  /** Handler for gesture. */
  const onGesture = () => { request().catch(() => undefined); };
  request().catch(() => undefined);
  window.addEventListener("pointerdown", onGesture, { passive: true });
  window.addEventListener("keydown", onGesture);
  document.addEventListener("visibilitychange", onVisibilityChange);
  return () => {
    state.mounted = false;
    window.removeEventListener("pointerdown", onGesture);
    window.removeEventListener("keydown", onGesture);
    document.removeEventListener("visibilitychange", onVisibilityChange);
    release();
  };
}

interface WakeLockRequestState {
  lock: { current: WakeLockSentinel | null };
  mounted: boolean;
  requestPending: boolean;
  retryRequested: boolean;
}

/** Request wake lock (local helper). */
async function requestWakeLock(state: WakeLockRequestState): Promise<void> {
  if (!canRequestWakeLock(state)) return;
  const wakeLock = (navigator as WakeLockNavigator).wakeLock;
  if (!wakeLock) return;
  state.requestPending = true;
  try {
    const sentinel = await wakeLock.request("screen");
    if (shouldReleaseReturnedLock(state)) releaseSentinel(sentinel);
    else holdSentinel(state, sentinel);
  } catch { /* Wake Lock is optional. */ }
  finally { finishWakeLockRequest(state); }
}

/** Keeps the sentinel, and forgets it when the browser revokes it so the next gesture can re-acquire. */
function holdSentinel(state: WakeLockRequestState, sentinel: WakeLockSentinel): void {
  state.lock.current = sentinel;
  sentinel.addEventListener("release", () => {
    if (state.lock.current === sentinel) state.lock.current = null;
  });
}

/** Whether request wake lock. */
function canRequestWakeLock(state: WakeLockRequestState): boolean {
  if (!state.mounted) return false;
  if (document.visibilityState !== "visible") return false;
  if (state.lock.current) return false;
  if (!state.requestPending) return true;
  state.retryRequested = true;
  return false;
}

/** Whether release returned lock. */
function shouldReleaseReturnedLock(state: WakeLockRequestState): boolean {
  if (!state.mounted) return true;
  return document.visibilityState !== "visible";
}

/** Finish wake lock request (local helper). */
function finishWakeLockRequest(state: WakeLockRequestState): void {
  const retryRequested = state.retryRequested;
  state.requestPending = false;
  state.retryRequested = false;
  if (retryRequested) requestWakeLock(state).catch(() => undefined);
}

/** Release sentinel (local helper). */
function releaseSentinel(sentinel: WakeLockSentinel | null): void {
  if (sentinel && !sentinel.released) sentinel.release().catch(() => undefined);
}

/** Formats the visitor arrival. */
function formatVisitorArrival({ place, arrival, routeComplete, now, locale, translator }: ArrivalDisplayInput): string {
  if (!arrival) return translator.t(routeComplete ? "tracker.complete" : "tracker.nextWaiting");
  const since = now.getTime() - arrival.getTime();
  if (since >= 0 && since <= HERE_MS) return translator.t("tracker.hesHereTitle");
  const key = since > 0 ? "tracker.santaCame" : "tracker.arrivalEstimate";
  try {
    return translator.t(key, { time: arrival.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit", ...(place.timezone ? { timeZone: place.timezone } : {}) }) });
  } catch {
    return translator.t(key, { time: arrival.toLocaleTimeString(locale, { hour: "numeric", minute: "2-digit" }) });
  }
}
