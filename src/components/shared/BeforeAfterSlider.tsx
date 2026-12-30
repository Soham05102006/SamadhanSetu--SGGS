"use client";

import React, { useState } from "react";
import { Columns2, SlidersHorizontal } from "lucide-react";

interface BeforeAfterSliderProps {
  beforeUrl: string;
  afterUrl: string;
  title?: string;
}

export function BeforeAfterSlider({ beforeUrl, afterUrl, title }: BeforeAfterSliderProps) {
  const [mode, setMode] = useState<"slider" | "side">("slider");
  const [pos, setPos] = useState(50);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] font-semibold uppercase tracking-wider text-[#6B615A]">
          Visual Comparison
        </span>
        <div className="inline-flex rounded-md border border-[#E9DDD0] bg-[#FDF8F3] p-0.5 text-[11px]">
          <button
            type="button"
            onClick={() => setMode("slider")}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded cursor-pointer transition-colors ${
              mode === "slider"
                ? "bg-[#C24A18] text-white font-semibold"
                : "text-[#4A423B] hover:bg-[#F7ECDF]"
            }`}
          >
            <SlidersHorizontal className="w-3 h-3" aria-hidden="true" />
            Slider
          </button>
          <button
            type="button"
            onClick={() => setMode("side")}
            className={`inline-flex items-center gap-1 px-2 py-1 rounded cursor-pointer transition-colors ${
              mode === "side"
                ? "bg-[#C24A18] text-white font-semibold"
                : "text-[#4A423B] hover:bg-[#F7ECDF]"
            }`}
          >
            <Columns2 className="w-3 h-3" aria-hidden="true" />
            Side by Side
          </button>
        </div>
      </div>

      {mode === "slider" ? (
        <div className="relative w-full aspect-[16/10] overflow-hidden rounded-md border border-[#E9DDD0] bg-[#15110E] select-none">
          <img
            src={afterUrl}
            alt={title ? `After repair: ${title}` : "After completion evidence"}
            className="absolute inset-0 w-full h-full object-cover"
          />
          <div
            className="absolute inset-0 overflow-hidden"
            style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }}
          >
            <img
              src={beforeUrl}
              alt={title ? `Before repair: ${title}` : "Before original complaint"}
              className="absolute inset-0 w-full h-full object-cover"
            />
          </div>
          <div
            className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(0,0,0,0.6)] pointer-events-none"
            style={{ left: `${pos}%` }}
          />
          <span className="absolute top-2.5 left-2.5 rounded bg-[#15110E]/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
            Before
          </span>
          <span className="absolute top-2.5 right-2.5 rounded bg-[#2F6B4F]/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
            After
          </span>
          <input
            type="range"
            min={0}
            max={100}
            value={pos}
            onChange={(e) => setPos(Number(e.target.value))}
            aria-label="Before and after comparison slider"
            className="absolute inset-0 w-full h-full opacity-0 cursor-ew-resize"
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div className="relative aspect-[4/3] overflow-hidden rounded-md border border-[#E9DDD0] bg-[#15110E]">
            <img
              src={beforeUrl}
              alt={title ? `Before repair: ${title}` : "Before original complaint"}
              className="w-full h-full object-cover"
            />
            <span className="absolute top-2 left-2 rounded bg-[#15110E]/85 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              Before
            </span>
          </div>
          <div className="relative aspect-[4/3] overflow-hidden rounded-md border border-[#E9DDD0] bg-[#15110E]">
            <img
              src={afterUrl}
              alt={title ? `After repair: ${title}` : "After completion evidence"}
              className="w-full h-full object-cover"
            />
            <span className="absolute top-2 left-2 rounded bg-[#2F6B4F]/90 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white">
              After
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
