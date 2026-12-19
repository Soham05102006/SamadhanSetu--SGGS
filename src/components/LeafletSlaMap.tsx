"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { MarkerClusterGroup } from "leaflet.markercluster";
import type { SlaState, TalukaMapCase, TalukaMapSummary } from "@/lib/map-service";

export const SLA_COLORS: Record<SlaState, { fill: string; border: string; label: string }> = {
  BREACHED: { fill: "#DC2626", border: "#991B1B", label: "SLA Breached" },
  APPROACHING: { fill: "#EA580C", border: "#9A3412", label: "Approaching Deadline" },
  MODERATE: { fill: "#CA8A04", border: "#854D0E", label: "Moderate Risk" },
  ON_TRACK: { fill: "#2563EB", border: "#1E40AF", label: "Active & On Track" },
  RESOLVED: { fill: "#16A34A", border: "#166534", label: "Resolved" },
};

const NANDED_CENTER: [number, number] = [19.1538, 77.52];
const NANDED_DEFAULT_ZOOM = 9;

interface LeafletSlaMapProps {
  markers: TalukaMapCase[];
  talukas: TalukaMapSummary[];
  selectedTaluka: string | null;
  onSelectTaluka: (taluka: string | null) => void;
  onOpenCase: (grievanceId: string) => void;
  isDark: boolean;
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function getWorstSlaSeverity(states: SlaState[]): SlaState {
  if (states.includes("BREACHED")) return "BREACHED";
  if (states.includes("APPROACHING")) return "APPROACHING";
  if (states.includes("MODERATE")) return "MODERATE";
  if (states.includes("ON_TRACK")) return "ON_TRACK";
  return "RESOLVED";
}

export default function LeafletSlaMap({
  markers,
  talukas,
  selectedTaluka,
  onSelectTaluka,
  onOpenCase,
  isDark,
}: LeafletSlaMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterGroupRef = useRef<MarkerClusterGroup | null>(null);
  const onOpenCaseRef = useRef(onOpenCase);
  const onSelectTalukaRef = useRef(onSelectTaluka);

  onOpenCaseRef.current = onOpenCase;
  onSelectTalukaRef.current = onSelectTaluka;

  // Initialize Leaflet map once
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: NANDED_CENTER,
      zoom: NANDED_DEFAULT_ZOOM,
      minZoom: 7,
      maxZoom: 16,
      zoomControl: false,
      scrollWheelZoom: true,
    });

    L.control.zoom({ position: "topleft" }).addTo(map);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors',
      maxZoom: 18,
    }).addTo(map);

    mapRef.current = map;

    return () => {
      if (clusterGroupRef.current) {
        clusterGroupRef.current.clearLayers();
        clusterGroupRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Update markers & cluster layer whenever markers change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (clusterGroupRef.current) {
      map.removeLayer(clusterGroupRef.current as unknown as L.Layer);
      clusterGroupRef.current.clearLayers();
      clusterGroupRef.current = null;
    }

    const clusterGroup = new MarkerClusterGroup({
      maxClusterRadius: 38,
      spiderfyOnMaxZoom: true,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: true,
      iconCreateFunction: (cluster) => {
        const childMarkers = cluster.getAllChildMarkers() as Array<
          L.Marker & { options: { slaState?: SlaState } }
        >;
        const states = childMarkers.map((m) => m.options.slaState || "ON_TRACK");
        const worst = getWorstSlaSeverity(states);
        const color = SLA_COLORS[worst];
        const count = cluster.getChildCount();
        const size = count >= 100 ? 44 : count >= 20 ? 38 : 34;

        return L.divIcon({
          html: `<div style="
            width:${size}px;
            height:${size}px;
            border-radius:9999px;
            background:${color.fill};
            border:3px solid #FFFFFF;
            box-shadow:0 3px 10px rgba(15,23,42,0.35);
            color:#FFFFFF;
            font-weight:700;
            font-size:${count >= 100 ? 11 : 12}px;
            display:flex;
            align-items:center;
            justify-content:center;
            font-family:system-ui,sans-serif;
          ">${count}</div>`,
          className: "sla-cluster-icon",
          iconSize: L.point(size, size),
        });
      },
    });

    for (const item of markers) {
      if (item.approximate_lat === null || item.approximate_lng === null) continue;
      const color = SLA_COLORS[item.sla_state];
      const isCritical = item.priority === "CRITICAL";

      const icon = L.divIcon({
        html: `<div style="
          width:${isCritical ? 16 : 13}px;
          height:${isCritical ? 16 : 13}px;
          border-radius:9999px;
          background:${color.fill};
          border:2.5px solid #FFFFFF;
          box-shadow:0 2px 6px rgba(15,23,42,0.4);
        "></div>`,
        className: "sla-point-icon",
        iconSize: L.point(isCritical ? 16 : 13, isCritical ? 16 : 13),
        iconAnchor: L.point(isCritical ? 8 : 6.5, isCritical ? 8 : 6.5),
      });

      const marker = L.marker([item.approximate_lat, item.approximate_lng], {
        icon,
        // custom metadata for cluster coloring
        ...({ slaState: item.sla_state } as Record<string, unknown>),
      });

      const timingText =
        item.sla_state === "RESOLVED"
          ? "Completed"
          : item.overdue_days > 0
            ? `${item.overdue_days}d overdue`
            : `${Math.max(0, item.remaining_days)}d remaining`;

      const popupEl = document.createElement("div");
      popupEl.className = "min-w-[240px] max-w-[280px] text-xs space-y-2";
      popupEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-weight:700;font-family:monospace;font-size:12px;">${escapeHtml(item.grievance_id)}</span>
          <span style="padding:2px 7px;border-radius:9999px;background:${color.fill};color:#fff;font-weight:600;font-size:10px;">
            ${escapeHtml(color.label)}
          </span>
        </div>
        <div style="font-weight:600;font-size:12px;line-height:1.35;">${escapeHtml(item.title)}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;font-size:11px;opacity:0.9;">
          <div><strong>Category:</strong> ${escapeHtml(item.subcategory || item.category)}</div>
          <div><strong>Priority:</strong> ${escapeHtml(item.priority)}</div>
          <div><strong>Status:</strong> ${escapeHtml(item.status)}</div>
          <div><strong>Dept:</strong> ${escapeHtml(item.department_name)}</div>
          <div><strong>Officer:</strong> ${escapeHtml(item.assigned_officer_name)}</div>
          <div><strong>Submitted:</strong> ${escapeHtml(item.submission_date)}</div>
          <div><strong>SLA Due:</strong> ${escapeHtml(item.sla_deadline || "N/A")}</div>
          <div><strong>Timing:</strong> ${escapeHtml(timingText)}</div>
        </div>
        <div style="font-size:10px;opacity:0.78;border-top:1px solid rgba(148,163,184,0.3);padding-top:5px;">
          <div><strong>Escalation:</strong> ${escapeHtml(item.escalation_status)}</div>
          <div><strong>Location:</strong> ${escapeHtml(item.taluka)} · ${escapeHtml(item.locality)} (Approx. Taluka Centroid)</div>
        </div>
      `;

      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.textContent = "View Details ->";
      actionBtn.style.cssText =
        "width:100%;margin-top:6px;padding:6px 10px;border-radius:8px;background:#1E40AF;color:#fff;font-weight:600;font-size:11px;border:none;cursor:pointer;";
      actionBtn.addEventListener("click", () => {
        onOpenCaseRef.current(item.grievance_id);
      });
      popupEl.appendChild(actionBtn);

      marker.bindPopup(popupEl, { maxWidth: 300 });
      marker.on("click", () => {
        onSelectTalukaRef.current(item.taluka);
      });

      clusterGroup.addLayer(marker);
    }

    map.addLayer(clusterGroup as unknown as L.Layer);
    clusterGroupRef.current = clusterGroup;
  }, [markers]);

  // Smooth drill-down when selectedTaluka changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedTaluka) {
      map.flyTo(NANDED_CENTER, NANDED_DEFAULT_ZOOM, { duration: 0.5 });
      return;
    }

    const match = talukas.find((t) => t.taluka === selectedTaluka);
    if (match && match.approximateLat !== null && match.approximateLng !== null) {
      map.flyTo([match.approximateLat, match.approximateLng], 12, { duration: 0.5 });
    }
  }, [selectedTaluka, talukas]);

  return (
    <div className={`relative w-full h-[430px] rounded-xl overflow-hidden border border-[#E2E8F0] dark:border-slate-700 ${isDark ? "officer-map-dark" : ""}`}>
      <div ref={containerRef} className="w-full h-full z-0" aria-label="Interactive SLA Risk and Incident Geographical Map" />
      <button
        type="button"
        onClick={() => {
          onSelectTaluka(null);
          mapRef.current?.flyTo(NANDED_CENTER, NANDED_DEFAULT_ZOOM, { duration: 0.5 });
        }}
        className="absolute top-3 right-3 z-[400] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/95 text-[#0F172A] border border-[#CBD5E1] shadow-sm hover:bg-[#F8FAFC] dark:bg-slate-900/95 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Reset District View
      </button>
    </div>
  );
}
