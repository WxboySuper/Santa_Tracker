/** Across a room the map's 12px labels and small markers vanish, so TV mode draws the whole map larger. */
const DESIGN_HEIGHT = 640;
const PHONE_WIDTH = 760;

export function tvMapScale(width: number, height: number): number {
  return width <= PHONE_WIDTH ? 1 : Math.max(1, height / DESIGN_HEIGHT);
}

export interface TvScale { pixelRatio: number; dispose: () => void }

/**
 * Lays the map out smaller than its frame and scales it back up, which enlarges every label, line and marker alike.
 * Returns the pixel ratio that keeps the enlarged canvas sharp, plus a cleanup.
 */
export function enlargeForTv(element: HTMLElement, onResize: (pixelRatio: number) => void): TvScale | undefined {
  if (!element.closest?.(".tracker-tv")) return undefined;
  const apply = () => {
    const scale = tvMapScale(window.innerWidth, window.innerHeight);
    Object.assign(element.style, { width: `${100 / scale}%`, height: `${100 / scale}%`, transform: `scale(${scale})`, transformOrigin: "0 0" });
    return scale;
  };
  const sharpRatio = () => window.devicePixelRatio * apply();
  const resize = () => onResize(sharpRatio());
  window.addEventListener("resize", resize);
  return { pixelRatio: sharpRatio(), dispose: () => window.removeEventListener("resize", resize) };
}
