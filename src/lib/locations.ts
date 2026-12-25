export const NANDED_TALUKAS: string[] = [
  "Nanded",
  "Ardhapur",
  "Mudkhed",
  "Bhokar",
  "Umri",
  "Loha",
  "Kandhar",
  "Kinwat",
  "Mahur",
  "Hadgaon",
  "Himayatnagar",
  "Degloor",
  "Biloli",
  "Dharmabad",
  "Naigaon",
  "Mukhed",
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
  {
    city: "Nagpur",
    district: "Nagpur",
    state: "Maharashtra",
    active: true,
    center: [21.1458, 79.0882],
    defaultZoom: 12,
    talukas: [
      "Nagpur",
      "Nagpur Urban",
      "Nagpur Rural",
      "Kamptee",
      "Hingna",
      "Umred",
      "Katol",
      "Savner",
      "Ramtek",
      "Mouda",
      "Kalmeshwar",
      "Narkhed",
    ],
    bounds: {
      minLat: 20.55,
      maxLat: 21.75,
      minLng: 78.4,
      maxLng: 79.65,
    },
  },
  {
    city: "Wardha",
    district: "Wardha",
    state: "Maharashtra",
    active: true,
    center: [20.7453, 78.6022],
    defaultZoom: 12,
    talukas: [
      "Wardha",
      "Hinganghat",
      "Arvi",
      "Deoli",
      "Seloo",
      "Samudrapur",
      "Ashti",
      "Karanja",
    ],
    bounds: {
      minLat: 20.3,
      maxLat: 21.25,
      minLng: 78.05,
      maxLng: 79.15,
    },
  },
  {
    city: "Chandrapur",
    district: "Chandrapur",
    state: "Maharashtra",
    active: true,
    center: [19.9615, 79.2961],
    defaultZoom: 12,
    talukas: [
      "Chandrapur",
      "Ballarpur",
      "Bhadravati",
      "Warora",
      "Brahmapuri",
      "Chimur",
      "Mul",
      "Rajura",
      "Nagbhid",
      "Sindewahi",
      "Gondpipri",
    ],
    bounds: {
      minLat: 19.35,
      maxLat: 20.75,
      minLng: 78.8,
      maxLng: 80.15,
    },
  },
];

export function getAllSupportedTalukas(
  cities: SupportedCityConfig[] = DEFAULT_SUPPORTED_CITIES
): string[] {
  return Array.from(new Set(cities.flatMap((c) => c.talukas)));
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
