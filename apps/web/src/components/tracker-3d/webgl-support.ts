/**
 * Whether the browser can hand out a WebGL context. Asking a throwaway canvas first lets the globe and the mini
 * scenes bail out quietly, instead of three.js logging an error for every renderer it fails to build.
 */
export function canCreateWebGLContext(createCanvas: () => HTMLCanvasElement = () => document.createElement('canvas')): boolean {
  try {
    const canvas = createCanvas();
    const gl = canvas.getContext('webgl2') ?? canvas.getContext('webgl');
    if (!gl) return false;
    // Browsers cap live WebGL contexts, so hand this one back at once.
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return true;
  } catch {
    return false;
  }
}
