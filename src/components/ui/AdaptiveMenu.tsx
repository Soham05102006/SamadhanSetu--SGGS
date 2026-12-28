"use client";

import React, { useEffect, useLayoutEffect, useRef, useState } from "react";

interface AdaptiveMenuProps {
  open: boolean;
  onClose: () => void;
  anchorRef: React.RefObject<HTMLElement | null>;
  preferredAlign?: "left" | "right";
  className?: string;
  children: React.ReactNode;
}

/**
 * Origin-aware dropdown menu that flips above when space below is tight
 * and aligns horizontally inside the viewport.
 */
export function AdaptiveMenu({
  open,
  onClose,
  anchorRef,
  preferredAlign = "right",
  className = "",
  children,
}: AdaptiveMenuProps) {
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [placement, setPlacement] = useState<{
    vertical: "bottom" | "top";
    horizontal: "left" | "right";
  }>({
    vertical: "bottom",
    horizontal: preferredAlign,
  });

  useLayoutEffect(() => {
    if (!open || typeof window === "undefined") return;
    const anchor = anchorRef.current;
    const menu = menuRef.current;
    if (!anchor || !menu) return;

    const aRect = anchor.getBoundingClientRect();
    const mRect = menu.getBoundingClientRect();
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const estimatedHeight = Math.max(mRect.height, 180);
    const estimatedWidth = Math.max(mRect.width, 200);

    const spaceBelow = vh - aRect.bottom;
    const spaceAbove = aRect.top;
    const vertical: "bottom" | "top" =
      spaceBelow < estimatedHeight && spaceAbove > spaceBelow ? "top" : "bottom";

    let horizontal: "left" | "right" = preferredAlign;
    if (preferredAlign === "right" && aRect.right - estimatedWidth < 8) {
      horizontal = "left";
    } else if (preferredAlign === "left" && aRect.left + estimatedWidth > vw - 8) {
      horizontal = "right";
    }

    setPlacement({ vertical, horizontal });
  }, [open, anchorRef, preferredAlign]);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      const target = e.target as Node | null;
      if (!target) return;
      if (menuRef.current?.contains(target)) return;
      if (anchorRef.current?.contains(target)) return;
      onClose();
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [open, onClose, anchorRef]);

  if (!open) return null;

  const posClass =
    placement.vertical === "top"
      ? placement.horizontal === "right"
        ? "bottom-full mb-2 right-0 origin-bottom-right"
        : "bottom-full mb-2 left-0 origin-bottom-left"
      : placement.horizontal === "right"
        ? "top-full mt-2 right-0 origin-top-right"
        : "top-full mt-2 left-0 origin-top-left";

  return (
    <div
      ref={menuRef}
      role="menu"
      className={`absolute ${posClass} z-50 animate-menu-down ${className}`}
    >
      {children}
    </div>
  );
}
