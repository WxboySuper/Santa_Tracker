'use client';

import { useCallback, useEffect, useRef } from 'react';
import type { Dispatch, RefObject, SetStateAction } from 'react';
import type { VillageEngine } from './village-engine';
import type { BuildingId } from './village-buildings';
import type { MusicBox } from './music-box';

type Hover = { id: BuildingId; x: number; y: number } | null;

function webglAvailable(): boolean {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(canvas.getContext('webgl2') ?? canvas.getContext('webgl'));
  } catch {
    return false;
  }
}

export function useVillageRuntime({
  box,
  playing,
  setMusic,
  setReady,
  setSupported,
  setBlocked,
  setHover,
  setSelected,
}: {
  box: MusicBox;
  playing: boolean;
  setMusic: Dispatch<SetStateAction<{ playing: boolean; tune: number }>>;
  setReady: Dispatch<SetStateAction<boolean>>;
  setSupported: Dispatch<SetStateAction<boolean>>;
  setBlocked: Dispatch<SetStateAction<boolean>>;
  setHover: Dispatch<SetStateAction<Hover>>;
  setSelected: Dispatch<SetStateAction<BuildingId | null>>;
}): {
  canvasRef: RefObject<HTMLCanvasElement | null>;
  engineRef: RefObject<VillageEngine | null>;
  choose: (id: BuildingId | null) => void;
} {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const engineRef = useRef<VillageEngine | null>(null);
  const boxRef = useRef<MusicBox>(box);
  boxRef.current = box;
  const playingRef = useRef(playing);
  playingRef.current = playing;
  // A place picked while the 3D code is still loading.
  const pendingRef = useRef<BuildingId | null>(null);

  useEffect(() => box.subscribe(setMusic), [box, setMusic]);
  useEffect(() => () => box.dispose(), [box]);
  useEffect(() => {
    engineRef.current?.setPlaying(playing);
  }, [playing]);
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (!webglAvailable()) {
      setSupported(false);
      return;
    }
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    let engine: VillageEngine | null = null;
    let cancelled = false;
    // The 3D code loads only when the 3D village is shown, so the static view never downloads it.
    import('./village-engine')
      .then(({ VillageEngine: Engine }) => {
        if (cancelled) return;
        engine = new Engine({
          canvas,
          reducedMotion,
          events: {
            onHover: (id, anchor) => setHover(id && anchor ? { id, x: anchor.x, y: anchor.y } : null),
            onSelect: setSelected,
            onReady: () => setReady(true),
            onFail: () => setSupported(false),
            onBlocked: () => setBlocked(true),
          },
        });
        engineRef.current = engine;
        if (process.env.NODE_ENV !== 'production') Object.assign(window, { __villageEngine: engine, __villageMusic: boxRef.current });
        engine.start();
        if (pendingRef.current) engine.select(pendingRef.current);
        engine.setPlaying(playingRef.current);
      })
      .catch(() => {
        if (!cancelled) setSupported(false);
      });
    return () => {
      cancelled = true;
      engine?.dispose();
      engineRef.current = null;
    };
  }, [setBlocked, setHover, setReady, setSelected, setSupported]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (engineRef.current) engineRef.current.select(null);
      else {
        pendingRef.current = null;
        setSelected(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setSelected]);

  const choose = useCallback((id: BuildingId | null) => {
    if (engineRef.current) engineRef.current.select(id);
    else {
      pendingRef.current = id;
      setSelected(id);
    }
    if (id) boxRef.current.chime(id.length % 7);
  }, [setSelected]);
  return { canvasRef, engineRef, choose };
}
