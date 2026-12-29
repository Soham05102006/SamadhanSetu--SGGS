"use client";

import React, { useEffect, useRef, useState } from "react";

export interface AnimatedNumberSpringOptions {
  bounce?: number;
  duration?: number;
}

export interface AnimatedNumberProps {
  value: number;
  className?: string;
  springOptions?: AnimatedNumberSpringOptions;
  suffix?: string;
}

export function AnimatedNumber({
  value,
  className = "",
  springOptions,
  suffix = "",
}: AnimatedNumberProps) {
  const [displayValue, setDisplayValue] = useState<number>(0);
  const currentRef = useRef<number>(0);

  const durationMs = springOptions?.duration ?? 1400;

  useEffect(() => {
    const target = Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0;

    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      currentRef.current = target;
      setDisplayValue(target);
      return;
    }

    const startValue = currentRef.current;
    if (startValue === target) {
      setDisplayValue(target);
      return;
    }

    let rafId = 0;
    const startTime = performance.now();

    const tick = (now: number) => {
      const elapsed = now - startTime;
      const progress = Math.min(1, elapsed / Math.max(100, durationMs));
      // Smooth ease-out cubic
      const eased = 1 - Math.pow(1 - progress, 3);
      const next = Math.round(startValue + (target - startValue) * eased);
      currentRef.current = next;
      setDisplayValue(next);

      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        currentRef.current = target;
        setDisplayValue(target);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return (
    <span className={`tabular-nums ${className}`}>
      {displayValue.toLocaleString("en-IN")}
      {suffix}
    </span>
  );
}
