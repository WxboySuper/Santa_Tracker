import { describe, expect, it } from 'vitest';
import { canCreateWebGLContext } from './webgl-support';

type Probe = { getContext: (kind: string) => unknown };
const probe = (getContext: Probe['getContext']) => () => ({ getContext }) as unknown as HTMLCanvasElement;

describe('canCreateWebGLContext', () => {
  it('is false when the browser refuses both WebGL contexts, so three.js is never asked to log errors', () => {
    expect(canCreateWebGLContext(probe(() => null))).toBe(false);
  });

  it('is true when WebGL2 is available', () => {
    expect(canCreateWebGLContext(probe((kind) => (kind === 'webgl2' ? {} : null)))).toBe(true);
  });

  it('falls back to WebGL1 when WebGL2 is not available', () => {
    expect(canCreateWebGLContext(probe((kind) => (kind === 'webgl' ? {} : null)))).toBe(true);
  });

  it('is false when probing throws', () => {
    expect(canCreateWebGLContext(probe(() => { throw new Error('blocked'); }))).toBe(false);
  });
});
