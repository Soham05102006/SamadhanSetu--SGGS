"use client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export default function TaskLeafletMap({
  lat,
  lng,
  title,
  subtitle,
}: {
  lat: number;
  lng: number;
  title: string;
  subtitle: string;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);

  useEffect(() => {
    if (!containerRef.current) return;
    if (mapRef.current) {
      mapRef.current.remove();
      mapRef.current = null;
    }

    const map = L.map(containerRef.current, {
      center: [lat, lng],
      zoom: 14,
      zoomControl: true,
    });
    mapRef.current = map;

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
    }).addTo(map);

    const marker = L.circleMarker([lat, lng], {
      radius: 10,
      color: "#9A3412",
      weight: 3,
      fillColor: "#C24A18",
      fillOpacity: 0.9,
    }).addTo(map);

    marker.bindPopup(`<strong>${title}</strong><br/>${subtitle}`).openPopup();

    return () => {
      map.remove();
      mapRef.current = null;
    };
  }, [lat, lng, title, subtitle]);

  return (
    <div
      ref={containerRef}
      className="w-full h-[300px] sm:h-[340px] rounded-xl overflow-hidden border border-[#E2E8F0] z-0"
    />
  );
}
