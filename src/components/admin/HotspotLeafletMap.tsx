"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "leaflet.markercluster";
import { NANDED_CITY_CENTER } from "@/lib/nanded-gis";

export interface MapHotspotPoint {
  hotspot_id: string;
  location_name: string;
  taluka: string;
  latitude: number | null;
  longitude: number | null;
  location_precision: string;
  primary_category: string;
  hotspot_score: number;
  severity_level: "LOW" | "MODERATE" | "HIGH" | "CRITICAL";
  complaint_count: number;
  recurrence_count: number;
}

function severityColor(level: string): string {
  if (level === "CRITICAL") return "#B91C1C";
  if (level === "HIGH") return "#C65325";
  if (level === "MODERATE") return "#D97706";
  return "#2563EB";
}

export default function HotspotLeafletMap({
  points,
  onSelectHotspot,
}: {
  points: MapHotspotPoint[];
  onSelectHotspot: (hotspotId: string) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const clusterRef = useRef<L.MarkerClusterGroup | null>(null);

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      center: NANDED_CITY_CENTER,
      zoom: 12,
      minZoom: 9,
      maxZoom: 18,
    });

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 18,
    }).addTo(map);

    const clusterGroup = (L as unknown as { markerClusterGroup: () => L.MarkerClusterGroup }).markerClusterGroup();
    map.addLayer(clusterGroup);

    mapRef.current = map;
    clusterRef.current = clusterGroup;

    return () => {
      map.remove();
      mapRef.current = null;
      clusterRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    const cluster = clusterRef.current;
    if (!map || !cluster) return;

    cluster.clearLayers();
    const valid = points.filter(
      (p) => typeof p.latitude === "number" && typeof p.longitude === "number"
    );

    const bounds: [number, number][] = [];
    for (const p of valid) {
      const lat = p.latitude!;
      const lng = p.longitude!;
      bounds.push([lat, lng]);
      const color = severityColor(p.severity_level);
      const marker = L.circleMarker([lat, lng], {
        radius: Math.max(8, Math.min(20, 7 + p.complaint_count * 0.6)),
        color: "#FFFFFF",
        weight: 2,
        fillColor: color,
        fillOpacity: 0.88,
      });

      marker.bindPopup(
        `<div style="font-family:sans-serif;min-width:180px">
          <div style="font-weight:700;color:#25221F;margin-bottom:2px">${p.location_name}</div>
          <div style="font-size:12px;color:#5A534D">${p.primary_category}</div>
          <div style="font-size:12px;margin-top:4px">
            <strong>Score:</strong> ${p.hotspot_score}/100 (${p.severity_level})<br/>
            <strong>Complaints:</strong> ${p.complaint_count} | <strong>Recurrences:</strong> ${p.recurrence_count}
          </div>
          <button data-hotspot-id="${p.hotspot_id}" style="margin-top:6px;padding:4px 8px;background:#C65325;color:#fff;border:none;border-radius:6px;cursor:pointer;font-size:11px;font-weight:600">
            Inspect Hotspot
          </button>
        </div>`
      );

      marker.on("popupopen", () => {
        const btn = document.querySelector(`button[data-hotspot-id="${p.hotspot_id}"]`);
        if (btn) {
          btn.addEventListener("click", () => onSelectHotspot(p.hotspot_id), { once: true });
        }
      });

      cluster.addLayer(marker);
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 14 });
    }
  }, [points, onSelectHotspot]);

  return (
    <div
      ref={containerRef}
      className="h-[340px] w-full rounded-xl border border-[#E7DDD1] z-0"
      aria-label="Recurring Hotspots Geographical Map"
    />
  );
}
