"use client";

import React, { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import "leaflet.markercluster";
import { NANDED_CITY_CENTER } from "@/lib/nanded-gis";

export interface IncidentMapPoint {
  grievance_id: string;
  latitude: number;
  longitude: number;
  locality: string;
  status: string;
  priority: string;
  submission_date: string;
}

export default function IncidentClusterMap({ points }: { points: IncidentMapPoint[] }) {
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
    }).addTo(map);
    const cluster = (L as unknown as { markerClusterGroup: () => L.MarkerClusterGroup }).markerClusterGroup();
    map.addLayer(cluster);
    mapRef.current = map;
    clusterRef.current = cluster;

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
    const bounds: [number, number][] = [];

    for (const p of points) {
      bounds.push([p.latitude, p.longitude]);
      const marker = L.circleMarker([p.latitude, p.longitude], {
        radius: 9,
        color: "#FFFFFF",
        weight: 2,
        fillColor: p.priority === "CRITICAL" ? "#B91C1C" : "#C65325",
        fillOpacity: 0.9,
      });
      marker.bindPopup(
        `<div style="font-family:sans-serif;font-size:12px">
          <strong>${p.grievance_id}</strong> (${p.priority})<br/>
          ${p.locality}<br/>
          Status: ${p.status} &bull; ${p.submission_date}
        </div>`
      );
      cluster.addLayer(marker);
    }

    if (bounds.length > 0) {
      map.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
    }
  }, [points]);

  return (
    <div
      ref={containerRef}
      className="h-[260px] w-full rounded-xl border border-[#E7DDD1] z-0"
      aria-label="Incident Linked Complaints Map"
    />
  );
}
