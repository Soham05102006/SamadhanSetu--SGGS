"use client";

import React from "react";
import { MapContainer, TileLayer, CircleMarker, Popup } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import type { AggregatedMapCluster } from "@/lib/policy-engine/citizen-impact-preview";

interface GovernanceMapViewProps {
  clusters: AggregatedMapCluster[];
}

export default function GovernanceMapView({ clusters }: GovernanceMapViewProps) {
  const center: [number, number] =
    clusters.length > 0 ? [clusters[0].lat, clusters[0].lng] : [19.1383, 77.321];

  return (
    <div className="w-full h-[360px] rounded-lg overflow-hidden border border-slate-200 bg-[#F8FAFC]">
      <MapContainer
        center={center}
        zoom={9}
        scrollWheelZoom={false}
        className="w-full h-full z-0"
      >
        <TileLayer
          attribution="&copy; OpenStreetMap contributors"
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        {clusters.map((c) => {
          const color =
            c.avgSlaDeltaDays < 0 ? "#15803D" : c.avgSlaDeltaDays > 0 ? "#B91C1C" : "#1D4ED8";
          const radius = Math.min(24, Math.max(8, 6 + c.complaintCount));
          return (
            <CircleMarker
              key={c.clusterId}
              center={[c.lat, c.lng]}
              radius={radius}
              pathOptions={{ color, fillColor: color, fillOpacity: 0.45, weight: 2 }}
            >
              <Popup>
                <div className="text-xs space-y-1">
                  <div className="font-bold text-[#142B4A]">{c.taluka} (~1.1 km grid)</div>
                  <div>Complaints in cluster: {c.complaintCount}</div>
                  <div>
                    Verified GPS: {c.verifiedGpsCount} • Centroid: {c.centroidApproximateCount}
                  </div>
                  <div>
                    Avg SLA Delta:{" "}
                    {c.avgSlaDeltaDays > 0 ? `+${c.avgSlaDeltaDays}` : c.avgSlaDeltaDays}d
                  </div>
                </div>
              </Popup>
            </CircleMarker>
          );
        })}
      </MapContainer>
    </div>
  );
}
