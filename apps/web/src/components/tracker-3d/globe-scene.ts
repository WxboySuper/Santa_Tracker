import { AdditiveBlending, AmbientLight, BufferAttribute, BufferGeometry, CanvasTexture, DirectionalLight, Group, LineBasicMaterial, LineSegments, MathUtils, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, Points, PointsMaterial, SRGBColorSpace, Scene, SphereGeometry, Spherical, Sprite, SpriteMaterial, TextureLoader, Vector3, WebGLRenderer } from 'three';
import { canCreateWebGLContext } from './webgl-support';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { interpolateGreatCircle } from '@santa-tracker/route-engine';
import type { RouteNode } from '../../lib/locations';
import type { SantaPosition } from '../../lib/tracker-position';
import type { TrackerTheme } from '../../lib/tracker-theme';
import { bearingBetween } from '../../lib/tracker-map-geometry';
import { headingWest, sleighImage } from '../../lib/tracker-sleigh-icon';
import { stepInset, viewOffsetFor } from './globe-inset';

type LatLng = { lat: number; lng: number };

const LAND_URL = 'https://cdn.jsdelivr.net/npm/world-atlas@2.0.2/land-110m.json';
const TEXTURE_WIDTH = 2048;
const TEXTURE_HEIGHT = 1024;
const FOLLOW_DISTANCE = 2.35;

/** Unit-sphere direction for a latitude and longitude, matching SphereGeometry's texture layout. */
export function toVector({ lat, lng }: LatLng, radius = 1): Vector3 {
  const phi = (lat * Math.PI) / 180;
  const lambda = (lng * Math.PI) / 180;
  return new Vector3(Math.cos(phi) * Math.cos(lambda), Math.sin(phi), -Math.cos(phi) * Math.sin(lambda)).multiplyScalar(radius);
}

/** The point on Earth directly under the sun at a given instant (declination is about -23.4° at Christmas). */
export function subsolarPoint(at: Date): LatLng {
  const dayOfYear = Math.floor((Date.UTC(at.getUTCFullYear(), at.getUTCMonth(), at.getUTCDate()) - Date.UTC(at.getUTCFullYear(), 0, 0)) / 86_400_000);
  const declination = -23.44 * Math.cos(((360 / 365) * (dayOfYear + 10) * Math.PI) / 180);
  const hours = at.getUTCHours() + at.getUTCMinutes() / 60 + at.getUTCSeconds() / 3600;
  return { lat: declination, lng: -(hours - 12) * 15 };
}

type Topology = { transform: { scale: [number, number]; translate: [number, number] }; arcs: [number, number][][]; objects: { land: { geometries: { type: string; arcs: number[][] | number[][][] }[] } } };

/** Decode arcs (local helper). */
function decodeArcs(topology: Topology): [number, number][][] {
  const [sx, sy] = topology.transform.scale;
  const [tx, ty] = topology.transform.translate;
  return topology.arcs.map(arc => {
    let posX = 0;
    let posY = 0;
    return arc.map(([dx, dy]) => {
      posX += dx;
      posY += dy;
      return [posX * sx + tx, posY * sy + ty] as [number, number];
    });
  });
}

/** Land rings (local helper). */
function landRings(topology: Topology): [number, number][][] {
  const arcs = decodeArcs(topology);
  /** Arc at (local helper). */
  const arcAt = (index: number) => (index < 0 ? [...(arcs[~index] ?? [])].reverse() : arcs[index] ?? []);
  const rings: [number, number][][] = [];
  for (const geometry of topology.objects.land.geometries) {
    const polygons = (geometry.type === 'Polygon' ? [geometry.arcs] : geometry.arcs) as number[][][];
    for (const polygon of polygons) {
      for (const ring of polygon) rings.push(ring.flatMap((index, i) => (i ? arcAt(index).slice(1) : arcAt(index))));
    }
  }
  return rings;
}

/** Paints the globe texture: water, land, and a faint graticule, in the theme's map colours. */
function paintTexture(theme: TrackerTheme, rings: [number, number][][] | null): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = TEXTURE_WIDTH;
  canvas.height = TEXTURE_HEIGHT;
  const context = canvas.getContext('2d');
  if (!context) return canvas;
  context.fillStyle = theme.map.water;
  context.fillRect(0, 0, TEXTURE_WIDTH, TEXTURE_HEIGHT);
  /** Maps a longitude to a texture x coordinate. */
  const lngToX = (lng: number) => ((lng + 180) / 360) * TEXTURE_WIDTH;
  /** Maps a latitude to a texture y coordinate. */
  const latToY = (lat: number) => ((90 - lat) / 180) * TEXTURE_HEIGHT;
  context.strokeStyle = theme.map.border;
  context.globalAlpha = 0.18;
  context.lineWidth = 1;
  for (let lng = -180; lng <= 180; lng += 30) { context.beginPath(); context.moveTo(lngToX(lng), 0); context.lineTo(lngToX(lng), TEXTURE_HEIGHT); context.stroke(); }
  for (let lat = -60; lat <= 60; lat += 30) { context.beginPath(); context.moveTo(0, latToY(lat)); context.lineTo(TEXTURE_WIDTH, latToY(lat)); context.stroke(); }
  context.globalAlpha = 1;
  if (!rings) return canvas;
  context.beginPath();
  for (const ring of rings) {
    ring.forEach(([lng, lat], i) => (i ? context.lineTo(lngToX(lng), latToY(lat)) : context.moveTo(lngToX(lng), latToY(lat))));
    context.closePath();
  }
  context.fillStyle = theme.map.land;
  context.fill('evenodd');
  context.strokeStyle = theme.map.border;
  context.globalAlpha = Math.min(1, theme.map.borderOpacity + 0.2);
  context.lineWidth = 1.2;
  context.stroke();
  context.globalAlpha = 1;
  return canvas;
}

/** Glow texture (local helper). */
function glowTexture(color: string): CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d');
  if (context) {
    const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, color);
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    context.fillStyle = gradient;
    context.fillRect(0, 0, 128, 128);
  }
  return new CanvasTexture(canvas);
}

/** Star field (local helper). */
function starField(): Points {
  const positions = new Float32Array(1800 * 3);
  for (let i = 0; i < 1800; i++) {
    const direction = new Vector3().randomDirection().multiplyScalar(40 + Math.random() * 20);
    positions.set([direction.x, direction.y, direction.z], i * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  return new Points(geometry, new PointsMaterial({ color: 0xdfe8ff, size: 0.08, sizeAttenuation: true, transparent: true, opacity: 0.8 }));
}

/** Arc points (local helper). */
function arcPoints(from: LatLng, to: LatLng, radius: number): Vector3[] {
  const steps = 24;
  return Array.from({ length: steps + 1 }, (_, i) => toVector(interpolateGreatCircle(from, to, i / steps), radius));
}

/** How often Santa's canvas position is written to the page, so the render loop does not touch the DOM every frame. */
const PUBLISH_EVERY_MS = 250;

/** Where Santa is on the canvas, in CSS pixels, so tests and assistive tooling can tell whether a panel covers him. */
function publishSantaScreenPosition(canvas: HTMLCanvasElement, onCanvas: { x: number; y: number } | null): void {
  if (!onCanvas) {
    delete canvas.dataset.santaX;
    delete canvas.dataset.santaY;
    return;
  }
  const x = String(Math.round(onCanvas.x));
  const y = String(Math.round(onCanvas.y));
  if (canvas.dataset.santaX !== x) canvas.dataset.santaX = x;
  if (canvas.dataset.santaY !== y) canvas.dataset.santaY = y;
}

export interface GlobeHandle {
  setRoute(nodes: RouteNode[]): void;
  setPosition(position: SantaPosition | null, now: Date): void;
  follow(): void;
  visitPole(): void;
  /** Keyboard control: turn the globe by a step east/west and north/south, and zoom in or out (factor below 1 zooms in). */
  nudge(step: { east?: number; north?: number; zoom?: number }): void;
  /** Moves the globe's centre up so it sits in the free area above something covering this many pixels at the bottom. */
  setBottomInset(pixels: number): void;
  dispose(): void;
}

/** A three.js globe that draws the route, darkens the night side, and keeps Santa in view. */
export function createGlobe(canvas: HTMLCanvasElement, theme: TrackerTheme, onStopFollowing: () => void): GlobeHandle | null {
  if (!canCreateWebGLContext()) return null;
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1, 0.05, 200);
  camera.position.set(0, 0.6, FOLLOW_DISTANCE);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true;
  controls.enablePan = false;
  controls.minDistance = 1.35;
  controls.maxDistance = 6;
  controls.rotateSpeed = 0.5;

  scene.add(starField());
  scene.add(new AmbientLight(0xffffff, 0.55));
  const sun = new DirectionalLight(0xfff4e0, 1.1);
  scene.add(sun);

  const texture = new CanvasTexture(paintTexture(theme, null));
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 4;
  const earth = new Mesh(new SphereGeometry(1, 96, 64), new MeshLambertMaterial({ map: texture }));
  scene.add(earth);

  let disposed = false;
  fetch(LAND_URL)
    .then(response => (response.ok ? response.json() : Promise.reject(new Error(String(response.status)))))
    .then((value: unknown) => {
      const topology = value as Topology;
      if (disposed) return;
      texture.image = paintTexture(theme, landRings(topology));
      texture.needsUpdate = true;
    })
    .catch(() => undefined); // Keep the plain ocean globe; the route still reads.

  const routeGroup = new Group();
  scene.add(routeGroup);
  const flownMaterial = new LineBasicMaterial({ color: theme.trail.flown, transparent: true, opacity: 0.95 });
  const aheadMaterial = new LineBasicMaterial({ color: theme.trail.stopAheadStroke, transparent: true, opacity: 0.45 });
  const stopGeometry = new SphereGeometry(0.0045, 8, 6);
  const doneMaterial = new MeshBasicMaterial({ color: theme.trail.stopDone });
  const aheadStopMaterial = new MeshBasicMaterial({ color: theme.trail.stopAheadStroke, transparent: true, opacity: 0.7 });

  const glow = new Sprite(new SpriteMaterial({ map: glowTexture(theme.trail.flown), blending: AdditiveBlending, depthWrite: false, transparent: true }));
  glow.scale.set(0.16, 0.16, 1);
  const sleighMaterials = { east: new SpriteMaterial({ transparent: true, depthWrite: false }), west: new SpriteMaterial({ transparent: true, depthWrite: false }) };
  for (const [key, material] of Object.entries(sleighMaterials)) {
    const loader = new TextureLoader();
    loader.load(sleighImage(theme.marker, key === 'west'), loaded => {
      loaded.colorSpace = SRGBColorSpace;
      material.map = loaded;
      material.needsUpdate = true;
    });
  }
  const sleigh = new Sprite(sleighMaterials.east);
  sleigh.scale.set(0.1, 0.047, 1);
  sleigh.visible = false;
  glow.visible = false;
  scene.add(glow, sleigh);

  let nodes: RouteNode[] = [];
  let reachedIndex = -2;
  let following = true;
  let santa: Vector3 | null = null;
  /** Stop following (local helper). */
  const stopFollowing = () => {
    if (!following) return;
    following = false;
    onStopFollowing();
  };
  controls.addEventListener('start', stopFollowing);

  const activeGroup = new Group();
  scene.add(activeGroup);
  // Arcs come in 25-point runs; pairing consecutive points inside each run keeps separate legs from joining.
  const pairs = (points: Vector3[]) =>
    points.flatMap((point, i) => {
      const next = points[i + 1];
      return next && i % 25 !== 24 ? [point, next] : [];
    });
  /** Adds lines. */
  const addLines = (group: Group, points: Vector3[], material: LineBasicMaterial) => {
    const paired = pairs(points);
    if (paired.length >= 2) group.add(new LineSegments(new BufferGeometry().setFromPoints(paired), material));
  };
  /** Local helper `clear` for this module. */
  const clear = (group: Group) => {
    for (const child of [...group.children]) {
      group.remove(child);
      if (child instanceof LineSegments) (child.geometry as BufferGeometry).dispose();
    }
  };

  /** Every leg except the one Santa is flying, plus the stop dots. Redrawn only when he reaches a stop. */
  const drawStatic = (reached: number) => {
    clear(routeGroup);
    const flown: Vector3[] = [];
    const ahead: Vector3[] = [];
    nodes.forEach((node, index) => {
      const previous = nodes[index - 1];
      if (previous && index !== reached + 1) (index <= reached ? flown : ahead).push(...arcPoints(previous.location, node.location, 1.002));
      if (node.type !== 'DELIVERY') return;
      const dot = new Mesh(stopGeometry, index <= reached ? doneMaterial : aheadStopMaterial);
      dot.position.copy(toVector(node.location, 1.003));
      routeGroup.add(dot);
    });
    addLines(routeGroup, flown, flownMaterial);
    addLines(routeGroup, ahead, aheadMaterial);
  };

  /** The leg in progress, split at Santa: flown behind him, dotted ahead. Redrawn every update. */
  const drawActive = (reached: number, position: LatLng) => {
    clear(activeGroup);
    const from = nodes[reached];
    const to = nodes[reached + 1];
    if (!from || !to) return;
    addLines(activeGroup, arcPoints(from.location, position, 1.002), flownMaterial);
    addLines(activeGroup, arcPoints(position, to.location, 1.002), aheadMaterial);
  };

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let insetTarget = 0;
  let inset = 0;
  let appliedOffset = 0;
  /** Set when the canvas size changes: three.js needs the view offset set again against the new size. */
  let viewDirty = false;
  /** Santa's position on the canvas in CSS pixels, or null before he is on the globe. Uses the current camera and offset. */
  const santaOnCanvas = () => {
    const { clientWidth, clientHeight } = canvas;
    if (!santa) return null;
    if (!clientWidth || !clientHeight) return null;
    camera.updateMatrixWorld();
    const point = santa.clone().project(camera);
    // Beyond the far plane or behind the camera the perspective divide gives mirrored coordinates, so Santa is not on the canvas.
    if (point.z > 1) return null;
    return { x: ((point.x + 1) / 2) * clientWidth, y: ((1 - point.y) / 2) * clientHeight };
  };
  /** Shifts the projection so Santa, or the globe's centre when he is not followed, sits above whatever covers the bottom of the canvas. */
  const applyInset = () => {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    const onCanvas = following ? santaOnCanvas() : null;
    // Ease toward the wanted offset: it jumps when following starts or stops, and the globe must not jump under a finger.
    const wanted = viewOffsetFor(inset, clientHeight, onCanvas ? onCanvas.y + appliedOffset : null);
    const offset = stepInset(appliedOffset, wanted, reducedMotion.matches);
    if (offset === appliedOffset && !viewDirty) return;
    appliedOffset = offset;
    viewDirty = false;
    if (offset === 0) camera.clearViewOffset();
    else camera.setViewOffset(clientWidth, clientHeight, 0, offset, clientWidth, clientHeight);
    camera.updateProjectionMatrix();
  };
  /** Local helper `resize` for this module. */
  const resize = () => {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    renderer.setSize(clientWidth, clientHeight, false);
    camera.aspect = clientWidth / clientHeight;
    camera.updateProjectionMatrix();
    viewDirty = true;
    applyInset();
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  resize();

  let frame = 0;
  let lastPublish = 0;
  const target = new Vector3();
  /** Local helper `tick` for this module. */
  const tick = () => {
    frame = requestAnimationFrame(tick);
    if (following && santa) {
      const distance = camera.position.length();
      target.copy(santa).normalize().multiplyScalar(distance);
      target.y += 0.25 * (distance - 1); // Look slightly down on Santa, from the north.
      target.setLength(distance);
      // Lerping between two points on a sphere cuts the chord, so restore the distance or the camera creeps inward.
      camera.position.lerp(target, 0.06).setLength(distance);
    }
    controls.update();
    inset = stepInset(inset, insetTarget, reducedMotion.matches);
    if (inset > 0 || appliedOffset !== 0) applyInset();
    renderer.render(scene, camera);
    const stamp = performance.now();
    if (stamp - lastPublish >= PUBLISH_EVERY_MS) {
      lastPublish = stamp;
      publishSantaScreenPosition(canvas, santaOnCanvas());
    }
  };
  frame = requestAnimationFrame(tick);

  return {
    setRoute(next) {
      nodes = next;
      reachedIndex = -2;
    },
    setPosition(position, now) {
      sun.position.copy(toVector(subsolarPoint(now), 10));
      if (!position) {
        sleigh.visible = glow.visible = false;
        return;
      }
      const reached = position.journey.currentIndex ?? -1;
      if (reached !== reachedIndex) {
        reachedIndex = reached;
        drawStatic(reached);
      }
      drawActive(reached, position);
      santa = toVector(position, 1.02);
      sleigh.position.copy(santa);
      glow.position.copy(toVector(position, 1.01));
      const next = nodes[reached + 1];
      sleigh.material = next && headingWest(bearingBetween(position, next.location)) ? sleighMaterials.west : sleighMaterials.east;
      sleigh.visible = glow.visible = true;
    },
    follow() {
      following = true;
    },
    visitPole() {
      stopFollowing();
      camera.position.set(0, 2.2, 0.9);
    },
    nudge({ east = 0, north = 0, zoom = 1 }) {
      stopFollowing();
      const spherical = new Spherical().setFromVector3(camera.position.clone().sub(controls.target));
      spherical.theta -= east;
      spherical.phi = MathUtils.clamp(spherical.phi - north, 0.05, Math.PI - 0.05);
      spherical.radius = MathUtils.clamp(spherical.radius * zoom, controls.minDistance, controls.maxDistance);
      camera.position.setFromSpherical(spherical).add(controls.target);
      controls.update();
    },
    setBottomInset(pixels) {
      insetTarget = Number.isFinite(pixels) ? Math.max(0, pixels) : 0;
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(frame);
      observer.disconnect();
      controls.dispose();
      renderer.dispose();
      texture.dispose();
    },
  };
}
