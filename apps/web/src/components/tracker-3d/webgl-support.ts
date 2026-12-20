/**
 * Whether the browser can hand out a WebGL context. Asking a throwaway canvas first lets the globe and the mini
 * scenes bail out quietly, instead of three.js logging an error for every renderer it fails to build.
 */
export function canCreateWebGLContext(createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas')): boolean {
  try {
    const canvas = createCanvas();
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}
