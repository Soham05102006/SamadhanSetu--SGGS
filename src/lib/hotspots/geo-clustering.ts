import type {
  GeoClusterCandidate,
  HotspotConfig,
  LocationPrecision,
  NormalizedComplaint,
} from "./hotspot-types";

const EARTH_RADIUS_KM = 6371;

export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function dbscanIndices(
  items: NormalizedComplaint[],
  epsKm: number,
  minPts: number
): { clusters: number[][]; noise: number[] } {
  const n = items.length;
  const visited = new Uint8Array(n);
  const assigned = new Uint8Array(n);
  const clusters: number[][] = [];
  const noise: number[] = [];

  const regionQuery = (idx: number): number[] => {
    const p = items[idx];
    const neighbors: number[] = [];
    for (let j = 0; j < n; j++) {
      const q = items[j];
      if (
        p.latitude !== null &&
        p.longitude !== null &&
        q.latitude !== null &&
        q.longitude !== null &&
        haversineKm(p.latitude, p.longitude, q.latitude, q.longitude) <= epsKm
      ) {
        neighbors.push(j);
      }
    }
    return neighbors;
  };

  for (let i = 0; i < n; i++) {
    if (visited[i]) continue;
    visited[i] = 1;
    const neighbors = regionQuery(i);
    if (neighbors.length < minPts) {
      noise.push(i);
      continue;
    }

    const cluster: number[] = [];
    const queue = [...neighbors];
    assigned[i] = 1;
    cluster.push(i);

    while (queue.length > 0) {
      const curr = queue.shift()!;
      if (!visited[curr]) {
        visited[curr] = 1;
        const currNeighbors = regionQuery(curr);
        if (currNeighbors.length >= minPts) {
          for (const nb of currNeighbors) {
            if (!visited[nb]) queue.push(nb);
          }
        }
      }
      if (!assigned[curr]) {
        assigned[curr] = 1;
        cluster.push(curr);
      }
    }

    clusters.push(cluster);
  }

  return { clusters, noise };
}

function computeCentroid(items: NormalizedComplaint[]): {
  latitude: number | null;
  longitude: number | null;
  concentration: number;
} {
  const withCoords = items.filter((c) => c.latitude !== null && c.longitude !== null);
  if (withCoords.length === 0) {
    return { latitude: null, longitude: null, concentration: 0.45 };
  }
  const lat = withCoords.reduce((s, c) => s + (c.latitude ?? 0), 0) / withCoords.length;
  const lng = withCoords.reduce((s, c) => s + (c.longitude ?? 0), 0) / withCoords.length;
  if (withCoords.length === 1) {
    return { latitude: Number(lat.toFixed(6)), longitude: Number(lng.toFixed(6)), concentration: 0.7 };
  }
  const avgDist =
    withCoords.reduce((s, c) => s + haversineKm(lat, lng, c.latitude!, c.longitude!), 0) /
    withCoords.length;
  // Tighter radius -> higher concentration (0..1)
  const concentration = Math.max(0.25, Math.min(1, 1 - avgDist / 2.5));
  return {
    latitude: Number(lat.toFixed(6)),
    longitude: Number(lng.toFixed(6)),
    concentration: Number(concentration.toFixed(3)),
  };
}

function slugify(val: string): string {
  return val
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40) || "unspecified";
}

/**
 * Clusters normalized complaints by (normalized_issue_group + geography):
 * 1. Exact coordinate DBSCAN when coordinates are available.
 * 2. Normalized locality/ward fallback when coordinates are missing (never fabricating coords).
 */
export function buildGeoCategoryClusters(
  complaints: NormalizedComplaint[],
  config: HotspotConfig
): GeoClusterCandidate[] {
  const byGroup = new Map<string, NormalizedComplaint[]>();
  for (const c of complaints) {
    const arr = byGroup.get(c.normalized_issue_group) ?? [];
    arr.push(c);
    byGroup.set(c.normalized_issue_group, arr);
  }

  const results: GeoClusterCandidate[] = [];

  for (const [issueGroup, groupItems] of byGroup.entries()) {
    const withCoords = groupItems.filter((c) => c.has_valid_coords);
    const withoutCoords = groupItems.filter((c) => !c.has_valid_coords);

    // 1. Coordinate-based DBSCAN (allow minPts=2 so emerging & safety hotspots can form)
    const minPts = Math.max(2, Math.min(config.emerging_min_count, config.safety_min_count));
    const { clusters, noise } = dbscanIndices(withCoords, config.dbscan_radius_km, minPts);

    for (let idx = 0; idx < clusters.length; idx++) {
      const members = clusters[idx].map((i) => withCoords[i]);
      const centroid = computeCentroid(members);
      const rep = members[0];
      const ward = members.find((m) => m.ward_name)?.ward_name ?? null;
      const locName = ward || rep.locality || rep.taluka || "Coordinate Cluster";
      const locId = `${slugify(rep.taluka || "nanded")}:${slugify(locName)}`;

      // Check if any coordinate-less complaints in the same normalized locality match this cluster
      const extraLocalityMatches: NormalizedComplaint[] = [];
      for (let k = withoutCoords.length - 1; k >= 0; k--) {
        const w = withoutCoords[k];
        if (w.normalized_locality && rep.normalized_locality && w.normalized_locality === rep.normalized_locality) {
          extraLocalityMatches.push(w);
          withoutCoords.splice(k, 1);
        }
      }

      const allMembers = [...members, ...extraLocalityMatches];
      results.push({
        cluster_key: `${issueGroup}::GEO::${locId}::${idx}`,
        location_identifier: locId,
        location_name: locName,
        taluka: rep.taluka,
        locality: rep.locality || locName,
        ward_name: ward,
        latitude: centroid.latitude,
        longitude: centroid.longitude,
        location_precision: "EXACT_COORDS",
        geo_concentration: centroid.concentration,
        complaints: allMembers,
      });
    }

    // Add noise coordinate items to locality fallback pool so they can still match if locality matches
    const fallbackPool = [...withoutCoords, ...noise.map((i) => withCoords[i])];
    const byLocality = new Map<string, NormalizedComplaint[]>();
    for (const item of fallbackPool) {
      const locKey =
        item.location_precision === "INSUFFICIENT"
          ? `insufficient:${item.grievance_id}`
          : `${slugify(item.taluka || "nanded")}:${slugify(item.normalized_locality || item.locality || item.taluka)}`;
      const arr = byLocality.get(locKey) ?? [];
      arr.push(item);
      byLocality.set(locKey, arr);
    }

    for (const [locId, members] of byLocality.entries()) {
      if (members.length < minPts) continue;
      const rep = members[0];
      const ward = members.find((m) => m.ward_name)?.ward_name ?? null;
      const hasWard = Boolean(ward);
      const hasLocality = Boolean(rep.normalized_locality && rep.normalized_locality !== slugify(rep.taluka));
      const precision: LocationPrecision = hasWard
        ? "WARD"
        : hasLocality
          ? "LOCALITY"
          : rep.taluka
            ? "TALUKA_FALLBACK"
            : "INSUFFICIENT";

      const centroid = computeCentroid(members);
      const locName = ward || rep.locality || rep.taluka || "Unspecified Locality";

      results.push({
        cluster_key: `${issueGroup}::LOC::${locId}`,
        location_identifier: locId,
        location_name: locName,
        taluka: rep.taluka,
        locality: rep.locality || locName,
        ward_name: ward,
        latitude: centroid.latitude,
        longitude: centroid.longitude,
        location_precision: precision,
        geo_concentration: precision === "WARD" ? 0.65 : precision === "LOCALITY" ? 0.55 : 0.3,
        complaints: members,
      });
    }
  }

  return results;
}
