export const NANDED_TALUKAS: string[] = [
  "Ardhapur",
  "Bhokar",
  "Biloli",
  "Degloor",
  "Dharmabad",
  "Hadgaon",
  "Himayatnagar",
  "Kandhar",
  "Kinwat",
  "Loha",
  "Mahur",
  "Mudkhed",
  "Mukhed",
  "Naigaon",
  "Nanded",
  "Umri",
];

export interface SupportedCityConfig {
  city: string;
  district?: string;
  state: string;
  active: boolean;
  center?: [number, number];
  defaultZoom?: number;
  talukas: string[];
  bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number };
}

export const DEFAULT_SUPPORTED_CITIES: SupportedCityConfig[] = [
  {
    city: "Nanded",
    district: "Nanded",
    state: "Maharashtra",
    active: true,
    center: [19.145, 77.319],
    defaultZoom: 12,
    talukas: NANDED_TALUKAS,
    bounds: {
      minLat: 18.25,
      maxLat: 19.95,
      minLng: 76.75,
      maxLng: 78.5,
    },
  },
];

export function getAllSupportedTalukas(
  cities: SupportedCityConfig[] = DEFAULT_SUPPORTED_CITIES
): string[] {
  return Array.from(new Set(cities.flatMap((c) => c.talukas))).sort((a, b) =>
    a.localeCompare(b)
  );
}

export function isWithinSupportedCityBounds(
  lat: number,
  lng: number,
  cities: SupportedCityConfig[] = DEFAULT_SUPPORTED_CITIES
): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  return cities.some((c) => {
    if (!c.bounds) return true;
    return (
      lat >= c.bounds.minLat &&
      lat <= c.bounds.maxLat &&
      lng >= c.bounds.minLng &&
      lng <= c.bounds.maxLng
    );
  });
}
