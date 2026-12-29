"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  BarChart3,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Inbox,
  LineChart,
  Maximize2,
  Minimize2,
  Percent,
  TrendingUp,
} from "lucide-react";

export interface TrendPoint {
  period: string;
  intake: number;
  resolved: number;
  breached?: number;
}

type ChartType = "bar" | "line" | "area";

const MONTH_NAMES = [
  "Jan", "Feb", "Mar", "Apr", "May", "Jun",
  "Jul", "Aug", "Sep", "Oct", "Nov", "Dec",
];

function formatPeriodLabel(period: string): string {
  const m = /^(\d{4})-(\d{2})$/.exec(period.trim());
  if (m) {
    const idx = Number(m[2]) - 1;
    if (idx >= 0 && idx < 12) return `${MONTH_NAMES[idx]} ${m[1]}`;
  }
  return period;
}

function niceCeil(val: number): number {
  if (val <= 0) return 10;
  const exp = Math.pow(10, Math.floor(Math.log10(val)));
  const norm = val / exp;
  if (norm <= 1) return exp;
  if (norm <= 2) return 2 * exp;
  if (norm <= 5) return 5 * exp;
  return 10 * exp;
}

export function IntakeResolvedChart({
  trends,
  granularity,
}: {
  trends: TrendPoint[];
  granularity: string;
}) {
  const wrapperRef = useRef<HTMLDivElement | null>(null);
  const [chartType, setChartType] = useState<ChartType>("bar");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  const sorted = useMemo(
    () => [...trends].sort((a, b) => a.period.localeCompare(b.period)),
    [trends]
  );

  const stats = useMemo(() => {
    const totalIntake = sorted.reduce((sum, p) => sum + (Number(p.intake) || 0), 0);
    const totalResolved = sorted.reduce((sum, p) => sum + (Number(p.resolved) || 0), 0);
    const rate = totalIntake > 0 ? Math.round((totalResolved / totalIntake) * 1000) / 10 : 0;
    return { totalIntake, totalResolved, rate };
  }, [sorted]);

  const rawMax = useMemo(
    () => Math.max(0, ...sorted.flatMap((p) => [p.intake || 0, p.resolved || 0])),
    [sorted]
  );
  const yMax = niceCeil(rawMax);
  const yTicks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(yMax * f));
  const activePoint = hoveredIdx !== null ? sorted[hoveredIdx] ?? null : null;

  function handleExportCsv() {
    const header = ["Period", "Label", "Intake", "Resolved", "Difference", "ResolutionRatePct"];
    const rows = sorted.map((p) => {
      const intake = Number(p.intake) || 0;
      const resolved = Number(p.resolved) || 0;
      const rate = intake > 0 ? ((resolved / intake) * 100).toFixed(1) : "0.0";
      return [p.period, `"${formatPeriodLabel(p.period)}"`, intake, resolved, intake - resolved, rate].join(",");
    });
    const blob = new Blob([[header.join(","), ...rows].join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `intake-vs-resolved-${granularity.toLowerCase()}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function handleDownloadPng() {
    if (sorted.length === 0) return;
    const colW = 76;
    const padL = 56;
    const padR = 28;
    const padT = 64;
    const padB = 64;
    const plotH = 260;
    const width = Math.max(760, padL + padR + sorted.length * colW);
    const height = padT + plotH + padB;

    const canvas = document.createElement("canvas");
    canvas.width = width * 2;
    canvas.height = height * 2;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.scale(2, 2);

    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = "#0F172A";
    ctx.font = "bold 16px system-ui, sans-serif";
    ctx.fillText(`Intake vs Resolved (${granularity})`, padL, 28);
    ctx.fillStyle = "#64748B";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(
      `Total Intake: ${stats.totalIntake}   |   Resolved: ${stats.totalResolved}   |   Rate: ${stats.rate}%`,
      padL,
      48
    );

    ctx.strokeStyle = "#E2E8F0";
    ctx.lineWidth = 1;
    for (const tick of yTicks) {
      const y = padT + plotH - (tick / yMax) * plotH;
      ctx.beginPath();
      ctx.moveTo(padL, y);
      ctx.lineTo(width - padR, y);
      ctx.stroke();
      ctx.fillStyle = "#64748B";
      ctx.font = "11px system-ui, sans-serif";
      ctx.textAlign = "right";
      ctx.fillText(String(tick), padL - 8, y + 4);
    }

    const step = (width - padL - padR) / sorted.length;
    const bw = Math.min(20, step * 0.32);
    sorted.forEach((p, i) => {
      const cx = padL + step * i + step / 2;
      const ih = (p.intake / yMax) * plotH;
      const rh = (p.resolved / yMax) * plotH;
      ctx.fillStyle = "#2563EB";
      ctx.fillRect(cx - bw - 2, padT + plotH - ih, bw, ih);
      ctx.fillStyle = "#059669";
      ctx.fillRect(cx + 2, padT + plotH - rh, bw, rh);
      ctx.fillStyle = "#475569";
      ctx.font = "10.5px system-ui, sans-serif";
      ctx.textAlign = "center";
      ctx.fillText(formatPeriodLabel(p.period), cx, padT + plotH + 22);
    });

    const a = document.createElement("a");
    a.href = canvas.toDataURL("image/png");
    a.download = `intake-vs-resolved-${granularity.toLowerCase()}.png`;
    a.click();
  }

  function handleToggleFullscreen() {
    if (!document.fullscreenElement) wrapperRef.current?.requestFullscreen?.().catch(() => {});
    else document.exitFullscreen?.().catch(() => {});
  }

  const colMinWidth = 68;
  const svgW = Math.max(520, sorted.length * colMinWidth);
  const svgH = 220;
  const padL = 40;
  const padR = 16;
  const padT = 16;
  const padB = 34;
  const plotW = svgW - padL - padR;
  const plotH = svgH - padT - padB;
  const stepX = sorted.length > 0 ? plotW / sorted.length : plotW;

  const intakeCoords = sorted.map((p, i) => ({
    x: padL + stepX * i + stepX / 2,
    y: padT + plotH - ((p.intake || 0) / yMax) * plotH,
  }));
  const resolvedCoords = sorted.map((p, i) => ({
    x: padL + stepX * i + stepX / 2,
    y: padT + plotH - ((p.resolved || 0) / yMax) * plotH,
  }));

  const makePath = (pts: Array<{ x: number; y: number }>) =>
    pts.map((pt, i) => `${i === 0 ? "M" : "L"}${pt.x},${pt.y}`).join(" ");

  const makeArea = (pts: Array<{ x: number; y: number }>) =>
    pts.length > 0
      ? `${makePath(pts)} L${pts[pts.length - 1].x},${padT + plotH} L${pts[0].x},${padT + plotH} Z`
      : "";

  return (
    <div
      ref={wrapperRef}
      className={`min-w-0 h-full bg-white rounded-2xl border border-[#E6D9C9] p-4 sm:p-5 flex flex-col justify-between gap-4 shadow-2xs ${
        isFullscreen ? "overflow-y-auto rounded-none border-0" : ""
      }`}
    >
      {/* Header + Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h3 className="text-sm font-bold text-[#25221F] flex items-center gap-1.5">
            <TrendingUp className="w-4 h-4 text-[#C65325] shrink-0" />
            <span>Intake vs Resolved ({granularity})</span>
          </h3>
          <div className="flex flex-wrap items-center gap-3 text-[11px] text-[#64748B] mt-1">
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-sm bg-[#2563EB]" /> Intake
            </span>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-sm bg-emerald-600" /> Resolved
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <div className="inline-flex rounded-lg bg-[#F1F5F9] p-0.5 border border-[#E2E8F0]" role="group" aria-label="Chart type">
            {(
              [
                { id: "bar", label: "Bar", icon: BarChart3 },
                { id: "line", label: "Line", icon: LineChart },
                { id: "area", label: "Area", icon: Activity },
              ] as const
            ).map((opt) => {
              const Icon = opt.icon;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setChartType(opt.id)}
                  aria-pressed={chartType === opt.id}
                  className={`min-h-[28px] px-2 py-1 rounded-md text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition ${
                    chartType === opt.id
                      ? "bg-white text-[#2563EB] shadow-2xs"
                      : "text-[#64748B] hover:text-[#0F172A]"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  <span className="hidden xs:inline">{opt.label}</span>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={handleDownloadPng}
            title="Download PNG"
            className="min-h-[30px] px-2 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">PNG</span>
          </button>

          <button
            type="button"
            onClick={handleExportCsv}
            title="Export CSV"
            className="min-h-[30px] px-2 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">CSV</span>
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title={isFullscreen ? "Exit fullscreen" : "Fullscreen"}
            className="min-h-[30px] px-2 py-1 rounded-lg border border-[#E2E8F0] bg-[#F8FAFC] hover:bg-[#F1F5F9] text-[#334155] text-[11px] font-semibold inline-flex items-center justify-center cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Compact Summary Strip */}
      <div className="grid grid-cols-3 gap-2 sm:gap-3">
        <div className="rounded-lg bg-[#EAF2FF] border border-[#BFDBFE] px-2.5 sm:px-3 py-2 min-w-0">
          <div className="text-[10px] sm:text-[11px] font-semibold text-[#1E40AF] flex items-center gap-1 truncate">
            <Inbox className="w-3 h-3 shrink-0" /> Total Intake
          </div>
          <div className="text-base sm:text-lg font-bold text-[#1E3A8A] tabular-nums mt-0.5">{stats.totalIntake}</div>
        </div>
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-2.5 sm:px-3 py-2 min-w-0">
          <div className="text-[10px] sm:text-[11px] font-semibold text-emerald-800 flex items-center gap-1 truncate">
            <CheckCircle2 className="w-3 h-3 shrink-0" /> Resolved
          </div>
          <div className="text-base sm:text-lg font-bold text-emerald-800 tabular-nums mt-0.5">{stats.totalResolved}</div>
        </div>
        <div className="rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] px-2.5 sm:px-3 py-2 min-w-0">
          <div className="text-[10px] sm:text-[11px] font-semibold text-[#475569] flex items-center gap-1 truncate">
            <Percent className="w-3 h-3 shrink-0" /> Rate
          </div>
          <div className="text-base sm:text-lg font-bold text-[#0F172A] tabular-nums mt-0.5">{stats.rate}%</div>
        </div>
      </div>

      {/* Hover / Tap Tooltip Banner */}
      <div className="min-h-[34px] px-3 py-1.5 rounded-lg bg-[#F8FAFC] border border-[#E2E8F0] flex flex-wrap items-center justify-between gap-2 text-[11px]">
        {activePoint ? (
          <>
            <span className="font-bold text-[#0F172A]">{formatPeriodLabel(activePoint.period)}</span>
            <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
              <span>Intake: <strong className="text-[#2563EB]">{activePoint.intake}</strong></span>
              <span>Resolved: <strong className="text-emerald-700">{activePoint.resolved}</strong></span>
              <span>
                Diff:{" "}
                <strong className="text-amber-700">
                  {activePoint.intake - activePoint.resolved >= 0 ? "+" : ""}
                  {activePoint.intake - activePoint.resolved}
                </strong>
              </span>
              <span>
                Rate:{" "}
                <strong className="text-[#0F172A]">
                  {activePoint.intake > 0
                    ? `${Math.round((activePoint.resolved / activePoint.intake) * 1000) / 10}%`
                    : "0%"}
                </strong>
              </span>
            </div>
          </>
        ) : (
          <span className="text-[#64748B]">Hover or tap any bar/point to view intake, resolved, difference &amp; rate.</span>
        )}
      </div>

      {/* Chart Area */}
      {sorted.length === 0 ? (
        <div className="py-12 text-center text-xs text-[#64748B] border border-dashed border-[#E2E8F0] rounded-lg">
          No trend data available for the selected date range.
        </div>
      ) : (
        <div className="overflow-x-auto pb-1">
          {chartType === "bar" ? (
            <div className="relative flex flex-col justify-end" style={{ minWidth: `${Math.max(320, sorted.length * 62)}px` }}>
              <div className="relative h-52 pl-9 pr-2">
                {yTicks.map((tick) => (
                  <div key={tick} className="absolute left-0 right-2 flex items-center" style={{ bottom: `${(tick / yMax) * 100}%` }}>
                    <span className="w-8 text-right pr-2 text-[10px] text-[#64748B] tabular-nums -translate-y-1/2">{tick}</span>
                    <div className="flex-1 border-t border-slate-200 border-dashed" />
                  </div>
                ))}
                <div className="relative z-10 h-full flex items-end gap-2 pl-2">
                  {sorted.map((p, idx) => (
                    <button
                      key={p.period}
                      type="button"
                      onMouseEnter={() => setHoveredIdx(idx)}
                      onFocus={() => setHoveredIdx(idx)}
                      onClick={() => setHoveredIdx(idx)}
                      aria-label={`${formatPeriodLabel(p.period)}: Intake ${p.intake}, Resolved ${p.resolved}`}
                      className={`flex-1 min-w-[50px] h-full flex items-end justify-center gap-1 rounded-t-md transition-colors cursor-pointer ${
                        hoveredIdx === idx ? "bg-[#EAF2FF]/70" : "hover:bg-[#F8FAFC]"
                      }`}
                    >
                      <div
                        className="w-3.5 sm:w-4 rounded-t-[4px] bg-[#2563EB] transition-all duration-300"
                        style={{ height: p.intake > 0 ? `${Math.max(3, (p.intake / yMax) * 100)}%` : "0%" }}
                      />
                      <div
                        className="w-3.5 sm:w-4 rounded-t-[4px] bg-emerald-600 transition-all duration-300"
                        style={{ height: p.resolved > 0 ? `${Math.max(3, (p.resolved / yMax) * 100)}%` : "0%" }}
                      />
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex items-center gap-2 pl-11 pr-2 pt-2">
                {sorted.map((p, idx) => (
                  <span
                    key={p.period}
                    className={`flex-1 min-w-[50px] text-center text-[10px] whitespace-nowrap ${
                      hoveredIdx === idx ? "font-bold text-[#2563EB]" : "text-[#64748B]"
                    }`}
                  >
                    {formatPeriodLabel(p.period)}
                  </span>
                ))}
              </div>
            </div>
          ) : (
            <svg viewBox={`0 0 ${svgW} ${svgH}`} className="w-full h-[220px] block" style={{ minWidth: `${svgW}px` }} role="img" aria-label={`Intake vs Resolved ${chartType} chart`}>
              {yTicks.map((tick) => {
                const y = padT + plotH - (tick / yMax) * plotH;
                return (
                  <g key={tick}>
                    <line x1={padL} x2={svgW - padR} y1={y} y2={y} stroke="#E2E8F0" strokeDasharray="3 3" />
                    <text x={padL - 8} y={y + 3} textAnchor="end" fontSize="10" fill="#64748B">{tick}</text>
                  </g>
                );
              })}

              {chartType === "area" && (
                <>
                  <path d={makeArea(intakeCoords)} fill="#2563EB" fillOpacity="0.12" />
                  <path d={makeArea(resolvedCoords)} fill="#059669" fillOpacity="0.14" />
                </>
              )}

              <path d={makePath(intakeCoords)} fill="none" stroke="#2563EB" strokeWidth="2.5" strokeLinejoin="round" />
              <path d={makePath(resolvedCoords)} fill="none" stroke="#059669" strokeWidth="2.5" strokeLinejoin="round" />

              {sorted.map((p, i) => {
                const pi = intakeCoords[i];
                const pr = resolvedCoords[i];
                const isActive = hoveredIdx === i;
                return (
                  <g key={p.period} onMouseEnter={() => setHoveredIdx(i)} onClick={() => setHoveredIdx(i)} style={{ cursor: "pointer" }}>
                    {isActive && <line x1={pi.x} x2={pi.x} y1={padT} y2={padT + plotH} stroke="#94A3B8" strokeDasharray="2 2" />}
                    <circle cx={pi.x} cy={pi.y} r={isActive ? 5 : 3.5} fill="#2563EB" stroke="#FFFFFF" strokeWidth="1.5" />
                    <circle cx={pr.x} cy={pr.y} r={isActive ? 5 : 3.5} fill="#059669" stroke="#FFFFFF" strokeWidth="1.5" />
                    <text x={pi.x} y={svgH - 12} textAnchor="middle" fontSize="10" fontWeight={isActive ? "700" : "400"} fill={isActive ? "#2563EB" : "#64748B"}>
                      {formatPeriodLabel(p.period)}
                    </text>
                  </g>
                );
              })}
            </svg>
          )}
        </div>
      )}
    </div>
  );
}

/** Crisp SVG Donut Chart for Complaint Status Distribution */
export function StatusDonutChart({
  segments,
  loading = false,
  error = null,
}: {
  segments: Array<{ label: string; value: number; color: string }>;
  loading?: boolean;
  error?: string | null;
}) {
  if (error) {
    return (
      <div className="rounded-lg border border-rose-200 dark:border-rose-800 bg-rose-50 dark:bg-rose-950/40 p-3 text-xs text-rose-800 dark:text-rose-200">
        {error}
      </div>
    );
  }

  if (loading && segments.every((s) => s.value === 0)) {
    return (
      <div className="flex flex-col sm:flex-row items-center gap-4 animate-pulse">
        <div className="w-28 h-28 rounded-full border-[14px] border-slate-200 dark:border-slate-700 shrink-0" />
        <div className="flex-1 w-full space-y-2">
          <div className="h-3 rounded bg-slate-200 dark:bg-slate-700 w-3/4" />
          <div className="h-3 rounded bg-slate-200 dark:bg-slate-700 w-2/3" />
          <div className="h-3 rounded bg-slate-200 dark:bg-slate-700 w-1/2" />
        </div>
      </div>
    );
  }

  const total = segments.reduce((sum, s) => sum + Math.max(0, s.value), 0);
  const r = 46;
  const c = 2 * Math.PI * r;
  let offset = 0;

  if (total === 0) {
    return (
      <div className="flex flex-col sm:flex-row items-center gap-4">
        <div className="relative w-28 h-28 shrink-0">
          <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" role="img" aria-label="Complaint status distribution donut chart">
            <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" className="text-slate-200 dark:text-slate-700" strokeWidth="16" />
          </svg>
          <div className="absolute inset-0 flex flex-col items-center justify-center">
            <span className="text-lg font-bold text-[#0F172A] dark:text-slate-100 tabular-nums leading-none">0</span>
            <span className="text-[10px] font-medium text-[#64748B] dark:text-slate-400 mt-0.5">Total</span>
          </div>
        </div>
        <div className="text-xs text-[#64748B] dark:text-slate-400">
          No complaints match the current filters.
        </div>
      </div>
    );
  }

  return (
    <div className={`flex flex-col sm:flex-row items-center gap-4 transition-opacity ${loading ? "opacity-60" : "opacity-100"}`}>
      <div className="relative w-28 h-28 shrink-0">
        <svg viewBox="0 0 120 120" className="w-full h-full -rotate-90" role="img" aria-label="Complaint status distribution donut chart">
          <circle cx="60" cy="60" r={r} fill="none" stroke="currentColor" className="text-slate-100 dark:text-slate-800" strokeWidth="16" />
          {segments
            .filter((s) => s.value > 0)
            .map((s) => {
              const len = Math.min(c, (s.value / total) * c);
              const gap = Math.max(0, c - len);
              const el = (
                <circle
                  key={s.label}
                  cx="60"
                  cy="60"
                  r={r}
                  fill="none"
                  stroke={s.color}
                  strokeWidth="16"
                  strokeDasharray={`${len} ${gap}`}
                  strokeDashoffset={-offset}
                />
              );
              offset += len;
              return el;
            })}
        </svg>
        <div className="absolute inset-0 flex flex-col items-center justify-center">
          <span className="text-lg font-bold text-[#0F172A] dark:text-slate-100 tabular-nums leading-none">{total}</span>
          <span className="text-[10px] font-medium text-[#64748B] dark:text-slate-400 mt-0.5">Total</span>
        </div>
      </div>

      <div className="flex-1 w-full space-y-1.5 text-xs">
        {segments.map((s) => {
          const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
          return (
            <div key={s.label} className="space-y-0.5">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-[#334155] dark:text-slate-300 font-medium truncate">
                  <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: s.color }} />
                  {s.label}
                </span>
                <span className="font-bold text-[#0F172A] dark:text-slate-100 tabular-nums shrink-0">
                  {s.value} <span className="font-normal text-[#64748B] dark:text-slate-400">({pct}%)</span>
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#F1F5F9] dark:bg-slate-800 overflow-hidden">
                <div className="h-full rounded-full transition-all duration-300" style={{ width: `${pct}%`, backgroundColor: s.color }} />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
