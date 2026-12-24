import { CanvasTexture, SRGBColorSpace, Sprite, SpriteMaterial, Vector3, type PerspectiveCamera, type Scene } from 'three';
import type { RouteNode } from '../../lib/locations';
import type { TrackerTheme } from '../../lib/tracker-theme';

const MAX_LABELS = 14;
const HEIGHT = 18;
const SCALE = 2;

export interface LabelBox { x: number; y: number; width: number }

const clear = (a: LabelBox, b: LabelBox) => Math.abs(a.y - b.y) >= HEIGHT || a.x >= b.x + b.width || b.x >= a.x + a.width;

/** Greedy, in priority order: a name is shown only if it does not overlap one already chosen. */
export function pickLabels<T extends LabelBox>(candidates: T[], limit = MAX_LABELS): T[] {
  const chosen: T[] = [];
  for (const box of candidates) {
    if (chosen.length >= limit) break;
    if (chosen.every(other => clear(box, other))) chosen.push(box);
  }
  return chosen;
}

/** A place name drawn above its stop, at a fixed size on screen whatever the zoom. */
function labelSprite(name: string, theme: TrackerTheme): { sprite: Sprite; width: number } {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  const font = `600 ${12 * SCALE}px system-ui, sans-serif`;
  if (context) context.font = font;
  const width = Math.ceil((context?.measureText(name).width ?? 0) / SCALE) + 8;
  canvas.width = width * SCALE;
  canvas.height = HEIGHT * SCALE;
  if (context) {
    context.font = font;
    context.textAlign = 'center';
    context.textBaseline = 'middle';
    context.lineWidth = 3 * SCALE;
    context.strokeStyle = theme.map.water;
    context.strokeText(name, canvas.width / 2, canvas.height / 2);
    context.fillStyle = theme.trail.stopDone;
    context.fillText(name, canvas.width / 2, canvas.height / 2);
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map: texture, transparent: true, depthTest: false, sizeAttenuation: false }));
  sprite.center.set(0.5, -0.2);
  return { sprite, width };
}

/** Names the visited stops in view, newest first, without letting names pile on top of each other. */
export function createStopLabels(scene: Scene, camera: PerspectiveCamera, canvas: HTMLCanvasElement, theme: TrackerTheme) {
  const shown = new Map<string, { sprite: Sprite; width: number }>();
  const point = new Vector3();
  const remove = (id: string) => {
    const label = shown.get(id);
    if (!label) return;
    scene.remove(label.sprite);
    label.sprite.material.map?.dispose();
    label.sprite.material.dispose();
    shown.delete(id);
  };
  /** Where a visited stop's name would sit on screen, or null when the stop cannot be seen. */
  const candidate = (node: RouteNode): (LabelBox & { node: RouteNode; at: Vector3 }) | null => {
    if (node.type !== 'DELIVERY') return null;
    const phi = (node.location.lat * Math.PI) / 180;
    const lambda = (node.location.lng * Math.PI) / 180;
    const at = new Vector3(Math.cos(phi) * Math.cos(lambda), Math.sin(phi), -Math.cos(phi) * Math.sin(lambda)).multiplyScalar(1.004);
    // Over the horizon: the label ignores depth, so it has to be culled here.
    if (at.dot(camera.position) < 1.05) return null;
    point.copy(at).project(camera);
    if (Math.max(Math.abs(point.x), Math.abs(point.y)) > 1) return null;
    const width = shown.get(node.id)?.width ?? node.location.name.length * 7 + 8;
    return { node, at, width, x: ((point.x + 1) / 2) * canvas.clientWidth - width / 2, y: ((1 - point.y) / 2) * canvas.clientHeight };
  };
  return {
    update(nodes: RouteNode[], reached: number) {
      const { clientWidth, clientHeight } = canvas;
      if (!clientWidth || !clientHeight) return;
      const candidates = nodes.slice(0, reached + 1).reverse().flatMap(node => candidate(node) ?? []);
      const chosen = pickLabels(candidates);
      const keep = new Set(chosen.map(item => item.node.id));
      for (const id of [...shown.keys()]) if (!keep.has(id)) remove(id);
      // With sizeAttenuation off, one world unit of scale spans this many CSS pixels.
      const pixels = clientHeight / (2 * Math.tan((camera.fov * Math.PI) / 360));
      for (const { node, at } of chosen) {
        let label = shown.get(node.id);
        if (!label) {
          label = labelSprite(node.location.name, theme);
          shown.set(node.id, label);
          scene.add(label.sprite);
        }
        label.sprite.position.copy(at);
        label.sprite.scale.set(label.width / pixels, HEIGHT / pixels, 1);
      }
      canvas.dataset.labels = String(chosen.length);
    },
    dispose() {
      for (const id of [...shown.keys()]) remove(id);
    },
  };
}
