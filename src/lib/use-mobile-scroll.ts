"use client";

/**
 * Scrolls an element to the top of the mobile viewport (< 768px) after render,
 * respecting prefers-reduced-motion and leaving desktop (>= 768px) untouched.
 */
export function scrollElementIntoMobileView(el: HTMLElement | null): void {
  if (typeof window === "undefined" || !el) return;
  if (window.innerWidth >= 768) return;

  const prefersReduced =
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      el.scrollIntoView({
        behavior: prefersReduced ? "auto" : "smooth",
        block: "start",
      });
    });
  });
}
