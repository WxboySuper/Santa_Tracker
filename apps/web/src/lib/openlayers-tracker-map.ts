import Map from "ol/Map.js";
import View from "ol/View.js";
import Feature from "ol/Feature.js";
import LineString from "ol/geom/LineString.js";
import Point from "ol/geom/Point.js";
import TileLayer from "ol/layer/Tile.js";
import VectorLayer from "ol/layer/Vector.js";
import OSM from "ol/source/OSM.js";
import VectorSource from "ol/source/Vector.js";
import { fromLonLat } from "ol/proj.js";
import { Fill, Stroke, Style, Text } from "ol/style.js";
import { apply } from "ol-mapbox-style";
import type { RouteNode } from "./locations";
import type { SantaPosition } from "./tracker-position";
import type { TrackerMapAdapter } from "./tracker-map-adapter";
import { routeNodesToContractRoute } from "./route-bridge";
import { applyInitialCamera, bearingBetween, hasValidMapExtent, positionToView, splitGreatCircle } from "./tracker-map-geometry";
import { isMapInteractionKey, STOP_SELECT_EVENT } from "./tracker-map-adapter";
import { createPolarCapLayer, POLE_COORD, VIEW_EXTENT } from "./tracker-polar-cap";
import { styleDeadline } from "./tracker-map-timeout";
import { prefersLowPerformance } from "./device-capability";
import type { TrackerArt } from "../components/tracker-3d/tracker-art";
import { themedMapStyle, type MapStyleJson } from "./themed-map-style";
import { enlargeForTv, type TvScale } from "./tracker-tv-scale";
import { headingWest } from "./tracker-sleigh-icon";
import { activeTrackerTheme, type MapPalette, type TrackerTheme } from "./tracker-theme";
import { themeMapStyles, type ThemeMapStyles } from "./tracker-theme-styles";

const STYLE_URL = "https://tiles.openfreemap.org/styles/liberty";
const VECTOR_TIMEOUT_MS = 6000;
const TILE_ERROR_LIMIT = 4;
const FOLLOW_ZOOM = 5;
const TV_FOLLOW_ZOOM = 5.5;

function drawLeg(source: VectorSource, from: { lat: number; lng: number }, to: { lat: number; lng: number }, style: Style | Style[]): void {
  for (const piece of splitGreatCircle(from, to)) {
    const line = new Feature(new LineString(piece.map(point => fromLonLat(positionToView(point)))));
    line.setStyle(style);
    source.addFeature(line);
  }
}

async function fetchThemedStyle(signal: AbortSignal, palette: MapPalette): Promise<MapStyleJson> {
  const response = await fetch(STYLE_URL, { signal });
  if (!response.ok) throw new Error(`Map style request failed: ${response.status}`);
  return themedMapStyle(await response.json() as MapStyleJson, palette);
}

export class StyleLoadError extends Error {
  override readonly name = "StyleLoadError";
}

export class OpenLayersTrackerMap implements TrackerMapAdapter {
  private map?: Map;
  private route = new VectorSource();
  private activeLeg = new VectorSource();
  private marker = new VectorSource();
  private stops = new VectorSource();
  private names = new VectorSource();
  private zoomed = false;
  private nodes: RouteNode[] = [];
  private position?: SantaPosition;
  private following = true;
  private disposed = false;
  private cleanupInput?: () => void;
  private cancelStyle?: () => void;
  private art?: TrackerArt;
  private tv?: TvScale;
  private readonly theme: TrackerTheme = activeTrackerTheme();
  private readonly styles: ThemeMapStyles = themeMapStyles(this.theme);

  constructor(
    private mode: "vector" | "raster",
    private onFailure: () => void,
    private onStopFollowing: () => void,
    private timeoutMs = VECTOR_TIMEOUT_MS,
  ) {}

  async mount(element: HTMLElement): Promise<void> {
    if (this.disposed) return;
    const map = this.createMap(element);
    this.map = map;
    this.bindInput(element);
    this.bindStopSelect(map, element);
    if (this.mode === "vector") {
      try { await this.loadVector(map); }
      catch (error) {
        if (this.disposed) return;
        throw new StyleLoadError("Vector style failed", { cause: error });
      }
    }
    else this.loadRaster(map);
    if (this.disposed) return;
    map.addLayer(createPolarCapLayer());
    map.addLayer(new VectorLayer({ source: this.route }));
    map.addLayer(new VectorLayer({ source: this.activeLeg }));
    map.addLayer(new VectorLayer({ source: this.stops }));
    map.addLayer(new VectorLayer({ source: this.names, declutter: true }));
    map.addLayer(new VectorLayer({ source: this.marker }));
    this.drawRoute();
    this.drawMarker();
    this.mountArt(map).catch(() => undefined);
    applyInitialCamera(Boolean(this.position), {
      centerOnSanta: () => this.centerSanta(),
      fitRoute: () => this.fitToRoute(),
    });
  }

  private createMap(element: HTMLElement): Map {
    this.tv = enlargeForTv(element, ratio => this.map?.setPixelRatio(ratio));
    return new Map({ target: element, pixelRatio: this.tv?.pixelRatio, view: new View({ center: fromLonLat([0, 20]), zoom: 2, extent: VIEW_EXTENT }) });
  }

  /** The 3D pole and sleigh are an enhancement; the plain marker stays if they cannot load. */
  private async mountArt(map: Map): Promise<void> {
    if (prefersLowPerformance()) return; // Constrained device or data saver: keep the plain marker.
    try {
      const { TrackerArt } = await import("../components/tracker-3d/tracker-art");
      if (this.disposed) return;
      const art = new TrackerArt(map);
      art.mount();
      this.art = art;
      this.drawMarker();
    } catch {
      // Keep the plain marker.
    }
  }

  private async loadVector(map: Map): Promise<void> {
    const deadline = styleDeadline(this.timeoutMs);
    const controller = new AbortController();
    this.cancelStyle = () => {
      controller.abort();
      deadline.cancel();
    };
    try {
      const load = fetchThemedStyle(controller.signal, this.theme.map).then(style => apply(map, style as unknown as object, { transformRequest: url => new Request(url, { signal: controller.signal }) }));
      await Promise.race([load, deadline.promise]);
    } catch (error) {
      controller.abort();
      throw error;
    } finally {
      deadline.clear();
      this.cancelStyle = undefined;
    }
  }

  private loadRaster(map: Map): void {
    const source = new OSM({ url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png" });
    let errors = 0;
    source.on("tileloaderror", () => {
      errors++;
      if (errors === TILE_ERROR_LIMIT) this.onFailure();
    });
    map.addLayer(new TileLayer({ source }));
  }

  /** A tap on a visited stop asks the page to show its card. */
  private bindStopSelect(map: Map, element: HTMLElement): void {
    map.on("singleclick", event => {
      const [hit] = map.getFeaturesAtPixel(event.pixel, { hitTolerance: 12, layerFilter: layer => layer.getSource() === this.stops });
      element.dispatchEvent(new CustomEvent(STOP_SELECT_EVENT, { bubbles: true, detail: hit?.get("stopId") ?? null }));
    });
  }

  private bindInput(element: HTMLElement): void {
    const stop = () => { this.stopFollowing(); this.onStopFollowing(); };
    const stopForMapKey = (event: KeyboardEvent) => {
      if (!isMapInteractionKey(event.key)) return;
      stop();
    };
    element.addEventListener("pointerdown", stop);
    element.addEventListener("wheel", stop, { passive: true });
    element.addEventListener("keydown", stopForMapKey);
    this.cleanupInput = () => {
      element.removeEventListener("pointerdown", stop);
      element.removeEventListener("wheel", stop);
      element.removeEventListener("keydown", stopForMapKey);
    };
  }

  setRoute(nodes: RouteNode[]): void {
    this.nodes = routeNodesToContractRoute(nodes).timedNodes;
    this.drawRoute();
    this.drawActiveLeg();
    if (!this.position) this.fitToRoute();
  }

  setSantaPosition(position: SantaPosition): void {
    const previousIndex = this.position?.journey.currentIndex;
    this.position = position;
    if (previousIndex !== position.journey.currentIndex) this.drawRoute();
    this.drawActiveLeg();
    this.drawMarker();
    if (this.following) this.centerSanta();
  }

  /** Only what Santa has already flown; nothing ahead is drawn. */
  private drawRoute(): void {
    this.route.clear();
    this.drawStops();
    const reached = this.position?.journey.currentIndex ?? -1;
    for (let index = 1; index <= reached; index++) {
      const previous = this.nodes[index - 1];
      const node = this.nodes[index];
      if (previous && node) drawLeg(this.route, previous.location, node.location, this.styles.flown);
    }
  }

  private drawStops(): void {
    this.stops.clear();
    this.names.clear();
    const reached = this.position?.journey.currentIndex ?? -1;
    // Newest first, so that when names collide the latest stop keeps its label.
    for (let index = reached; index >= 0; index--) {
      const node = this.nodes[index];
      if (node?.type !== "DELIVERY") continue;
      const point = new Point(fromLonLat(positionToView(node.location)));
      const dot = new Feature(point);
      dot.setStyle(this.styles.stopDone);
      dot.set("stopId", node.id);
      this.stops.addFeature(dot);
      const name = new Feature(point);
      name.setStyle(new Style({ text: new Text({ text: node.location.name, font: "600 12px system-ui, sans-serif", offsetY: -12, fill: new Fill({ color: this.theme.trail.stopDone }), stroke: new Stroke({ color: this.theme.map.water, width: 3 }) }) }));
      this.names.addFeature(name);
    }
  }

  private drawActiveLeg(): void {
    this.activeLeg.clear();
    const index = this.position?.journey.currentIndex;
    if (index == null || !this.position) return;
    const from = this.nodes[index];
    if (!from || !this.nodes[index + 1]) return;
    drawLeg(this.activeLeg, from.location, this.position, this.styles.flown);
  }

  private drawMarker(): void {
    this.marker.clear();
    if (!this.position) return;
    const index = this.position.journey.currentIndex;
    const next = index == null ? undefined : this.nodes[index + 1];
    const west = next ? headingWest(bearingBetween(this.position, next.location)) : false;
    const marker = new Feature(new Point(fromLonLat(positionToView(this.position))));
    marker.setStyle(this.styles.marker(west));
    this.marker.addFeature(marker);
  }

  private centerSanta(): void {
    if (!this.position) return;
    const view = this.map?.getView();
    view?.setCenter(fromLonLat(positionToView(this.position)));
    // Zoom in once when following starts; after that the zoom is the visitor's.
    if (!view || this.zoomed) return;
    this.zoomed = true;
    view.setZoom(this.tv ? TV_FOLLOW_ZOOM : FOLLOW_ZOOM);
  }

  /** Flies up to the North Pole station, which sits beyond the northern edge of the projected world. */
  visitPole(): void {
    this.stopFollowing();
    const map = this.map;
    if (!map) return;
    const view = map.getView();
    const zoom = 3.6;
    const [x, y] = POLE_COORD;
    const dropPx = (map.getSize()?.[1] ?? 800) * 0.12;
    const reduced = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    view.animate({ center: [x ?? 0, (y ?? 0) + dropPx * view.getResolutionForZoom(zoom)], zoom, duration: reduced ? 0 : 1400 });
  }

  follow(): void { this.following = true; this.zoomed = false; this.centerSanta(); }
  stopFollowing(): void { this.following = false; }
  fitToRoute(): void {
    const extent = this.route.getExtent();
    if (!extent) return;
    if (!hasValidMapExtent(extent)) return;
    this.map?.getView().fit(extent, { padding: [32, 32, 32, 32] });
  }
  destroy(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.art?.dispose();
    this.cancelStyle?.();
    this.cleanupInput?.();
    this.tv?.dispose();
    this.map?.setTarget();
    this.map?.dispose();
    this.map = undefined;
    this.art = undefined;
    this.cleanupInput = undefined;
    this.cancelStyle = undefined;
  }
}
