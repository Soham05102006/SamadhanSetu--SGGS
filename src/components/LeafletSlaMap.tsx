"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { MarkerClusterGroup } from "leaflet.markercluster";
import { useState } from "react";
import type { SlaState, TalukaMapCase, TalukaMapSummary } from "@/lib/map-service";
import {
  NANDED_CITY_CENTER,
  NANDED_CITY_DEFAULT_ZOOM,
  NANDED_CITY_MAX_ZOOM,
  NANDED_MUNICIPAL_BOUNDARY_GEOJSON,
  NANDED_WARDS_GEOJSON,
} from "@/lib/nanded-gis";

export const SLA_COLORS: Record<SlaState, { fill: string; border: string; label: string }> = {
  BREACHED: { fill: "#DC2626", border: "#991B1B", label: "SLA Breached" },
  APPROACHING: { fill: "#EA580C", border: "#9A3412", label: "Approaching Deadline" },
  MODERATE: { fill: "#CA8A04", border: "#854D0E", label: "Moderate Risk" },
  ON_TRACK: { fill: "#2563EB", border: "#1E40AF", label: "Active & On Track" },
  RESOLVED: { fill: "#16A34A", border: "#166534", label: "Resolved" },
};

const PRIORITY_COLORS: Record<string, string> = {
  CRITICAL: "#DC2626",
  HIGH: "#EA580C",
  MEDIUM: "#CA8A04",
  LOW: "#2563EB",
};

interface LeafletSlaMapProps {
  markers: TalukaMapCase[];
  talukas: TalukaMapSummary[];
  selectedTaluka: string | null;
  onSelectTaluka: (taluka: string | null) => void;
  onSelectCase?: (item: TalukaMapCase | null) => void;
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

function buildMarkerHoverHtml(item: TalukaMapCase): string {
  const color = SLA_COLORS[item.sla_state];
  const timingText = item.is_resolved
    ? "Resolved"
    : item.overdue_days > 0
      ? `${item.overdue_days}d overdue`
      : `${item.remaining_days}d remaining`;

  const resolvedSection = item.is_resolved
    ? `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.35);font-size:10.5px;">
        <div><strong>Resolved By:</strong> ${escapeHtml(item.resolved_by || "Authorized Officer")}</div>
        <div><strong>Resolution Date:</strong> ${escapeHtml(item.resolution_date || "Recorded")}</div>
        <div><strong>Final Decision:</strong> ${escapeHtml(item.final_decision || item.status)}</div>
        <div><strong>Remarks:</strong> ${escapeHtml((item.resolution_remarks || "").slice(0, 90))}</div>
      </div>`
    : `<div style="margin-top:4px;padding-top:4px;border-top:1px solid rgba(148,163,184,0.35);font-size:10.5px;">
        <div><strong>Assigned Officer:</strong> ${escapeHtml(item.assigned_officer_name)}</div>
        <div><strong>Action Status:</strong> ${escapeHtml(item.escalation_status)}</div>
      </div>`;

  const thumbnailSection = item.first_attachment_id
    ? `<div style="margin-top:6px;">
        <img src="/api/attachments/${escapeHtml(item.first_attachment_id)}" alt="Evidence thumbnail" style="width:100%;max-height:90px;object-fit:cover;border-radius:6px;border:1px solid rgba(148,163,184,0.35);" loading="lazy" />
      </div>`
    : "";

  return `
    <div style="min-width:235px;max-width:280px;font-size:11px;line-height:1.35;">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:6px;margin-bottom:3px;">
        <strong style="font-family:monospace;font-size:11.5px;">${escapeHtml(item.grievance_id)}</strong>
        <span style="padding:1px 6px;border-radius:9999px;background:${color.fill};color:#fff;font-weight:600;font-size:9.5px;">
          ${escapeHtml(color.label)}
        </span>
      </div>
      <div style="font-weight:600;margin-bottom:4px;">${escapeHtml(item.title.slice(0, 80))}</div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:2px 8px;font-size:10.5px;">
        <div><strong>Category:</strong> ${escapeHtml(item.subcategory || item.category)}</div>
        <div><strong>Priority:</strong> <span style="color:${PRIORITY_COLORS[item.priority] || "#1E293B"};font-weight:700;">${escapeHtml(item.priority)}</span></div>
        <div><strong>Status:</strong> ${escapeHtml(item.status)}</div>
        <div><strong>Dept:</strong> ${escapeHtml(item.department_name)}</div>
        <div style="grid-column:span 2;"><strong>Location:</strong> ${escapeHtml(item.resolved_address || item.locality)}${item.ward_name ? ` (${escapeHtml(item.ward_name)})` : ""}</div>
        <div><strong>Submitted:</strong> ${escapeHtml(item.submission_date)}</div>
        <div><strong>SLA Due:</strong> ${escapeHtml(item.sla_deadline || "N/A")}</div>
        <div style="grid-column:span 2;"><strong>SLA Timing:</strong> ${escapeHtml(timingText)}</div>
      </div>
      ${resolvedSection}
      ${thumbnailSection}
    </div>
  `;
}

export default function LeafletSlaMap({
  markers,
  talukas,
  selectedTaluka,
  onSelectTaluka,
  onSelectCase,
  onOpenCase,
  isDark,
}: LeafletSlaMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boundaryLayerRef = useRef<L.LayerGroup | null>(null);
  const zoneLayerRef = useRef<L.LayerGroup | null>(null);
  const clusterGroupRef = useRef<MarkerClusterGroup | null>(null);
  const clusterTooltipRef = useRef<L.Tooltip | null>(null);
  const [tileError, setTileError] = useState(false);
  const onOpenCaseRef = useRef(onOpenCase);
  const onSelectTalukaRef = useRef(onSelectTaluka);
  const onSelectCaseRef = useRef(onSelectCase);

  onOpenCaseRef.current = onOpenCase;
  onSelectTalukaRef.current = onSelectTaluka;
  onSelectCaseRef.current = onSelectCase;

  // Initialize Leaflet map restricted exclusively to Nanded-Waghala municipal jurisdiction
  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: NANDED_CITY_CENTER,
      zoom: NANDED_CITY_DEFAULT_ZOOM,
      minZoom: 5,
      maxZoom: NANDED_CITY_MAX_ZOOM,
      zoomControl: false,
      attributionControl: false,
      scrollWheelZoom: true,
    });

    L.control.zoom({ position: "topleft" }).addTo(map);
    L.control
      .attribution({ position: "bottomright", prefix: false })
      .addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a> • SamadhanSetu GIS')
      .addTo(map);

    const tileLayer = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: NANDED_CITY_MAX_ZOOM,
    });
    tileLayer.on("tileerror", () => setTileError(true));
    tileLayer.on("tileload", () => setTileError(false));
    tileLayer.addTo(map);

    // Render authoritative Nanded-Waghala Municipal Boundary & Ward outlines
    const boundaryGroup = L.layerGroup();
    L.geoJSON(NANDED_MUNICIPAL_BOUNDARY_GEOJSON as unknown as GeoJSON.GeoJsonObject, {
      style: {
        color: "#C24A18",
        weight: 3,
        dashArray: "6 4",
        fillColor: "#E06D2B",
        fillOpacity: 0.04,
      },
    }).addTo(boundaryGroup);

    L.geoJSON(NANDED_WARDS_GEOJSON as unknown as GeoJSON.GeoJsonObject, {
      style: {
        color: "#1E40AF",
        weight: 1.2,
        dashArray: "3 3",
        fillColor: "#3B82F6",
        fillOpacity: 0.03,
      },
      onEachFeature: (feature, layer) => {
        const props = feature.properties as { wardCode?: string; wardName?: string; zone?: string } | undefined;
        if (props?.wardName) {
          layer.bindTooltip(
            `<div style="font-size:11px;"><strong>${escapeHtml(props.wardName)}</strong><br/>${escapeHtml(props.wardCode || "")} • ${escapeHtml(props.zone || "")} Zone</div>`,
            { sticky: true, direction: "top", opacity: 0.92 }
          );
        }
      },
    }).addTo(boundaryGroup);

    boundaryGroup.addTo(map);
    boundaryLayerRef.current = boundaryGroup;

    mapRef.current = map;

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      resizeObserver.disconnect();
      if (clusterTooltipRef.current) {
        map.closeTooltip(clusterTooltipRef.current);
        clusterTooltipRef.current = null;
      }
      if (zoneLayerRef.current) {
        zoneLayerRef.current.clearLayers();
        zoneLayerRef.current = null;
      }
      if (clusterGroupRef.current) {
        clusterGroupRef.current.clearLayers();
        clusterGroupRef.current = null;
      }
      map.remove();
      mapRef.current = null;
    };
  }, []);

  // Render Taluka Area Risk Circles (honest centroid risk zones — no invented polygons)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (zoneLayerRef.current) {
      map.removeLayer(zoneLayerRef.current);
      zoneLayerRef.current.clearLayers();
      zoneLayerRef.current = null;
    }

    const zoneGroup = L.layerGroup();
    for (const t of talukas) {
      if (t.approximateLat === null || t.approximateLng === null) continue;
      const color = SLA_COLORS[t.areaRiskLevel];
      const isSelected = selectedTaluka === t.taluka;

      const circle = L.circle([t.approximateLat, t.approximateLng], {
        radius: 9000,
        color: isSelected ? "#0F172A" : color.border,
        weight: isSelected ? 2.5 : 1.2,
        fillColor: color.fill,
        fillOpacity: isSelected ? 0.28 : 0.16,
      });

      circle.bindTooltip(
        `<div style="font-size:11px;line-height:1.4;">
          <strong>${escapeHtml(t.taluka)} Taluka</strong> (${escapeHtml(color.label)})<br/>
          Total: <strong>${t.total}</strong> · Open: <strong>${t.open}</strong> · Resolved: <strong>${t.resolved}</strong><br/>
          Breached: <strong style="color:#DC2626">${t.breached}</strong> (${t.breachRatePct}%) · Approaching: <strong>${t.approaching}</strong>
        </div>`,
        { sticky: true, direction: "top", opacity: 0.96 }
      );

      circle.on("click", () => {
        onSelectTalukaRef.current(t.taluka);
      });

      zoneGroup.addLayer(circle);
    }

    zoneGroup.addTo(map);
    zoneLayerRef.current = zoneGroup;
  }, [talukas, selectedTaluka]);

  // Update markers & cluster layer whenever markers change
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (clusterTooltipRef.current) {
      map.closeTooltip(clusterTooltipRef.current);
      clusterTooltipRef.current = null;
    }

    if (clusterGroupRef.current) {
      map.removeLayer(clusterGroupRef.current as unknown as L.Layer);
      clusterGroupRef.current.clearLayers();
      clusterGroupRef.current = null;
    }

    const clusterGroup = new MarkerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 40,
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

    (clusterGroup as unknown as L.Evented).on("clustermouseover", (ev: unknown) => {
      const layer = (ev as { layer?: { getAllChildMarkers: () => L.Marker[]; getLatLng: () => L.LatLng } }).layer;
      if (!layer) return;
      const children = layer.getAllChildMarkers() as Array<
        L.Marker & { options: { slaState?: SlaState; taluka?: string } }
      >;
      const counts = {
        total: children.length,
        breached: 0,
        approaching: 0,
        moderate: 0,
        onTrack: 0,
        resolved: 0,
      };
      const talukaNames = new Set<string>();
      for (const c of children) {
        if (c.options.taluka) talukaNames.add(c.options.taluka);
        const st = c.options.slaState || "ON_TRACK";
        if (st === "BREACHED") counts.breached += 1;
        else if (st === "APPROACHING") counts.approaching += 1;
        else if (st === "MODERATE") counts.moderate += 1;
        else if (st === "ON_TRACK") counts.onTrack += 1;
        else if (st === "RESOLVED") counts.resolved += 1;
      }

      const header =
        talukaNames.size === 1
          ? `${Array.from(talukaNames)[0]} Cluster`
          : `Regional Cluster (${talukaNames.size} talukas)`;

      const tooltip = L.tooltip({ direction: "top", offset: [0, -14], opacity: 0.96 })
        .setLatLng(layer.getLatLng())
        .setContent(
          `<div style="font-size:11px;line-height:1.45;min-width:175px;">
            <div style="font-weight:700;margin-bottom:3px;">${escapeHtml(header)} · ${counts.total} unique</div>
            <div><span style="color:#DC2626;font-weight:700;">●</span> SLA Breached: <strong>${counts.breached}</strong></div>
            <div><span style="color:#EA580C;font-weight:700;">●</span> Approaching: <strong>${counts.approaching}</strong></div>
            <div><span style="color:#CA8A04;font-weight:700;">●</span> Moderate Risk: <strong>${counts.moderate}</strong></div>
            <div><span style="color:#2563EB;font-weight:700;">●</span> Active &amp; On Track: <strong>${counts.onTrack}</strong></div>
            <div><span style="color:#16A34A;font-weight:700;">●</span> Resolved: <strong>${counts.resolved}</strong></div>
          </div>`
        );

      clusterTooltipRef.current = tooltip;
      tooltip.addTo(map);
    });

    (clusterGroup as unknown as L.Evented).on("clustermouseout", () => {
      if (clusterTooltipRef.current) {
        map.closeTooltip(clusterTooltipRef.current);
        clusterTooltipRef.current = null;
      }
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
        ...({ slaState: item.sla_state, taluka: item.taluka } as Record<string, unknown>),
      });

      marker.bindTooltip(buildMarkerHoverHtml(item), {
        direction: "top",
        offset: [0, -8],
        opacity: 0.97,
      });

      const timingText = item.is_resolved
        ? "Completed"
        : item.overdue_days > 0
          ? `${item.overdue_days}d overdue`
          : `${item.remaining_days}d remaining`;

      const popupEl = document.createElement("div");
      popupEl.className = "min-w-[245px] max-w-[290px] text-xs space-y-2";
      popupEl.innerHTML = `
        <div style="display:flex;align-items:center;justify-content:space-between;gap:8px;">
          <span style="font-weight:700;font-family:monospace;font-size:12px;">${escapeHtml(item.grievance_id)}</span>
          <span style="padding:2px 7px;border-radius:9999px;background:${color.fill};color:#fff;font-weight:600;font-size:10px;">
            ${escapeHtml(color.label)}
          </span>
        </div>
        <div style="font-weight:600;font-size:12px;line-height:1.35;">${escapeHtml(item.title)}</div>
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:4px 8px;font-size:11px;opacity:0.92;">
          <div><strong>Category:</strong> ${escapeHtml(item.subcategory || item.category)}</div>
          <div><strong>Priority:</strong> ${escapeHtml(item.priority)}</div>
          <div><strong>Status:</strong> ${escapeHtml(item.status)}</div>
          <div><strong>Dept:</strong> ${escapeHtml(item.department_name)}</div>
          <div><strong>Officer:</strong> ${escapeHtml(item.assigned_officer_name)}</div>
          <div><strong>Submitted:</strong> ${escapeHtml(item.submission_date)}</div>
          <div><strong>SLA Due:</strong> ${escapeHtml(item.sla_deadline || "N/A")}</div>
          <div><strong>Timing:</strong> ${escapeHtml(timingText)}</div>
        </div>
        ${
          item.is_resolved
            ? `<div style="font-size:10.5px;border-top:1px solid rgba(148,163,184,0.3);padding-top:5px;">
                <div><strong>Resolved By:</strong> ${escapeHtml(item.resolved_by || "Authorized Officer")} (${escapeHtml(item.resolution_date || "Recorded")})</div>
                <div><strong>Decision:</strong> ${escapeHtml(item.final_decision || item.status)}</div>
              </div>`
            : `<div style="font-size:10.5px;border-top:1px solid rgba(148,163,184,0.3);padding-top:5px;">
                <div><strong>Escalation:</strong> ${escapeHtml(item.escalation_status)}</div>
              </div>`
        }
        <div style="font-size:10px;opacity:0.78;">
          <strong>Location:</strong> ${escapeHtml(item.resolved_address || item.locality)}${item.ward_name ? ` (${escapeHtml(item.ward_name)})` : ""}
          ${item.location_precision === "VERIFIED_GPS" && item.approximate_lat !== null && item.approximate_lng !== null ? ` • ${item.approximate_lat.toFixed(5)}, ${item.approximate_lng.toFixed(5)}` : ""}
        </div>
      `;

      const actionBtn = document.createElement("button");
      actionBtn.type = "button";
      actionBtn.textContent = "View Full Complaint ->";
      actionBtn.style.cssText =
        "width:100%;margin-top:6px;padding:6px 10px;border-radius:8px;background:#1E40AF;color:#fff;font-weight:600;font-size:11px;border:none;cursor:pointer;";
      actionBtn.addEventListener("click", () => {
        onOpenCaseRef.current(item.grievance_id);
      });
      popupEl.appendChild(actionBtn);

      marker.bindPopup(popupEl, { maxWidth: 310 });
      marker.on("click", () => {
        onSelectTalukaRef.current(item.taluka);
        onSelectCaseRef.current?.(item);
      });

      clusterGroup.addLayer(marker);
    }

    map.addLayer(clusterGroup as unknown as L.Layer);
    clusterGroupRef.current = clusterGroup;

    // Fit initial/filtered map view to relevant complaint markers
    if (!selectedTaluka && markers.length > 0) {
      const validPoints = markers
        .filter((m) => typeof m.approximate_lat === "number" && typeof m.approximate_lng === "number")
        .map((m) => [m.approximate_lat as number, m.approximate_lng as number] as [number, number]);
      if (validPoints.length === 1) {
        map.flyTo(validPoints[0], 14, { duration: 0.4 });
      } else if (validPoints.length > 1) {
        const bounds = L.latLngBounds(validPoints);
        map.fitBounds(bounds, { padding: [44, 44], maxZoom: 13 });
      }
    }
  }, [markers, selectedTaluka]);

  // Smooth drill-down when selectedTaluka changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (!selectedTaluka) {
      const validPoints = markers
        .filter((m) => typeof m.approximate_lat === "number" && typeof m.approximate_lng === "number")
        .map((m) => [m.approximate_lat as number, m.approximate_lng as number] as [number, number]);
      if (validPoints.length > 1) {
        map.fitBounds(L.latLngBounds(validPoints), { padding: [44, 44], maxZoom: 13 });
      } else if (validPoints.length === 1) {
        map.flyTo(validPoints[0], 14, { duration: 0.4 });
      } else {
        map.flyTo(NANDED_CITY_CENTER, NANDED_CITY_DEFAULT_ZOOM, { duration: 0.5 });
      }
      return;
    }

    const match = talukas.find((t) => t.taluka === selectedTaluka);
    if (match && match.approximateLat !== null && match.approximateLng !== null) {
      map.flyTo([match.approximateLat, match.approximateLng], 13, { duration: 0.5 });
    }
  }, [selectedTaluka, talukas, markers]);

  return (
    <div
      className={`relative w-full h-full min-h-[460px] rounded-lg overflow-hidden border border-[#E2E8F0] dark:border-slate-700 ${
        isDark ? "officer-map-dark" : ""
      }`}
    >
      <div
        ref={containerRef}
        className="w-full h-full z-0"
        aria-label="SamadhanSetu Municipal & Regional GIS Grievance Map"
      />
      {tileError && (
        <div className="absolute bottom-10 left-3 z-[400] px-2.5 py-1.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] font-medium text-amber-900 shadow-sm">
          OpenStreetMap tiles temporarily unavailable — markers and municipal boundaries remain active.
        </div>
      )}
      <button
        type="button"
        onClick={() => {
          onSelectTaluka(null);
          onSelectCase?.(null);
          const map = mapRef.current;
          if (!map) return;
          const validPoints = markers
            .filter((m) => typeof m.approximate_lat === "number" && typeof m.approximate_lng === "number")
            .map((m) => [m.approximate_lat as number, m.approximate_lng as number] as [number, number]);
          if (validPoints.length > 1) {
            map.fitBounds(L.latLngBounds(validPoints), { padding: [44, 44], maxZoom: 13 });
          } else if (validPoints.length === 1) {
            map.flyTo(validPoints[0], 14, { duration: 0.5 });
          } else {
            map.flyTo(NANDED_CITY_CENTER, NANDED_CITY_DEFAULT_ZOOM, { duration: 0.5 });
          }
        }}
        className="absolute top-3 right-3 z-[400] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/95 text-[#0F172A] border border-[#CBD5E1] shadow-sm hover:bg-[#F8FAFC] dark:bg-slate-900/95 dark:text-slate-100 dark:border-slate-700 dark:hover:bg-slate-800"
      >
        Fit All Markers
      </button>
    </div>
  );
}
