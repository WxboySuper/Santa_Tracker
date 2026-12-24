/**
 * Phones can take the graphics context away (many tabs, low memory) and leave a blank canvas. Give the browser a
 * moment to restore it, then give up so the tracker can show the flat map instead. Returns a cleanup function.
 */
export function watchContextLoss(canvas: EventTarget, onGiveUp: () => void, graceMs = 3000): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const lost = (event: Event) => {
    event.preventDefault();
    clearTimeout(timer);
    timer = setTimeout(onGiveUp, graceMs);
  };
  const restored = () => clearTimeout(timer);
  canvas.addEventListener('webglcontextlost', lost);
  canvas.addEventListener('webglcontextrestored', restored);
  return () => {
    clearTimeout(timer);
    canvas.removeEventListener('webglcontextlost', lost);
    canvas.removeEventListener('webglcontextrestored', restored);
  };
}
