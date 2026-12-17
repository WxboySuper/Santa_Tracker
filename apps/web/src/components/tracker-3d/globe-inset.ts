/** The largest share of the screen the globe will give up to a bottom sheet, so Santa always has somewhere to be. */
const MAX_INSET_SHARE = 0.8;

/** A usable inset: never negative, never more than most of the canvas. */
export function clampInset(inset: number, canvasHeight: number): number {
  if (!Number.isFinite(inset) || !Number.isFinite(canvasHeight) || canvasHeight <= 0) return 0;
  return Math.min(Math.max(0, inset), canvasHeight * MAX_INSET_SHARE);
}

/** One animation step toward the target inset. Reduced motion jumps straight there. */
export function stepInset(current: number, target: number, reducedMotion: boolean): number {
  if (reducedMotion) return target;
  const next = current + (target - current) * 0.2;
  return Math.abs(target - next) < 0.5 ? target : next;
}

/** Vertical view offset that moves the globe's centre up by half the inset, into the middle of the free area. */
export function viewOffsetY(inset: number): number {
  return Math.round(inset / 2);
}
