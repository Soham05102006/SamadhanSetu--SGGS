"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";

interface BrandedLoadingScreenProps {
  /**
   * "overlay" renders as a fixed initial-load screen that fades out as soon as
   * the page is ready; "suspense" renders as a static Next.js route fallback.
   */
  mode?: "overlay" | "suspense";
}

const HEX_NODES = [
  { cx: 130, cy: 34, delay: "0s" },
  { cx: 213.14, cy: 82, delay: "0.4s" },
  { cx: 213.14, cy: 178, delay: "0.8s" },
  { cx: 130, cy: 226, delay: "1.2s" },
  { cx: 46.86, cy: 178, delay: "1.6s" },
  { cx: 46.86, cy: 82, delay: "2.0s" },
] as const;

const HEX_PATH =
  "M 130 34 L 213.14 82 L 213.14 178 L 130 226 L 46.86 178 L 46.86 82 Z";

export function BrandedLoadingScreen({
  mode = "overlay",
}: BrandedLoadingScreenProps) {
  const [phase, setPhase] = useState<"visible" | "fading" | "hidden">("visible");
  const [reducedMotion, setReducedMotion] = useState(false);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReducedMotion(mq.matches);

    if (mode !== "overlay") return;

    let fadeTimer: number | undefined;
    let rafId: number | undefined;

    const startFadeOut = () => {
      rafId = window.requestAnimationFrame(() => {
        setPhase("fading");
        const fadeDuration = mq.matches ? 150 : 480;
        fadeTimer = window.setTimeout(() => {
          setPhase("hidden");
        }, fadeDuration);
      });
    };

    if (document.readyState === "complete") {
      startFadeOut();
    } else {
      window.addEventListener("load", startFadeOut, { once: true });
    }

    return () => {
      window.removeEventListener("load", startFadeOut);
      if (rafId !== undefined) window.cancelAnimationFrame(rafId);
      if (fadeTimer !== undefined) window.clearTimeout(fadeTimer);
    };
  }, [mode]);

  if (mode === "overlay" && phase === "hidden") {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      aria-label="Initializing SamadhanSetu"
      style={{
        backgroundImage:
          "radial-gradient(circle at 50% 42%, rgba(247, 236, 223, 0.58) 0%, rgba(255, 252, 247, 0) 64%)",
      }}
      className={`fixed inset-0 z-[100] bg-[#FFFCF7] text-[#25221F] flex flex-col items-center justify-center px-6 select-none transition-opacity duration-500 ease-out ${
        phase === "fading" ? "opacity-0 pointer-events-none" : "opacity-100"
      }`}
    >
      {/* Central Logo + Six-Agent Interconnected Ring */}
      <div className="ss-loader-logo-enter relative w-[220px] h-[220px] sm:w-[260px] sm:h-[260px] flex items-center justify-center">
        {/* Subtle Terracotta Halo */}
        <div
          aria-hidden="true"
          className="absolute w-32 h-32 sm:w-36 sm:h-36 rounded-full bg-[#C65325]/10 blur-xl"
        />

        {/* 6-Agent Interconnected SVG Network */}
        <svg
          viewBox="0 0 260 260"
          aria-hidden="true"
          className="absolute inset-0 w-full h-full overflow-visible"
        >
          {/* Radial connectors from center to each of the 6 nodes */}
          {HEX_NODES.map((node, idx) => (
            <line
              key={`spoke-${idx}`}
              x1={130}
              y1={130}
              x2={node.cx}
              y2={node.cy}
              stroke="#EFE3D4"
              strokeWidth="1"
            />
          ))}

          {/* Outer hexagonal network path */}
          <path
            id="ss-six-agent-path"
            d={HEX_PATH}
            fill="none"
            stroke="#E6D6C3"
            strokeWidth="1.25"
            strokeLinejoin="round"
          />

          {/* Travelling terracotta particles between nodes */}
          {!reducedMotion && (
            <>
              <circle r="2.7" fill="#C65325" opacity="0.9">
                <animateMotion dur="3.6s" repeatCount="indefinite" path={HEX_PATH} />
              </circle>
              <circle r="2.2" fill="#C65325" opacity="0.55">
                <animateMotion
                  dur="3.6s"
                  begin="-1.8s"
                  repeatCount="indefinite"
                  path={HEX_PATH}
                />
              </circle>
            </>
          )}

          {/* Six sequentially activated circular nodes */}
          {HEX_NODES.map((node, idx) => (
            <g key={`node-${idx}`}>
              <circle
                cx={node.cx}
                cy={node.cy}
                r="10"
                fill="#FFFFFF"
                stroke="#E6D6C3"
                strokeWidth="1"
              />
              <circle
                cx={node.cx}
                cy={node.cy}
                r="5.2"
                fill="#F5E9DA"
                stroke="#DFC9B0"
                strokeWidth="1"
                className="ss-loader-node"
                style={{ animationDelay: node.delay }}
              />
            </g>
          ))}
        </svg>

        {/* Unmodified SamadhanSetu Logo */}
        <div className="ss-loader-float relative z-10 w-[86px] h-[86px] sm:w-[98px] sm:h-[98px] rounded-full bg-white border border-[#E6D6C3] shadow-[0_12px_34px_rgba(198,83,37,0.16)] flex items-center justify-center p-1.5">
          <Image
            src="/images/landing/samadhansetu-round-logo.png"
            alt="SamadhanSetu logo"
            width={88}
            height={88}
            priority
            className="w-full h-full rounded-full object-contain"
          />
        </div>
      </div>

      {/* Thin Terracotta Progress Indicator + Branded Copy */}
      <div className="mt-6 sm:mt-7 flex flex-col items-center text-center max-w-xs sm:max-w-sm">
        <div
          aria-hidden="true"
          className="w-44 sm:w-52 h-[3px] rounded-full bg-[#EFE3D4] overflow-hidden relative"
        >
          <div className="ss-loader-progress h-full w-2/5 rounded-full bg-[#C65325]" />
        </div>

        <p className="mt-4 font-serif text-[17px] sm:text-[19px] font-bold tracking-[-0.01em] text-[#25221F]">
          Initializing SamadhanSetu
        </p>
        <p className="mt-1 text-[12.5px] sm:text-[13px] font-medium text-[#6B615A]">
          Connecting Citizens. Empowering Governance.
        </p>
      </div>
    </div>
  );
}
