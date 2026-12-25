export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface NandedWardFeature {
  type: "Feature";
  properties: {
    wardCode: string;
    wardName: string;
    zone: string;
  };
  geometry: {
    type: "Polygon";
    coordinates: number[][][];
  };
}

export interface NandedMunicipalBoundaryGeoJson {
  type: "FeatureCollection";
  features: Array<{
    type: "Feature";
    properties: {
      name: string;
      code: string;
      authority: string;
    };
    geometry: {
      type: "Polygon";
      coordinates: number[][][];
    };
  }>;
}

/**
 * Nanded-Waghala Municipal Corporation (NWMC) authoritative viewport & bounds.
 * Focused exclusively on Nanded city municipal jurisdiction (not Nanded district).
 */
export const NANDED_CITY_CENTER: [number, number] = [19.145, 77.319];
export const NANDED_CITY_DEFAULT_ZOOM = 13;
export const NANDED_CITY_MIN_ZOOM = 12;
export const NANDED_CITY_MAX_ZOOM = 18;

export const NANDED_MUNICIPAL_BOUNDS = {
  minLat: 19.085,
  maxLat: 19.225,
  minLng: 77.245,
  maxLng: 77.395,
} as const;

export const NANDED_PAN_BOUNDS: [[number, number], [number, number]] = [
  [19.055, 77.215],
  [19.255, 77.425],
];

/**
 * Nanded-Waghala Municipal Corporation (NWMC) outer municipal boundary polygon ([lng, lat]).
 */
export const NANDED_MUNICIPAL_BOUNDARY_GEOJSON: NandedMunicipalBoundaryGeoJson = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: {
        name: "Nanded-Waghala Municipal Corporation",
        code: "NWMC",
        authority: "Nanded-Waghala City Municipal Corporation",
      },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [77.252, 19.162],
            [77.268, 19.192],
            [77.302, 19.218],
            [77.345, 19.214],
            [77.382, 19.195],
            [77.391, 19.155],
            [77.378, 19.115],
            [77.348, 19.092],
            [77.302, 19.091],
            [77.265, 19.112],
            [77.251, 19.138],
            [77.252, 19.162],
          ],
        ],
      },
    },
  ],
};

/**
 * Representative NWMC Municipal Ward / Zone polygons for ward-level GIS overlay & auto-detection.
 */
export const NANDED_WARDS_GEOJSON: {
  type: "FeatureCollection";
  features: NandedWardFeature[];
} = {
  type: "FeatureCollection",
  features: [
    {
      type: "Feature",
      properties: { wardCode: "NWMC-W01", wardName: "Taroda & Hingoli Gate", zone: "North" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [77.268, 19.175],
            [77.322, 19.175],
            [77.322, 19.216],
            [77.298, 19.216],
            [77.268, 19.192],
            [77.268, 19.175],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { wardCode: "NWMC-W02", wardName: "Vazirabad & Shivaji Nagar", zone: "Central" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [77.285, 19.145],
            [77.335, 19.145],
            [77.335, 19.175],
            [77.285, 19.175],
            [77.285, 19.145],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { wardCode: "NWMC-W03", wardName: "Waghala & Workshop Corner", zone: "West" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [77.252, 19.125],
            [77.285, 19.125],
            [77.285, 19.175],
            [77.252, 19.162],
            [77.252, 19.125],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { wardCode: "NWMC-W04", wardName: "Mondha & Old Nanded", zone: "East-Central" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [77.335, 19.145],
            [77.388, 19.145],
            [77.382, 19.195],
            [77.335, 19.210],
            [77.335, 19.145],
          ],
        ],
      },
    },
    {
      type: "Feature",
      properties: { wardCode: "NWMC-W05", wardName: "CIDCO & New Nanded", zone: "South" },
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [77.265, 19.092],
            [77.348, 19.092],
            [77.375, 19.115],
            [77.375, 19.145],
            [77.265, 19.145],
            [77.265, 19.092],
          ],
        ],
      },
    },
  ],
};

/**
 * Ray-casting point-in-polygon check (ring is array of [lng, lat]).
 */
export function isPointInRing(lat: number, lng: number, ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0];
    const yi = ring[i][1];
    const xj = ring[j][0];
    const yj = ring[j][1];
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

export function isWithinNandedMunicipalBoundary(lat: number, lng: number): boolean {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (
    lat < NANDED_MUNICIPAL_BOUNDS.minLat ||
    lat > NANDED_MUNICIPAL_BOUNDS.maxLat ||
    lng < NANDED_MUNICIPAL_BOUNDS.minLng ||
    lng > NANDED_MUNICIPAL_BOUNDS.maxLng
  ) {
    return false;
  }
  const ring = NANDED_MUNICIPAL_BOUNDARY_GEOJSON.features[0].geometry.coordinates[0];
  return isPointInRing(lat, lng, ring);
}

export function detectNandedWard(lat: number, lng: number): { wardCode: string; wardName: string } | null {
  if (!isWithinNandedMunicipalBoundary(lat, lng)) return null;
  for (const feature of NANDED_WARDS_GEOJSON.features) {
    const ring = feature.geometry.coordinates[0];
    if (isPointInRing(lat, lng, ring)) {
      return {
        wardCode: feature.properties.wardCode,
        wardName: feature.properties.wardName,
      };
    }
  }
  return null;
}
