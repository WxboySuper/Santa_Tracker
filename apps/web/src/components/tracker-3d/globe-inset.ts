/** The largest share of the screen the globe will give up to a bottom sheet, so Santa always has somewhere to be. */
const MAX_INSET_SHARE = 0.8;

/** A usable inset: never negative, never more than most of the canvas. */
export function clampInset(inset: number, canvasHeight: number): number {
  if (!Number.isFinite(inset) || !Number.isFinite(canvasHeight)) return 0;
  if (canvasHeight <= 0) return 0;
  return Math.min(Math.max(0, inset), canvasHeight * MAX_INSET_SHARE);
}

/** One animation step toward the target inset. Reduced motion jumps straight there. */
export function stepInset(current: number, target: number, reducedMotion: boolean): number {
  if (reducedMotion) return target;
  const next = current + (target - current) * 0.2;
  return Math.abs(target - next) < 0.5 ? target : next;
}

/** Inset (px) at which Santa is fully steered to the middle of the free area; below it the steering fades in. */
const FULL_STEER_INSET = 60;

/**
 * Vertical view offset for the camera. The offset alone moves the globe's centre to the middle of the free area.
 * Santa sits below the centre (the camera looks slightly down on him), so while following, the offset also takes
 * out that gap and puts Santa himself in the middle of the free area. `santaBaseY` is where Santa would be on
 * screen with no offset, or null when he is not being followed.
 */
export function viewOffsetFor(inset: number, canvasHeight: number, santaBaseY: number | null): number {
  const covered = clampInset(inset, canvasHeight);
  const half = covered / 2;
  if (santaBaseY === null || covered === 0) return Math.round(half);
  const steer = Math.min(1, covered / FULL_STEER_INSET);
  const offset = half + steer * (santaBaseY - canvasHeight / 2);
  // Santa can be far off the canvas (zoomed in, rotated away) or the projection can fail: never push the globe out of view.
  if (!Number.isFinite(offset)) return Math.round(half);
  const limit = canvasHeight / 2; // Past this the globe's centre leaves the canvas.
  return Math.round(Math.min(Math.max(offset, -limit), limit));
}
