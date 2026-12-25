"use client";

import React, { useEffect, useRef, useState } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import { CheckCircle2, Crosshair, Loader2, MapPin, Search } from "lucide-react";
import {
  DEFAULT_SUPPORTED_CITIES,
  isWithinSupportedCityBounds,
  type SupportedCityConfig,
} from "@/lib/locations";
import {
  detectNandedWard,
  NANDED_CITY_CENTER,
  NANDED_CITY_DEFAULT_ZOOM,
  NANDED_CITY_MAX_ZOOM,
  NANDED_MUNICIPAL_BOUNDARY_GEOJSON,
  NANDED_WARDS_GEOJSON,
} from "@/lib/nanded-gis";

export interface SelectedGisLocation {
  lat: number;
  lng: number;
  resolvedAddress: string;
  wardName: string | null;
  city?: string | null;
  locationMethod: "MAP_PIN" | "SEARCH" | "GPS";
  locationSelectedAt: string;
}

export function NandedLocationPicker({
  value,
  selectedCity,
  supportedCities = DEFAULT_SUPPORTED_CITIES,
  onConfirm,
}: {
  value?: SelectedGisLocation | null;
  selectedCity?: string;
  supportedCities?: SupportedCityConfig[];
  onConfirm: (loc: SelectedGisLocation) => void;
}) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.Marker | null>(null);

  const [searchQuery, setSearchQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [pendingPoint, setPendingPoint] = useState<{
    lat: number;
    lng: number;
    address: string;
    wardName: string | null;
    method: "MAP_PIN" | "SEARCH" | "GPS";
  } | null>(
    value
      ? {
          lat: value.lat,
          lng: value.lng,
          address: value.resolvedAddress,
          wardName: value.wardName,
          method: value.locationMethod,
        }
      : null
  );
  const [outsideError, setOutsideError] = useState<string | null>(null);
  const [gpsLoading, setGpsLoading] = useState(false);
  const [confirmed, setConfirmed] = useState(Boolean(value));

  async function resolvePoint(
    lat: number,
    lng: number,
    method: "MAP_PIN" | "SEARCH" | "GPS",
    fallbackAddress?: string
  ) {
    if (!isWithinSupportedCityBounds(lat, lng, supportedCities)) {
      const names = supportedCities.map((c) => c.city).join(", ");
      setOutsideError(
        `This point is outside supported service areas (${names}). Please select a location within a supported city.`
      );
      setConfirmed(false);
      return;
    }
    setOutsideError(null);
    setConfirmed(false);

    const matchedCity = supportedCities.find(
      (c) =>
        !c.bounds ||
        (lat >= c.bounds.minLat &&
          lat <= c.bounds.maxLat &&
          lng >= c.bounds.minLng &&
          lng <= c.bounds.maxLng)
    );
    const ward = matchedCity?.city === "Nanded" ? detectNandedWard(lat, lng) : null;
    const cityLabel = matchedCity?.city || selectedCity || "Nanded";
    let resolvedAddress = fallbackAddress || (ward ? `${ward.wardName}, ${cityLabel}` : `${cityLabel} City`);

    if (!fallbackAddress) {
      try {
        const res = await fetch(
          `https://nominatim.openstreetmap.org/reverse?format=jsonv2&lat=${lat}&lon=${lng}`,
          { headers: { Accept: "application/json" } }
        );
        if (res.ok) {
          const data = (await res.json()) as { display_name?: string };
          if (data.display_name) {
            resolvedAddress = data.display_name.split(",").slice(0, 3).join(", ").trim();
          }
        }
      } catch {
        // Keep ward/city fallback on offline or rate-limited Nominatim
      }
    }

    const nextPoint = {
      lat,
      lng,
      address: resolvedAddress,
      wardName: ward?.wardName ?? null,
      method,
    };
    setPendingPoint(nextPoint);
    // Immediately sync valid Nanded coordinates to parent form so citizens don't lose their pin
    // if they submit without clicking a second confirmation button.
    setConfirmed(true);
    onConfirm({
      lat: nextPoint.lat,
      lng: nextPoint.lng,
      resolvedAddress: nextPoint.address,
      wardName: nextPoint.wardName,
      locationMethod: nextPoint.method,
      locationSelectedAt: new Date().toISOString(),
    });
  }

  function placeDraggableMarker(lat: number, lng: number) {
    const map = mapRef.current;
    if (!map) return;

    const pinIcon = L.divIcon({
      html: `<div style="width:22px;height:22px;border-radius:9999px;background:#C24A18;border:3px solid #FFFFFF;box-shadow:0 2px 8px rgba(0,0,0,0.4);"></div>`,
      className: "nanded-picker-pin",
      iconSize: L.point(22, 22),
      iconAnchor: L.point(11, 11),
    });

    if (markerRef.current) {
      markerRef.current.setLatLng([lat, lng]);
    } else {
      const m = L.marker([lat, lng], { draggable: true, icon: pinIcon }).addTo(map);
      m.on("dragend", () => {
        const pos = m.getLatLng();
        void resolvePoint(pos.lat, pos.lng, "MAP_PIN");
      });
      markerRef.current = m;
    }
    map.panTo([lat, lng]);
  }

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const cityCfg = supportedCities.find((c) => c.city.toLowerCase() === (selectedCity || "").toLowerCase());
    const initCenter = value
      ? ([value.lat, value.lng] as [number, number])
      : cityCfg?.center ?? NANDED_CITY_CENTER;
    const initZoom = value ? 15 : cityCfg?.defaultZoom ?? NANDED_CITY_DEFAULT_ZOOM;

    const map = L.map(containerRef.current, {
      center: initCenter,
      zoom: initZoom,
      minZoom: 5,
      maxZoom: NANDED_CITY_MAX_ZOOM,
      attributionControl: false,
    });

    L.control
      .attribution({ position: "bottomright", prefix: false })
      .addAttribution('&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>')
      .addTo(map);

    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: NANDED_CITY_MAX_ZOOM,
    }).addTo(map);

    L.geoJSON(NANDED_MUNICIPAL_BOUNDARY_GEOJSON as unknown as GeoJSON.GeoJsonObject, {
      style: {
        color: "#C24A18",
        weight: 2.5,
        dashArray: "6 4",
        fillColor: "#E06D2B",
        fillOpacity: 0.04,
      },
    }).addTo(map);

    L.geoJSON(NANDED_WARDS_GEOJSON as unknown as GeoJSON.GeoJsonObject, {
      style: {
        color: "#1E40AF",
        weight: 1,
        dashArray: "3 3",
        fillOpacity: 0.02,
      },
    }).addTo(map);

    map.on("click", (e: L.LeafletMouseEvent) => {
      placeDraggableMarker(e.latlng.lat, e.latlng.lng);
      void resolvePoint(e.latlng.lat, e.latlng.lng, "MAP_PIN");
    });

    mapRef.current = map;

    if (value) {
      placeDraggableMarker(value.lat, value.lng);
    }

    const ro = new ResizeObserver(() => map.invalidateSize());
    ro.observe(containerRef.current);

    return () => {
      ro.disconnect();
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || !selectedCity) return;
    const cityCfg = supportedCities.find((c) => c.city.toLowerCase() === selectedCity.toLowerCase());
    if (cityCfg?.center) {
      map.flyTo(cityCfg.center, cityCfg.defaultZoom ?? 12, { duration: 0.5 });
    }
  }, [selectedCity, supportedCities]);

  async function handleSearch() {
    const q = searchQuery.trim();
    if (!q) return;
    setSearching(true);
    setOutsideError(null);
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=jsonv2&q=${encodeURIComponent(
          `${q}, Nanded, Maharashtra`
        )}&viewbox=77.245,19.225,77.395,19.085&bounded=1&limit=1`,
        { headers: { Accept: "application/json" } }
      );
      if (res.ok) {
        const items = (await res.json()) as Array<{
          lat: string;
          lon: string;
          display_name: string;
        }>;
        if (items[0]) {
          const lat = Number(items[0].lat);
          const lng = Number(items[0].lon);
          placeDraggableMarker(lat, lng);
          mapRef.current?.setZoom(15);
          await resolvePoint(
            lat,
            lng,
            "SEARCH",
            items[0].display_name.split(",").slice(0, 3).join(", ").trim()
          );
        } else {
          setOutsideError("No matching location found within Nanded-Waghala municipal limits.");
        }
      }
    } catch {
      setOutsideError("Unable to search address right now. Please click directly on the Nanded map.");
    } finally {
      setSearching(false);
    }
  }

  function handleUseGps() {
    if (!navigator.geolocation) {
      setOutsideError("Device GPS is not supported in this browser. Please click on the map.");
      return;
    }
    setGpsLoading(true);
    setOutsideError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setGpsLoading(false);
        const { latitude, longitude } = pos.coords;
        if (!isWithinSupportedCityBounds(latitude, longitude, supportedCities)) {
          const names = supportedCities.map((c) => c.city).join(", ");
          setOutsideError(
            `Your device GPS appears outside supported service areas (${names}). Please pin the complaint location on the map.`
          );
          return;
        }
        placeDraggableMarker(latitude, longitude);
        mapRef.current?.setZoom(16);
        void resolvePoint(latitude, longitude, "GPS");
      },
      () => {
        setGpsLoading(false);
        setOutsideError("GPS permission denied or unavailable. Please click directly on the map.");
      },
      { enableHighAccuracy: true, timeout: 8000 }
    );
  }

  return (
    <div className="rounded-xl border border-[#E9DDD0] bg-[#FDF8F3] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="text-xs font-semibold text-[#15110E] flex items-center gap-1.5">
          <MapPin className="w-4 h-4 text-[#C24A18]" />
          Pin Exact Problem Location in Nanded City (Optional)
        </div>
        <button
          type="button"
          onClick={handleUseGps}
          disabled={gpsLoading}
          className="h-7 px-2.5 rounded-lg border border-[#E5D6C6] bg-white hover:bg-[#FBF4EC] text-[11px] font-semibold text-[#15110E] inline-flex items-center gap-1 disabled:opacity-50"
        >
          {gpsLoading ? <Loader2 className="w-3 h-3 animate-spin" /> : <Crosshair className="w-3 h-3" />}
          Use Device GPS
        </button>
      </div>

      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search className="w-3.5 h-3.5 text-[#6B615A] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                void handleSearch();
              }
            }}
            placeholder="Search locality, road, or landmark in Nanded (e.g., Vazirabad, CIDCO)..."
            className="w-full h-8 rounded-lg border border-[#E9DDD0] bg-white pl-8 pr-3 text-xs text-[#15110E]"
          />
        </div>
        <button
          type="button"
          disabled={searching || !searchQuery.trim()}
          onClick={() => void handleSearch()}
          className="h-8 px-3 rounded-lg bg-[#142B49] text-white text-xs font-semibold hover:bg-[#1D3B63] disabled:opacity-50"
        >
          {searching ? "..." : "Find"}
        </button>
      </div>

      <div
        ref={containerRef}
        className="w-full h-[240px] rounded-lg overflow-hidden border border-[#E9DDD0]"
        aria-label="Nanded City Complaint Location Picker"
      />

      {outsideError && (
        <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-[11px] text-rose-800">
          {outsideError}
        </div>
      )}

      {pendingPoint && !outsideError && (
        <div className="rounded-lg bg-white border border-[#E9DDD0] p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="min-w-0">
            <div className="font-semibold text-[#15110E] truncate">{pendingPoint.address}</div>
            <div className="text-[11px] text-[#6B615A]">
              {pendingPoint.wardName ? `${pendingPoint.wardName} • ` : ""}
              Drag pin to adjust • {pendingPoint.method}
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setConfirmed(true);
              onConfirm({
                lat: pendingPoint.lat,
                lng: pendingPoint.lng,
                resolvedAddress: pendingPoint.address,
                wardName: pendingPoint.wardName,
                locationMethod: pendingPoint.method,
                locationSelectedAt: new Date().toISOString(),
              });
            }}
            className={`h-8 px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1 transition ${
              confirmed
                ? "bg-emerald-700 text-white"
                : "bg-[#C24A18] hover:bg-[#A63D12] text-white"
            }`}
          >
            <CheckCircle2 className="w-3.5 h-3.5" />
            {confirmed ? "Location Confirmed" : "Confirm Location"}
          </button>
        </div>
      )}
    </div>
  );
}
