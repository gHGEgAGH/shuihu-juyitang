import { useEffect, useRef, useState } from 'react';

export function clampUnit(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

export function easeOutCubic(progress: number): number {
  const t = clampUnit(progress);
  return 1 - (1 - t) ** 3;
}

export function interpolateNumber(
  from: number,
  to: number,
  progress: number,
): number {
  if (from === to) return to;
  const t = clampUnit(progress);
  if (t <= 0) return Math.round(from);
  if (t >= 1) return Math.round(to);
  return Math.round(from + (to - from) * easeOutCubic(t));
}

export function computeStaggerDelay(
  index: number,
  total: number,
  stepMs = 55,
  maxTotalMs = 500,
): number {
  if (total <= 1 || index <= 0) return 0;
  const safeIndex = Math.min(index, total - 1);
  const effectiveStep = Math.min(stepMs, Math.floor(maxTotalMs / (total - 1)));
  return safeIndex * Math.max(0, effectiveStep);
}

/**
 * 为呼吸浮动/扫光动画生成稳定的负向错峰延迟（ms），
 * 避免多张卡面同频同步晃动。
 */
export function computeIdleFloatDelay(
  seed: number | string,
  cycleMs = 3600,
  slots = 12,
): number {
  if (cycleMs <= 0 || slots <= 1) return 0;
  let hash = 0;
  if (typeof seed === 'number') {
    hash = Number.isFinite(seed) ? Math.abs(Math.floor(seed)) : 0;
  } else {
    for (let i = 0; i < seed.length; i++) {
      hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
    }
  }
  const slot = hash % slots;
  if (slot === 0) return 0;
  return -Math.round((slot / slots) * cycleMs);
}

export function prefersReducedMotion(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

export interface AnimatedNumberOptions {
  startFrom?: number;
}

export function useAnimatedNumber(
  target: number,
  durationMs = 480,
  options?: AnimatedNumberOptions,
): number {
  const initialValue =
    options?.startFrom !== undefined && !prefersReducedMotion() && durationMs > 0
      ? options.startFrom
      : target;

  const [displayed, setDisplayed] = useState<number>(initialValue);
  const displayedRef = useRef<number>(initialValue);

  useEffect(() => {
    const from = displayedRef.current;
    if (from === target) return;

    if (durationMs <= 0 || prefersReducedMotion()) {
      displayedRef.current = target;
      setDisplayed(target);
      return;
    }

    let rafId = 0;
    let startTime: number | null = null;

    const tick = (now: number) => {
      if (startTime === null) {
        startTime = now;
      }
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / durationMs);
      const nextVal = interpolateNumber(from, target, progress);

      if (nextVal !== displayedRef.current) {
        displayedRef.current = nextVal;
        setDisplayed(nextVal);
      }

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else if (displayedRef.current !== target) {
        displayedRef.current = target;
        setDisplayed(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => {
      if (rafId) {
        window.cancelAnimationFrame(rafId);
      }
    };
  }, [target, durationMs]);

  return displayed;
}
