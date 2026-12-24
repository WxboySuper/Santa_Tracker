import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { watchContextLoss } from './context-loss';

describe('watchContextLoss', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('gives up only when the context stays lost', () => {
    const canvas = new EventTarget();
    const giveUp = vi.fn();
    watchContextLoss(canvas, giveUp);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    canvas.dispatchEvent(new Event('webglcontextrestored'));
    vi.advanceTimersByTime(5000);
    expect(giveUp).not.toHaveBeenCalled();
    canvas.dispatchEvent(new Event('webglcontextlost'));
    vi.advanceTimersByTime(3000);
    expect(giveUp).toHaveBeenCalledTimes(1);
  });

  it('stops watching after cleanup', () => {
    const canvas = new EventTarget();
    const giveUp = vi.fn();
    const stop = watchContextLoss(canvas, giveUp);
    canvas.dispatchEvent(new Event('webglcontextlost'));
    stop();
    vi.advanceTimersByTime(5000);
    expect(giveUp).not.toHaveBeenCalled();
  });
});
