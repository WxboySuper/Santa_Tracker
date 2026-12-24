"use client";

import { useCallback, useEffect, useMemo, useReducer, useRef, useState, type Dispatch } from "react";
import "ol/ol.css";
import { createTranslator } from "@santa-tracker/localization";
import { routeNodesToContractRoute } from "@/lib/route-bridge";
import { mapModeReducer, type TrackerMapAdapter } from "@/lib/tracker-map-adapter";
import { useMapAdapter, type MapEvent, type MapMode } from "./tracker-map-hooks";
import { useTrackerViewMode } from "@/lib/tracker-view-mode";
import { concealAhead } from "@/lib/tracker-conceal";
import { useRouteNodes, useSantaPosition } from "./tracker-map-data-hooks";
import { TrackerMapView } from "./tracker-map-view";
import type { RuntimeControls } from "@/lib/runtime-controls";
import { KilledFeaturesContext, useRuntimeControls } from "@/lib/use-runtime-controls";
import { DEFAULT_TRACKER_LAYOUT, type TrackerLayoutId } from "@/lib/tracker-layout";
import { DEFAULT_TRACKER_THEME, setActiveTrackerTheme, themeFontsHref, trackerTheme, type TrackerThemeId } from "@/lib/tracker-theme";

interface TrackerMapProps { adventEnabled: boolean; locale: string; routeSource?: string; theme?: TrackerThemeId; layout?: TrackerLayoutId; initialControls?: RuntimeControls }
interface TvModeContext {
  session: { current: { mode: MapMode; following: boolean } | null };
  mode: MapMode;
  following: boolean;
  setFollowing: (value: boolean) => void;
  dispatch: Dispatch<MapEvent>;
  adapter: { current: TrackerMapAdapter | null };
}

function syncTvMode(context: TvModeContext, viewMode: string, dispatch: Dispatch<MapEvent>): void {
  if (viewMode === "tv") {
    if (enterTvMode(context)) dispatch("showMap");
    return;
  }
  restoreTrackerMode(context);
}

function usesGlobe(layout: TrackerLayoutId, globeFailed: boolean, viewMode: string): boolean {
  return layout === "globe" && !globeFailed && viewMode !== "tv";
}

function visibleLayout(layout: TrackerLayoutId, globe: boolean): TrackerLayoutId {
  return layout === "globe" && !globe ? "card" : layout;
}

export default function TrackerMap({ adventEnabled, locale, routeSource, theme = DEFAULT_TRACKER_THEME, layout = DEFAULT_TRACKER_LAYOUT, initialControls }: TrackerMapProps) {
  // The map adapter reads the active theme when it mounts; the page remounts TrackerMap to change theme.
  setActiveTrackerTheme(theme);
  const translator = useMemo(() => createTranslator({ locale }), [locale]);
  const element = useRef<HTMLDivElement>(null);
  const adapter = useRef<TrackerMapAdapter | null>(null);
  const [mode, dispatch] = useReducer(mapModeReducer, "vector");
  const [nodes, status] = useRouteNodes(translator, routeSource);
  const position = useSantaPosition(nodes);
  const [following, setFollowing] = useState(true);
  const tvSession = useRef<{ mode: MapMode; following: boolean } | null>(null);
  const { viewMode: chosenViewMode, toggleImmersive, toggleTv } = useTrackerViewMode();
  // Emergency switches override the visitor's choices without forgetting them, so lifting one restores the view.
  const { noMap, simplifiedTracker: simplified, killedFeatures } = useRuntimeControls(initialControls, !routeSource);
  const viewMode = simplified ? "standard" : chosenViewMode;
  const shownMode: MapMode = noMap ? "text" : mode;
  const [globeFailed, setGlobeFailed] = useState(false);
  const onGlobeUnavailable = useCallback(() => setGlobeFailed(true), []);
  // The globe replaces the flat map (not in TV mode, and not if WebGL is unavailable, when the single card is used).
  const canExplore = !noMap && !simplified && usesGlobe(layout, globeFailed, viewMode);
  // Exploring swaps the globe for the flat map, which has borders, place names, drag and zoom.
  const [exploring, setExploring] = useState(false);
  const globe = canExplore && !exploring;
  const toggleExplore = useCallback(() => { setExploring(value => !value); setFollowing(true); }, []);
  const shownLayout = simplified ? "card" : visibleLayout(layout, globe);
  useEffect(() => {
    const context = { session: tvSession, mode, following, setFollowing, dispatch, adapter };
    syncTvMode(context, viewMode, dispatch);
  }, [adapter, dispatch, following, mode, viewMode]);
  const stopFollowing = useCallback(() => setFollowing(false), []);
  const currentIndex = position?.journey.currentIndex;
  // Everything drawn or named comes from this copy; only the position maths above sees the whole route.
  const reached = currentIndex ?? -1;
  const surprise = translator.t("tracker.surprise");
  const shownNodes = useMemo(() => concealAhead(nodes, routeNodesToContractRoute(nodes).timedNodes, reached, surprise), [nodes, reached, surprise]);
  // While the globe is up the flat map adapter stays idle ("text" means no interactive map to mount).
  useMapAdapter({ mode: globe ? "text" : shownMode, element, nodes: shownNodes, position, dispatch, stopFollowing, adapter });
  const timedNodes = routeNodesToContractRoute(shownNodes).timedNodes;
  const current = currentIndex == null ? undefined : timedNodes[currentIndex];
  return <div className={`tt-root tt-${theme} tl-layout-${shownLayout}`}>
    <link rel="stylesheet" href={themeFontsHref(trackerTheme(theme))} precedence="default" />
    <KilledFeaturesContext.Provider value={killedFeatures}>
    <TrackerMapView
    theme={theme}
    layout={shownLayout}
    globe={globe}
    explore={canExplore ? { exploring, toggle: toggleExplore } : undefined}
    onGlobeUnavailable={onGlobeUnavailable}
    adventEnabled={adventEnabled}
    locale={locale}
    translator={translator}
    element={element}
    adapter={adapter}
    mode={shownMode}
    noMap={noMap}
    simplified={simplified}
    dispatch={dispatch}
    nodes={shownNodes}
    position={position}
    current={current}
    status={status}
    following={following}
    setFollowing={setFollowing}
    viewMode={viewMode}
    toggleImmersive={toggleImmersive}
    toggleTv={toggleTv}
  />
    </KilledFeaturesContext.Provider>
  </div>;
}

function enterTvMode({ session, mode, following, setFollowing, adapter }: TvModeContext): boolean {
  if (session.current) return false;
  session.current = { mode, following };
  setFollowing(true);
  adapter.current?.follow();
  return mode === "text";
}

function restoreTrackerMode({ session, mode, setFollowing, dispatch, adapter }: TvModeContext): void {
  const previous = session.current;
  if (!previous) return;
  session.current = null;
  // Only undo the map we forced for a text-mode visitor; a map that degraded during TV stays as it is.
  if (previous.mode === "text" && mode !== "text") dispatch(modeEvent(previous.mode));
  setFollowing(previous.following);
  restoreMapFollowing(previous.following, adapter);
}

function modeEvent(mode: MapMode): MapEvent {
  if (mode === "text") return "showText";
  if (mode === "raster") return "showRaster";
  return "showMap";
}

function restoreMapFollowing(following: boolean, adapter: { current: TrackerMapAdapter | null }): void {
  if (following) {
    adapter.current?.follow();
    return;
  }
  adapter.current?.stopFollowing();
}
