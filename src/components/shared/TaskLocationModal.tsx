"use client";

import React, { useEffect } from "react";
import dynamic from "next/dynamic";
import { ExternalLink, MapPin, Navigation, X } from "lucide-react";

const TaskLeafletMap = dynamic(() => import("./TaskLeafletMap"), {
  ssr: false,
  loading: () => (
    <div className="w-full h-[300px] sm:h-[340px] rounded-xl bg-slate-100 animate-pulse flex items-center justify-center text-xs text-slate-500">
      Loading interactive map...
    </div>
  ),
});

const TALUKA_COORDS: Record<string, [number, number]> = {
  nanded: [19.1383, 77.321],
  ardhapur: [19.2981, 77.3728],
  mudkhed: [19.1672, 77.5159],
  bhokar: [19.2169, 77.6725],
  biloli: [18.7717, 77.7289],
  degloor: [18.5491, 77.5754],
  kandhar: [18.8851, 77.1997],
  loha: [18.9609, 77.1103],
  naigaon: [18.8675, 77.3679],
  hadgaon: [19.4932, 77.6699],
  kinwat: [19.6226, 78.2038],
  mahur: [19.8323, 77.9163],
  dharmabad: [18.9001, 77.8482],
  umri: [19.0462, 77.6584],
  himayatnagar: [19.3944, 77.8617],
  mukhed: [18.7031, 77.3646],
};

export function resolveTaskCoordinates(taluka?: string, locality?: string): [number, number] | null {
  const key = String(taluka ?? "").trim().toLowerCase();
  if (key && TALUKA_COORDS[key]) {
    // Subtle deterministic offset if locality is provided so markers are grounded to taluka
    const base = TALUKA_COORDS[key];
    if (!locality?.trim()) return base;
    let hash = 0;
    for (let i = 0; i < locality.length; i += 1) {
      hash = (hash * 31 + locality.charCodeAt(i)) % 1000;
    }
    const dLat = ((hash % 21) - 10) * 0.0008;
    const dLng = (((hash >> 4) % 21) - 10) * 0.0008;
    return [Number((base[0] + dLat).toFixed(5)), Number((base[1] + dLng).toFixed(5))];
  }
  return null;
}

export function buildGoogleMapsSearchUrl(taluka?: string, locality?: string, locationText?: string): string | null {
  const query = [locality, taluka].filter(Boolean).join(", ") || locationText?.trim();
  if (!query) return null;
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${query}, Maharashtra, India`)}`;
}

export function buildGoogleMapsDirectionsUrl(taluka?: string, locality?: string, locationText?: string): string | null {
  const dest = [locality, taluka].filter(Boolean).join(", ") || locationText?.trim();
  if (!dest) return null;
  return `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(`${dest}, Maharashtra, India`)}`;
}

export function TaskLocationModal({
  open,
  onClose,
  taskId,
  grievanceId,
  title,
  taluka,
  locality,
  locationText,
}: {
  open: boolean;
  onClose: () => void;
  taskId: string;
  grievanceId: string;
  title: string;
  taluka?: string;
  locality?: string;
  locationText?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  const coords = resolveTaskCoordinates(taluka, locality);
  const searchUrl = buildGoogleMapsSearchUrl(taluka, locality, locationText);
  const directionsUrl = buildGoogleMapsDirectionsUrl(taluka, locality, locationText);
  const displayAddress = [locality, taluka].filter(Boolean).join(", ") || locationText || "";

  return (
    <div
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Task Location Map"
      onClick={onClose}
    >
      <div
        className="w-full max-w-2xl bg-white dark:bg-slate-900 rounded-2xl border border-[#E2E8F0] dark:border-slate-700 shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#E2E8F0] dark:border-slate-800 bg-[#F8FAFC] dark:bg-slate-800/80">
          <div className="min-w-0">
            <p className="text-xs font-mono font-bold text-[#C24A18]">
              {taskId} • Complaint {grievanceId}
            </p>
            <h3 className="text-sm font-bold text-[#142B49] dark:text-white truncate">{title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg hover:bg-slate-200/70 text-slate-700"
            aria-label="Close map"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 space-y-3">
          {!displayAddress && !coords ? (
            <div className="rounded-xl border border-dashed border-amber-300 bg-amber-50 p-6 text-center space-y-1">
              <MapPin className="w-6 h-6 text-amber-700 mx-auto" />
              <p className="text-sm font-bold text-amber-900">Location unavailable</p>
              <p className="text-xs text-amber-800">
                No verified taluka, locality, or coordinates are recorded for this complaint.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="inline-flex items-center gap-1.5 font-semibold text-[#142B49]">
                  <MapPin className="w-4 h-4 text-[#C24A18]" />
                  <span>{displayAddress}</span>
                </div>
                {coords && (
                  <span className="text-[11px] font-mono text-[#64748B]">
                    {coords[0].toFixed(4)}, {coords[1].toFixed(4)}
                  </span>
                )}
              </div>

              {coords ? (
                <TaskLeafletMap
                  lat={coords[0]}
                  lng={coords[1]}
                  title={`${taskId} (${grievanceId})`}
                  subtitle={displayAddress}
                />
              ) : (
                <div className="rounded-xl border border-dashed border-[#E2E8F0] bg-[#F8FAFC] p-5 text-center text-xs text-[#64748B]">
                  Map coordinates are unavailable for this taluka; use Google Maps below to search the address.
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                {searchUrl && (
                  <a
                    href={searchUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3.5 rounded-lg border border-[#E2E8F0] bg-white hover:bg-[#F8FAFC] text-[#142B49] text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    Open in Google Maps
                  </a>
                )}
                {directionsUrl && (
                  <a
                    href={directionsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="h-9 px-3.5 rounded-lg bg-[#C24A18] hover:bg-[#A63D12] text-white text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Navigation className="w-3.5 h-3.5" />
                    Get Directions
                  </a>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
