'use client';

import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { countdownCaption, garlandBulbs } from '@/lib/countdown-captions';
import { calendarDaysUntil, countdownTarget, getCountdownParts, hasLanded } from '@/lib/countdown';
import { prefersLowPerformance } from '@/lib/device-capability';
import { useTrackerNow } from '@/lib/use-tracker-now';
import { createNightScene, drawNightScene, type Bulbs, type NightScene } from './countdown-scene';

const FRAME_MS = 1000 / 30;
const STILL_TIME = 2.5;

/** Whole days left drive the garland; calendar days drive the caption. */
function useDaysLeft(): { whole: number; calendar: number } | null {
  const now = useTrackerNow();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  if (!mounted) return null;
  const target = countdownTarget(now);
  // Between landing and the rollover he is home, so the "back in a few hours" note comes down.
  if (hasLanded(now) && getCountdownParts(target, now).done) return null;
  return { whole: getCountdownParts(target, now).days, calendar: calendarDaysUntil(target, now) };
}

type Painter = { redraw: () => void; stop: () => void };

const prefersReducedMotion = (): boolean => window.matchMedia('(prefers-reduced-motion: reduce)').matches || prefersLowPerformance();

/** Owns the canvas size and the scene built for it. */
function createSurface(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, onResize: () => void): { scene: () => NightScene | null; stop: () => void } {
  let scene: NightScene | null = null;
  const resize = () => {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    const { width, height } = canvas.getBoundingClientRect();
    if (!width || !height) return;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    scene = createNightScene(width, height);
    onResize();
  };
  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  return { scene: () => scene, stop: () => observer.disconnect() };
}

function startLoop(paint: (time: number) => void): () => void {
  let handle = 0;
  let last = 0;
  const tick = (now: number) => {
    handle = requestAnimationFrame(tick);
    if (document.hidden || now - last < FRAME_MS) return;
    last = now;
    paint(now / 1000);
  };
  handle = requestAnimationFrame(tick);
  return () => cancelAnimationFrame(handle);
}

/** Draws a still frame under reduced motion, otherwise runs the 30 fps loop. */
function startPainter(canvas: HTMLCanvasElement, context: CanvasRenderingContext2D, bulbsRef: RefObject<Bulbs | null>): Painter {
  const reduced = prefersReducedMotion();
  let surface: ReturnType<typeof createSurface> | null = null;
  const paint = (time: number) => {
    const scene = surface?.scene();
    if (scene) drawNightScene(context, scene, { time, bulbs: bulbsRef.current });
  };
  const still = () => paint(STILL_TIME);
  surface = createSurface(canvas, context, () => reduced && still());
  if (reduced) still();
  const stopLoop = reduced ? () => undefined : startLoop(paint);
  return {
    redraw: () => reduced && still(),
    stop: () => {
      stopLoop();
      surface?.stop();
    },
  };
}

function useNightCanvas(canvasRef: RefObject<HTMLCanvasElement | null>, bulbs: Bulbs | null): void {
  const bulbsRef = useRef<Bulbs | null>(bulbs);
  const painter = useRef<Painter | null>(null);
  useEffect(() => {
    const canvas = canvasRef.current;
    const context = canvas?.getContext('2d');
    if (!canvas || !context) return undefined;
    painter.current = startPainter(canvas, context, bulbsRef);
    return () => painter.current?.stop();
  }, [canvasRef]);
  useEffect(() => {
    bulbsRef.current = bulbs;
    painter.current?.redraw();
  }, [bulbs]);
}

/**
 * The waiting-room hero: a winter village under the aurora with a string of lights across the top,
 * one bulb for each day until takeoff. A bulb goes dark every day. The garland and caption wait for
 * the real day count, so nothing jumps on load.
 */
export default function CountdownHero({ label }: { label: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const days = useDaysLeft();
  const lit = days === null ? null : garlandBulbs(days.whole).lit;
  const bulbs = useMemo<Bulbs | null>(() => (lit === null ? null : { total: garlandBulbs(0).total, lit }), [lit]);
  useNightCanvas(canvasRef, bulbs);
  return (
    <div className="countdown-hero" role="img" aria-label={label}>
      <canvas ref={canvasRef} className="countdown-hero-canvas" />
      <p className="countdown-hero-caption" data-ready={days === null ? 'false' : 'true'}>
        {days === null ? '' : countdownCaption(days.calendar)}
      </p>
    </div>
  );
}
