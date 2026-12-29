"use client";

import React, {
  Children,
  cloneElement,
  isValidElement,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

export interface AnimatedBackgroundTransition {
  type?: string;
  bounce?: number;
  duration?: number;
}

export interface AnimatedBackgroundProps {
  children: React.ReactNode;
  defaultValue?: string;
  value?: string;
  onValueChange?: (newActiveId: string | null) => void;
  className?: string;
  transition?: AnimatedBackgroundTransition;
  enableHover?: boolean;
  wrapperClassName?: string;
}

interface IndicatorRect {
  left: number;
  top: number;
  width: number;
  height: number;
}

export function AnimatedBackground({
  children,
  defaultValue,
  value,
  onValueChange,
  className = "rounded-lg bg-[#F7ECDF]",
  transition = { type: "spring", bounce: 0.2, duration: 0.3 },
  enableHover = false,
  wrapperClassName = "relative inline-flex items-center",
}: AnimatedBackgroundProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [internalActiveId, setInternalActiveId] = useState<string | null>(
    defaultValue ?? null
  );
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [rect, setRect] = useState<IndicatorRect | null>(null);

  const activeId = value !== undefined ? value : internalActiveId;
  const targetId = enableHover && hoveredId !== null ? hoveredId : activeId;

  const measureTarget = useCallback(() => {
    const container = containerRef.current;
    if (!container || !targetId) {
      setRect(null);
      return;
    }

    const escaped =
      typeof CSS !== "undefined" && typeof CSS.escape === "function"
        ? CSS.escape(targetId)
        : targetId.replace(/"/g, '\\"');
    const el = container.querySelector<HTMLElement>(`[data-id="${escaped}"]`);
    if (!el) {
      setRect(null);
      return;
    }

    setRect({
      left: el.offsetLeft,
      top: el.offsetTop,
      width: el.offsetWidth,
      height: el.offsetHeight,
    });
  }, [targetId]);

  useLayoutEffect(() => {
    measureTarget();
  }, [measureTarget, children]);

  useEffect(() => {
    window.addEventListener("resize", measureTarget);

    const container = containerRef.current;
    let ro: ResizeObserver | null = null;
    if (container && typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => {
        measureTarget();
      });
      ro.observe(container);
    }

    if (typeof document !== "undefined" && document.fonts?.ready) {
      void document.fonts.ready.then(() => {
        measureTarget();
      });
    }

    return () => {
      window.removeEventListener("resize", measureTarget);
      ro?.disconnect();
    };
  }, [measureTarget]);

  const handleSelect = (id: string) => {
    if (value === undefined) {
      setInternalActiveId(id);
    }
    onValueChange?.(id);
  };

  const durationMs = Math.round((transition.duration ?? 0.3) * 1000);
  const timingFn =
    transition.type === "spring"
      ? "cubic-bezier(0.22, 1.18, 0.36, 1)"
      : "cubic-bezier(0.4, 0, 0.2, 1)";

  return (
    <div
      ref={containerRef}
      onMouseLeave={enableHover ? () => setHoveredId(null) : undefined}
      className={wrapperClassName}
    >
      <span
        aria-hidden="true"
        style={{
          transform: rect ? `translate3d(${rect.left}px, ${rect.top}px, 0)` : undefined,
          width: rect ? `${rect.width}px` : 0,
          height: rect ? `${rect.height}px` : 0,
          transitionProperty: "transform, width, height, opacity",
          transitionDuration: `${durationMs}ms`,
          transitionTimingFunction: timingFn,
        }}
        className={`pointer-events-none absolute left-0 top-0 z-0 motion-reduce:transition-none ${
          rect ? "opacity-100" : "opacity-0"
        } ${className}`}
      />

      {Children.map(children, (child) => {
        if (!isValidElement<Record<string, unknown>>(child)) return child;
        const dataId = child.props["data-id"];
        if (typeof dataId !== "string") return child;

        const isActive = activeId === dataId;
        const existingClass =
          typeof child.props.className === "string" ? child.props.className : "";
        const origOnClick = child.props.onClick as
          | ((e: React.MouseEvent<HTMLElement>) => void)
          | undefined;
        const origOnMouseEnter = child.props.onMouseEnter as
          | ((e: React.MouseEvent<HTMLElement>) => void)
          | undefined;

        return cloneElement(child, {
          "data-checked": isActive ? "true" : "false",
          className: `relative z-10 ${existingClass}`,
          onClick: (e: React.MouseEvent<HTMLElement>) => {
            handleSelect(dataId);
            origOnClick?.(e);
          },
          onMouseEnter: (e: React.MouseEvent<HTMLElement>) => {
            if (enableHover) setHoveredId(dataId);
            origOnMouseEnter?.(e);
          },
        });
      })}
    </div>
  );
}
