"use client";

import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import { MarkerClusterGroup } from "leaflet.markercluster";
import {
  Building2,
  ExternalLink,
  GitMerge,
  Layers,
  MapPin,
  X,
  ZoomIn,
} from "lucide-react";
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

export interface IncidentMapCluster {
  incident_id: string;
  complaint_count: number;
  department_name: string;
  locality: string;
  status: string;
  lat: number;
  lng: number;
}

type ActivePopupState =
  | {
      kind: "complaint";
      item: TalukaMapCase;
      latlng: [number, number];
    }
  | {
      kind: "cluster";
      title: string;
      incidentId?: string | null;
      department: string;
      location: string;
      totalCount: number;
      statusLabel?: string;
      items: TalukaMapCase[];
      latlng: [number, number];
      bounds?: L.LatLngBounds;
    }
  | null;

interface LeafletSlaMapProps {
  markers: TalukaMapCase[];
  talukas: TalukaMapSummary[];
  selectedTaluka: string | null;
  onSelectTaluka: (taluka: string | null) => void;
  onSelectCase?: (item: TalukaMapCase | null) => void;
  onOpenCase: (grievanceId: string) => void;
  isDark: boolean;
  showHeatmap?: boolean;
  showIncidentClusters?: boolean;
  incidentClusters?: IncidentMapCluster[];
  heightClass?: string;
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
  showHeatmap = false,
  showIncidentClusters = true,
  incidentClusters = [],
  heightClass = "min-h-[520px]",
}: LeafletSlaMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const heatLayerRef = useRef<L.LayerGroup | null>(null);
  const incidentLayerRef = useRef<L.LayerGroup | null>(null);
  const highlightLayerRef = useRef<L.LayerGroup | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const boundaryLayerRef = useRef<L.LayerGroup | null>(null);
  const zoneLayerRef = useRef<L.LayerGroup | null>(null);
  const clusterGroupRef = useRef<MarkerClusterGroup | null>(null);
  const clusterTooltipRef = useRef<L.Tooltip | null>(null);
  const markersRef = useRef<TalukaMapCase[]>(markers);
  markersRef.current = markers;

  const [tileError, setTileError] = useState(false);
  const [activePopup, setActivePopup] = useState<ActivePopupState>(null);
  const [selectedGrievanceId, setSelectedGrievanceId] = useState<string | null>(null);
  const [popupCoords, setPopupCoords] = useState<{ left: number; top: number; maxHeight: number }>({
    left: 12,
    top: 12,
    maxHeight: 420,
  });

  const onOpenCaseRef = useRef(onOpenCase);
  const onSelectTalukaRef = useRef(onSelectTaluka);
  const onSelectCaseRef = useRef(onSelectCase);

  onOpenCaseRef.current = onOpenCase;
  onSelectTalukaRef.current = onSelectTaluka;
  onSelectCaseRef.current = onSelectCase;

  const updatePopupPosition = useCallback(() => {
    const map = mapRef.current;
    const container = containerRef.current;
    if (!map || !container || !activePopup) return;

    const containerW = container.clientWidth || 640;
    const containerH = container.clientHeight || 540;
    const margin = 12;
    const gap = 16;

    const pt = map.latLngToContainerPoint(activePopup.latlng);
    const maxHeight = Math.max(180, containerH - margin * 2);
    const defaultW = Math.min(340, containerW - margin * 2);
    const popupW = popupRef.current?.offsetWidth || defaultW;
    const rawPopupH = popupRef.current?.offsetHeight || 300;
    const popupH = Math.min(rawPopupH, maxHeight);

    const spaceAbove = pt.y - margin - gap;
    const spaceBelow = containerH - pt.y - margin - gap;

    let top: number;
    if (spaceAbove < popupH && spaceBelow >= spaceAbove) {
      // Near top edge: place below marker
      top = pt.y + gap;
    } else {
      // Near bottom edge or sufficient space above: place above marker
      top = pt.y - gap - popupH;
    }

    // Clamp strictly inside the visible map container
    top = Math.max(margin, Math.min(top, Math.max(margin, containerH - popupH - margin)));
    const left = Math.max(margin, Math.min(pt.x - popupW / 2, Math.max(margin, containerW - popupW - margin)));

    setPopupCoords({ left, top, maxHeight });
  }, [activePopup]);

  useLayoutEffect(() => {
    updatePopupPosition();
  }, [updatePopupPosition]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !activePopup) return;
    const handler = () => updatePopupPosition();
    map.on("move zoom resize", handler);
    return () => {
      map.off("move zoom resize", handler);
    };
  }, [activePopup, updatePopupPosition]);

  useEffect(() => {
    if (!activePopup) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setActivePopup(null);
        setSelectedGrievanceId(null);
        onSelectCaseRef.current?.(null);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [activePopup]);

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

    const highlightGroup = L.layerGroup();
    highlightGroup.addTo(map);
    highlightLayerRef.current = highlightGroup;

    map.on("click", () => {
      setActivePopup(null);
      setSelectedGrievanceId(null);
      onSelectCaseRef.current?.(null);
    });

    mapRef.current = map;

    requestAnimationFrame(() => map.invalidateSize());
    const initTimer = window.setTimeout(() => map.invalidateSize(), 200);

    const resizeObserver = new ResizeObserver(() => {
      map.invalidateSize();
    });
    resizeObserver.observe(containerRef.current);

    return () => {
      window.clearTimeout(initTimer);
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

  // Density Heatmap Overlay (actual grievance coordinates only)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (heatLayerRef.current) {
      map.removeLayer(heatLayerRef.current);
      heatLayerRef.current.clearLayers();
      heatLayerRef.current = null;
    }
    if (!showHeatmap) return;

    const heatGroup = L.layerGroup();
    for (const m of markers) {
      if (typeof m.approximate_lat !== "number" || typeof m.approximate_lng !== "number") continue;
      L.circle([m.approximate_lat, m.approximate_lng], {
        radius: m.sla_state === "BREACHED" ? 420 : 280,
        stroke: false,
        fillColor: m.sla_state === "BREACHED" ? "#DC2626" : "#C65325",
        fillOpacity: 0.16,
      }).addTo(heatGroup);
    }
    heatGroup.addTo(map);
    heatLayerRef.current = heatGroup;
  }, [markers, showHeatmap]);

  // Highlight currently selected marker on the map
  useEffect(() => {
    const map = mapRef.current;
    const highlightGroup = highlightLayerRef.current;
    if (!map || !highlightGroup) return;
    highlightGroup.clearLayers();
    if (!selectedGrievanceId) return;

    const match = markers.find((m) => m.grievance_id === selectedGrievanceId);
    if (match && typeof match.approximate_lat === "number" && typeof match.approximate_lng === "number") {
      L.circleMarker([match.approximate_lat, match.approximate_lng], {
        radius: 15,
        color: "#C65325",
        weight: 3,
        fillColor: "#C65325",
        fillOpacity: 0.22,
        interactive: false,
      }).addTo(highlightGroup);
    }
  }, [selectedGrievanceId, markers]);

  // AI Incident Cluster Overlay (reuses existing incident grouping)
  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    if (incidentLayerRef.current) {
      map.removeLayer(incidentLayerRef.current);
      incidentLayerRef.current.clearLayers();
      incidentLayerRef.current = null;
    }
    if (!showIncidentClusters || incidentClusters.length === 0) return;

    const incGroup = L.layerGroup();
    for (const inc of incidentClusters) {
      const icon = L.divIcon({
        className: "",
        html: `<div style="width:30px;height:30px;border-radius:9999px;background:#C65325;color:#fff;border:2.5px solid #FFFCF7;box-shadow:0 2px 8px rgba(0,0,0,0.35);display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;cursor:pointer;">${inc.complaint_count}</div>`,
        iconSize: [30, 30],
        iconAnchor: [15, 15],
      });
      const marker = L.marker([inc.lat, inc.lng], { icon });
      marker.bindTooltip(
        `<div style="font-size:11px;line-height:1.4;">
          <strong style="color:#C65325;">AI Incident ${escapeHtml(inc.incident_id)}</strong><br/>
          Linked Complaints: <strong>${inc.complaint_count}</strong><br/>
          Dept: ${escapeHtml(inc.department_name)}<br/>
          Location: ${escapeHtml(inc.locality)} &bull; Click for details
        </div>`,
        { direction: "top", opacity: 0.96 }
      );
      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        marker.closeTooltip();
        const linked = markersRef.current.filter(
          (m) => m.incident_id === inc.incident_id
        );
        const fallback =
          linked.length > 0
            ? linked
            : markersRef.current.filter(
                (m) =>
                  m.locality.toLowerCase() === inc.locality.toLowerCase() &&
                  m.department_name.toLowerCase() === inc.department_name.toLowerCase()
              );
        const validPts = fallback
          .filter((m) => typeof m.approximate_lat === "number" && typeof m.approximate_lng === "number")
          .map((m) => [m.approximate_lat as number, m.approximate_lng as number] as [number, number]);
        const bounds = validPts.length > 1 ? L.latLngBounds(validPts) : undefined;
        setSelectedGrievanceId(null);
        setActivePopup({
          kind: "cluster",
          title: `AI Incident Cluster`,
          incidentId: inc.incident_id,
          department: inc.department_name,
          location: inc.locality,
          totalCount: Math.max(inc.complaint_count, fallback.length),
          statusLabel: inc.status,
          items: fallback,
          latlng: [inc.lat, inc.lng],
          bounds,
        });
      });
      marker.addTo(incGroup);
    }
    incGroup.addTo(map);
    incidentLayerRef.current = incGroup;
  }, [incidentClusters, showIncidentClusters]);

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
      spiderfyOnMaxZoom: false,
      showCoverageOnHover: false,
      zoomToBoundsOnClick: false,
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

    (clusterGroup as unknown as L.Evented).on("clusterclick", (ev: unknown) => {
      const event = ev as {
        originalEvent?: Event;
        layer?: {
          getAllChildMarkers: () => L.Marker[];
          getLatLng: () => L.LatLng;
          getBounds: () => L.LatLngBounds;
        };
      };
      if (event.originalEvent) {
        L.DomEvent.stopPropagation(event.originalEvent);
      }
      if (clusterTooltipRef.current) {
        map.closeTooltip(clusterTooltipRef.current);
        clusterTooltipRef.current = null;
      }
      const layer = event.layer;
      if (!layer) return;

      const children = layer.getAllChildMarkers() as Array<
        L.Marker & { options: { caseItem?: TalukaMapCase } }
      >;
      const items = children
        .map((c) => c.options.caseItem)
        .filter((c): c is TalukaMapCase => Boolean(c));
      if (items.length === 0) return;

      const incIds = Array.from(
        new Set(items.map((i) => i.incident_id).filter((id): id is string => Boolean(id)))
      );
      const depts = Array.from(new Set(items.map((i) => i.department_name).filter(Boolean)));
      const locs = Array.from(new Set(items.map((i) => i.locality || i.taluka).filter(Boolean)));
      const ll = layer.getLatLng();

      setSelectedGrievanceId(null);
      setActivePopup({
        kind: "cluster",
        title: locs.length === 1 ? `${locs[0]} Cluster` : `Complaint Cluster`,
        incidentId: incIds.length === 1 ? incIds[0] : incIds.length > 1 ? `${incIds.length} Incidents` : null,
        department: depts.length === 1 ? depts[0] : `${depts.length} Departments`,
        location: locs.slice(0, 2).join(", ") + (locs.length > 2 ? ` +${locs.length - 2}` : ""),
        totalCount: items.length,
        items,
        latlng: [ll.lat, ll.lng],
        bounds: layer.getBounds(),
      });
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
          cursor:pointer;
        "></div>`,
        className: "sla-point-icon",
        iconSize: L.point(isCritical ? 16 : 13, isCritical ? 16 : 13),
        iconAnchor: L.point(isCritical ? 8 : 6.5, isCritical ? 8 : 6.5),
      });

      const marker = L.marker([item.approximate_lat, item.approximate_lng], {
        icon,
        ...({ slaState: item.sla_state, taluka: item.taluka, caseItem: item } as Record<string, unknown>),
      });

      marker.bindTooltip(buildMarkerHoverHtml(item), {
        direction: "top",
        offset: [0, -8],
        opacity: 0.97,
      });

      marker.on("click", (ev) => {
        L.DomEvent.stopPropagation(ev);
        marker.closeTooltip();
        setSelectedGrievanceId(item.grievance_id);
        setActivePopup({
          kind: "complaint",
          item,
          latlng: [item.approximate_lat as number, item.approximate_lng as number],
        });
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

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const t = window.setTimeout(() => map.invalidateSize(), 120);
    return () => window.clearTimeout(t);
  }, [heightClass]);

  return (
    <div
      style={{
        height: heightClass.includes("82vh") ? "82vh" : "540px",
        minHeight: "460px",
        width: "100%",
      }}
      className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-[#E7DDD1] dark:border-slate-700 ${
        isDark ? "officer-map-dark" : ""
      }`}
    >
      <div
        ref={containerRef}
        style={{ height: "100%", width: "100%", minHeight: "460px" }}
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
          setActivePopup(null);
          setSelectedGrievanceId(null);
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
        className="absolute top-3 right-3 z-[400] px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-white/95 text-[#25221F] border border-[#E7DDD1] shadow-sm hover:bg-[#FAF5EE] cursor-pointer"
      >
        Fit All Markers
      </button>

      {/* Bounded In-Map Popup (Complaint or Cluster) */}
      {activePopup && (
        <div
          ref={popupRef}
          role="dialog"
          aria-modal="false"
          aria-label={activePopup.kind === "complaint" ? "Complaint Information" : "Cluster Information"}
          style={{
            left: `${popupCoords.left}px`,
            top: `${popupCoords.top}px`,
            maxHeight: `${popupCoords.maxHeight}px`,
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => e.stopPropagation()}
          onWheel={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          className="absolute z-[450] w-[min(340px,calc(100%-24px))] overflow-y-auto rounded-xl border border-[#E7DDD1] bg-[#FFFCF7] text-[#25221F] shadow-xl"
        >
          {activePopup.kind === "complaint" ? (
            (() => {
              const item = activePopup.item;
              const slaColor = SLA_COLORS[item.sla_state];
              const actionStatus = item.is_resolved
                ? item.final_decision || item.status
                : item.escalation_status;
              return (
                <div className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2 border-b border-[#EFE6DA] pb-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-xs font-bold text-[#C65325]">
                          {item.grievance_id}
                        </span>
                        <span
                          className="rounded-full px-2 py-0.5 text-[10px] font-bold text-white"
                          style={{ backgroundColor: slaColor.fill }}
                        >
                          {slaColor.label}
                        </span>
                      </div>
                      <h4 className="mt-1 font-serif text-sm font-bold leading-snug text-[#25221F]">
                        {item.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setActivePopup(null);
                        setSelectedGrievanceId(null);
                        onSelectCase?.(null);
                      }}
                      className="rounded-lg p-1 text-[#6E655D] hover:bg-[#F3ECE3] cursor-pointer shrink-0"
                      aria-label="Close complaint popup"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-x-3 gap-y-1.5 text-[11px]">
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">Department</span>
                      <span className="font-semibold text-[#25221F]">{item.department_name}</span>
                    </div>
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">Category</span>
                      <span className="font-semibold text-[#25221F]">{item.subcategory || item.category}</span>
                    </div>
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">Priority</span>
                      <span
                        className="font-bold"
                        style={{ color: PRIORITY_COLORS[item.priority] || "#25221F" }}
                      >
                        {item.priority}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">Current Status</span>
                      <span className="font-semibold text-[#25221F]">{item.status}</span>
                    </div>
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">Submitted</span>
                      <span className="font-semibold text-[#25221F]">{item.submission_date}</span>
                    </div>
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">SLA Deadline</span>
                      <span className="font-semibold text-[#25221F]">{item.sla_deadline || "N/A"}</span>
                    </div>
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">Assigned Officer</span>
                      <span className="font-semibold text-[#25221F]">{item.assigned_officer_name}</span>
                    </div>
                    <div>
                      <span className="text-[#6E655D] block text-[10px]">Action Status</span>
                      <span className="font-semibold text-[#25221F]">{actionStatus}</span>
                    </div>
                  </div>

                  <div className="rounded-lg border border-[#EFE6DA] bg-white px-2.5 py-2 text-[11px]">
                    <div className="flex items-start gap-1.5 text-[#3D3732]">
                      <MapPin className="h-3.5 w-3.5 text-[#C65325] shrink-0 mt-0.5" />
                      <span>
                        {item.resolved_address || item.locality}
                        {item.ward_name ? ` (${item.ward_name})` : ""}, {item.taluka}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => onOpenCaseRef.current(item.grievance_id)}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#C65325] px-3 py-2 text-xs font-semibold text-white hover:bg-[#AE451C] transition cursor-pointer"
                  >
                    View Full Complaint
                    <ExternalLink className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })()
          ) : (
            (() => {
              const c = activePopup;
              const priorityCounts = c.items.reduce<Record<string, number>>((acc, item) => {
                acc[item.priority] = (acc[item.priority] || 0) + 1;
                return acc;
              }, {});
              const statusCounts = c.items.reduce<Record<string, number>>((acc, item) => {
                const key = item.status || item.sla_state;
                acc[key] = (acc[key] || 0) + 1;
                return acc;
              }, {});
              return (
                <div className="p-3.5 space-y-2.5 text-xs">
                  <div className="flex items-start justify-between gap-2 border-b border-[#EFE6DA] pb-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {c.incidentId && (
                          <span className="inline-flex items-center gap-1 rounded-full bg-[#FFF4EE] border border-[#F2D5C8] px-2 py-0.5 text-[10px] font-bold text-[#C65325]">
                            <GitMerge className="h-3 w-3" />
                            {c.incidentId}
                          </span>
                        )}
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#25221F] px-2 py-0.5 text-[10px] font-bold text-white">
                          <Layers className="h-3 w-3" />
                          {c.totalCount} Complaints
                        </span>
                      </div>
                      <h4 className="mt-1 font-serif text-sm font-bold text-[#25221F]">
                        {c.title}
                      </h4>
                    </div>
                    <button
                      type="button"
                      onClick={() => setActivePopup(null)}
                      className="rounded-lg p-1 text-[#6E655D] hover:bg-[#F3ECE3] cursor-pointer shrink-0"
                      aria-label="Close cluster popup"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-[11px]">
                    <div className="flex items-start gap-1.5">
                      <Building2 className="h-3.5 w-3.5 text-[#C65325] shrink-0 mt-0.5" />
                      <div>
                        <span className="text-[#6E655D] block text-[10px]">Department</span>
                        <span className="font-semibold text-[#25221F]">{c.department}</span>
                      </div>
                    </div>
                    <div className="flex items-start gap-1.5">
                      <MapPin className="h-3.5 w-3.5 text-[#C65325] shrink-0 mt-0.5" />
                      <div>
                        <span className="text-[#6E655D] block text-[10px]">Area / Location</span>
                        <span className="font-semibold text-[#25221F]">{c.location}</span>
                      </div>
                    </div>
                  </div>

                  {Object.keys(priorityCounts).length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6E655D]">
                        Priority Distribution
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(priorityCounts).map(([prio, count]) => (
                          <span
                            key={prio}
                            className="rounded-md border border-[#E7DDD1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#25221F]"
                          >
                            <span style={{ color: PRIORITY_COLORS[prio] || "#25221F" }}>{prio}</span>: {count}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {Object.keys(statusCounts).length > 0 && (
                    <div className="space-y-1">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6E655D]">
                        Status Distribution
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Object.entries(statusCounts).map(([st, count]) => (
                          <span
                            key={st}
                            className="rounded-md border border-[#E7DDD1] bg-white px-2 py-0.5 text-[10px] font-semibold text-[#3D3732]"
                          >
                            {st}: {count}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  {c.items.length > 0 && (
                    <div className="space-y-1.5">
                      <div className="text-[10px] font-semibold uppercase tracking-wide text-[#6E655D]">
                        Associated Grievances ({c.items.length})
                      </div>
                      <div className="max-h-36 overflow-y-auto space-y-1 pr-0.5">
                        {c.items.map((item) => {
                          const sla = SLA_COLORS[item.sla_state];
                          return (
                            <button
                              key={item.grievance_id}
                              type="button"
                              onClick={() => {
                                if (
                                  typeof item.approximate_lat === "number" &&
                                  typeof item.approximate_lng === "number"
                                ) {
                                  setSelectedGrievanceId(item.grievance_id);
                                  setActivePopup({
                                    kind: "complaint",
                                    item,
                                    latlng: [item.approximate_lat, item.approximate_lng],
                                  });
                                  onSelectCaseRef.current?.(item);
                                } else {
                                  onOpenCaseRef.current(item.grievance_id);
                                }
                              }}
                              className="w-full text-left rounded-lg border border-[#E7DDD1] bg-white px-2.5 py-1.5 hover:border-[#C65325] hover:bg-[#FFF8F4] transition cursor-pointer"
                            >
                              <div className="flex items-center justify-between gap-2">
                                <span className="font-mono text-[10.5px] font-bold text-[#C65325]">
                                  {item.grievance_id}
                                </span>
                                <span
                                  className="rounded-full px-1.5 py-0.5 text-[9px] font-bold text-white"
                                  style={{ backgroundColor: sla.fill }}
                                >
                                  {item.priority}
                                </span>
                              </div>
                              <div className="mt-0.5 truncate text-[11px] font-medium text-[#25221F]">
                                {item.title}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      const map = mapRef.current;
                      if (!map) return;
                      if (c.bounds && c.bounds.isValid() && !c.bounds.getNorthEast().equals(c.bounds.getSouthWest())) {
                        map.fitBounds(c.bounds, { padding: [52, 52], maxZoom: 16 });
                      } else {
                        map.flyTo(c.latlng, Math.min(NANDED_CITY_MAX_ZOOM, 16), { duration: 0.45 });
                      }
                    }}
                    className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-[#C65325] bg-[#FFF4EE] px-3 py-1.5 text-xs font-semibold text-[#C65325] hover:bg-[#FFE8DC] transition cursor-pointer"
                  >
                    <ZoomIn className="h-3.5 w-3.5" />
                    Zoom to Cluster
                  </button>
                </div>
              );
            })()
          )}
        </div>
      )}
    </div>
  );
}
