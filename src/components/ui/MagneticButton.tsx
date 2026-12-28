"use client";

import React, { useEffect, useRef, useState } from "react";

interface MagneticButtonProps {
  children: React.ReactNode;
  className?: string;
  strength?: number;
}

/**
 * Subtle magnetic hover wrapper for primary CTAs.
 * Disabled automatically on touch devices and when prefers-reduced-motion is enabled.
 */
export function MagneticButton({
  children,
  className = "",
  strength = 4,
}: MagneticButtonProps) {
  const ref = useRef<HTMLDivElement | null>(null);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const finePointer = window.matchMedia("(pointer: fine)").matches;
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    setEnabled(finePointer && !reducedMotion);
  }, []);

  if (!enabled) {
    return <div className={`inline-block ${className}`}>{children}</div>;
  }

  return (
    <div
      ref={ref}
      onMouseMove={(e) => {
        const el = ref.current;
        if (!el) return;
        const rect = el.getBoundingClientRect();
        const relX = (e.clientX - rect.left) / rect.width - 0.5;
        const relY = (e.clientY - rect.top) / rect.height - 0.5;
        setOffset({
          x: Math.max(-strength, Math.min(strength, relX * strength * 2)),
          y: Math.max(-strength, Math.min(strength, relY * strength * 2)),
        });
      }}
      onMouseLeave={() => setOffset({ x: 0, y: 0 })}
      style={{
        transform: `translate3d(${offset.x.toFixed(2)}px, ${offset.y.toFixed(2)}px, 0)`,
        transition: offset.x === 0 && offset.y === 0 ? "transform 220ms cubic-bezier(0.22, 1, 0.36, 1)" : "transform 80ms ease-out",
      }}
      className={`inline-block ${className}`}
    >
      {children}
    </div>
  );
}
