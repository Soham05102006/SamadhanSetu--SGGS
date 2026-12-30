import { getDb, type DbClient } from "@/lib/db";
import type { SessionContext } from "@/lib/types";
import { createPolicyRuleResolver } from "./policy-evaluation";
import { getActivePolicySnapshot, loadPolicySnapshotByVersion } from "./policy-version-service";

export interface CitizenImpactFilters {
  departmentId?: string;
  categoryId?: string;
  taluka?: string;
}

export interface AreaImpactBreakdown {
  taluka: string;
  wardOrLocality: string;
  totalComplaints: number;
  openComplaints: number;
  verifiedGpsCount: number;
  centroidApproximateCount: number;
  avgBaselineSlaDays: number;
  avgProposedSlaDays: number;
  expectedWaitReductionDays: number;
  status: "IMPROVED" | "EXTENDED" | "UNCHANGED";
}

export interface AggregatedMapCluster {
  clusterId: string;
  lat: number;
  lng: number;
  taluka: string;
  complaintCount: number;
  verifiedGpsCount: number;
  centroidApproximateCount: number;
  avgSlaDeltaDays: number;
}

export interface CitizenImpactPreviewResult {
  candidateVersionId: string;
  baselineVersionId: string | null;
  totalAffectedComplaints: number;
  openAffectedComplaints: number;
  totalEvaluatedComplaints: number;
  verifiedGpsCount: number;
  centroidApproximateCount: number;
  suppressedSmallClusterCount: number;
  privacyNote: string;
  areaBreakdowns: AreaImpactBreakdown[];
  mapClusters: AggregatedMapCluster[];
  areasLikelyToBenefit: string[];
  areasAtRiskOfPoorService: string[];
  inequalityWarnings: string[];
  generatedAt: string;
}

const MIN_MAP_CLUSTER_SIZE = 3;

export async function generateCitizenImpactPreview(
  candidateVersionId: string,
  session: SessionContext,
  baselineVersionId?: string | null,
  filters?: CitizenImpactFilters,
  dbOverride?: DbClient
): Promise<CitizenImpactPreviewResult> {
  if (!session.isAuthenticated || session.role !== "ADMIN") {
    throw new Error("Forbidden: ADMIN role required for Citizen Impact Preview.");
  }

  const db = dbOverride ?? (await getDb());
  const [candidateSnap, baselineSnap] = await Promise.all([
    loadPolicySnapshotByVersion(candidateVersionId, db),
    baselineVersionId ? loadPolicySnapshotByVersion(baselineVersionId, db) : getActivePolicySnapshot(db),
  ]);
  if (!candidateSnap) {
    throw new Error(`Candidate policy "${candidateVersionId}" not found.`);
  }

  // Strictly non-PII columns: never select citizen_name, citizen_contact, or citizen_user_id
  const rows = await db
    .prepare(
      `SELECT category_id, department_id, broad_location_taluka, broad_location_locality,
              ward_name, status, sla_days, latitude, longitude, location_method
       FROM grievances
       ORDER BY submission_date DESC
       LIMIT 1000`
    )
    .all<{
      category_id: string;
      department_id: string;
      broad_location_taluka: string;
      broad_location_locality: string;
      ward_name: string | null;
      status: string;
      sla_days: number;
      latitude: number | null;
      longitude: number | null;
      location_method: string | null;
    }>();

  const areaMap = new Map<
    string,
    {
      taluka: string;
      wardOrLocality: string;
      total: number;
      open: number;
      verifiedGps: number;
      centroid: number;
      sumBaseSla: number;
      sumPropSla: number;
    }
  >();

  const gridMap = new Map<
    string,
    {
      lat: number;
      lng: number;
      taluka: string;
      count: number;
      verifiedGps: number;
      centroid: number;
      sumDelta: number;
    }
  >();

  let totalEvaluated = 0;
  let totalAffected = 0;
  let openAffected = 0;
  let verifiedGpsCount = 0;
  let centroidApproximateCount = 0;

  const resolveBase = baselineSnap ? createPolicyRuleResolver(baselineSnap) : null;
  const resolveCand = createPolicyRuleResolver(candidateSnap);

  for (const r of rows) {
    const baseRule = resolveBase ? resolveBase(r.category_id, r.broad_location_taluka) : null;
    const candRule = resolveCand(r.category_id, r.broad_location_taluka);

    const effDept = candRule?.departmentId ?? baseRule?.departmentId ?? r.department_id;
    if (filters?.departmentId && effDept !== filters.departmentId) continue;
    if (filters?.categoryId && r.category_id !== filters.categoryId) continue;
    if (
      filters?.taluka &&
      r.broad_location_taluka.toLowerCase() !== filters.taluka.trim().toLowerCase()
    ) {
      continue;
    }

    totalEvaluated += 1;
    const baseSla = baseRule?.slaDays ?? Number(r.sla_days || 5);
    const propSla = candRule?.slaDays ?? baseSla;
    const isOpen = r.status !== "RESOLVED" && r.status !== "CLOSED";
    const changed =
      baseSla !== propSla ||
      (baseRule?.departmentId ?? r.department_id) !== effDept;

    if (changed) {
      totalAffected += 1;
      if (isOpen) openAffected += 1;
    }

    const isVerifiedGps =
      r.latitude !== null &&
      r.longitude !== null &&
      (r.location_method === "MAP_PIN" || r.location_method === "GPS");
    if (isVerifiedGps) verifiedGpsCount += 1;
    else centroidApproximateCount += 1;

    const taluka = r.broad_location_taluka || "Unspecified";
    const wardOrLocality = r.ward_name || r.broad_location_locality || "Unspecified";
    const areaKey = `${taluka}::${wardOrLocality}`;
    const areaEntry = areaMap.get(areaKey) ?? {
      taluka,
      wardOrLocality,
      total: 0,
      open: 0,
      verifiedGps: 0,
      centroid: 0,
      sumBaseSla: 0,
      sumPropSla: 0,
    };
    areaEntry.total += 1;
    if (isOpen) areaEntry.open += 1;
    if (isVerifiedGps) areaEntry.verifiedGps += 1;
    else areaEntry.centroid += 1;
    areaEntry.sumBaseSla += baseSla;
    areaEntry.sumPropSla += propSla;
    areaMap.set(areaKey, areaEntry);

    if (r.latitude !== null && r.longitude !== null) {
      // Precision reduction: round coordinates to 2 decimals (~1.1 km grid) to prevent individual tracking
      const gridLat = Number(Number(r.latitude).toFixed(2));
      const gridLng = Number(Number(r.longitude).toFixed(2));
      const gKey = `${gridLat},${gridLng}`;
      const gEntry = gridMap.get(gKey) ?? {
        lat: gridLat,
        lng: gridLng,
        taluka,
        count: 0,
        verifiedGps: 0,
        centroid: 0,
        sumDelta: 0,
      };
      gEntry.count += 1;
      if (isVerifiedGps) gEntry.verifiedGps += 1;
      else gEntry.centroid += 1;
      gEntry.sumDelta += propSla - baseSla;
      gridMap.set(gKey, gEntry);
    }
  }

  const areaBreakdowns: AreaImpactBreakdown[] = Array.from(areaMap.values())
    .map((a) => {
      const avgBase = Number((a.sumBaseSla / a.total).toFixed(2));
      const avgProp = Number((a.sumPropSla / a.total).toFixed(2));
      const reduction = Number((avgBase - avgProp).toFixed(2));
      return {
        taluka: a.taluka,
        wardOrLocality: a.wardOrLocality,
        totalComplaints: a.total,
        openComplaints: a.open,
        verifiedGpsCount: a.verifiedGps,
        centroidApproximateCount: a.centroid,
        avgBaselineSlaDays: avgBase,
        avgProposedSlaDays: avgProp,
        expectedWaitReductionDays: reduction,
        status: (reduction > 0 ? "IMPROVED" : reduction < 0 ? "EXTENDED" : "UNCHANGED") as AreaImpactBreakdown["status"],
      };
    })
    .sort((a, b) => b.totalComplaints - a.totalComplaints);

  const mapClusters: AggregatedMapCluster[] = [];
  let suppressedSmallClusterCount = 0;
  for (const [k, g] of gridMap.entries()) {
    if (g.count < MIN_MAP_CLUSTER_SIZE) {
      suppressedSmallClusterCount += 1;
      continue;
    }
    mapClusters.push({
      clusterId: k,
      lat: g.lat,
      lng: g.lng,
      taluka: g.taluka,
      complaintCount: g.count,
      verifiedGpsCount: g.verifiedGps,
      centroidApproximateCount: g.centroid,
      avgSlaDeltaDays: Number((g.sumDelta / g.count).toFixed(2)),
    });
  }

  const areasLikelyToBenefit = areaBreakdowns
    .filter((a) => a.expectedWaitReductionDays > 0)
    .slice(0, 5)
    .map((a) => `${a.taluka} (${a.wardOrLocality}): -${a.expectedWaitReductionDays}d target SLA`);

  const areasAtRiskOfPoorService = areaBreakdowns
    .filter((a) => a.expectedWaitReductionDays < 0 || a.openComplaints >= 5)
    .slice(0, 5)
    .map(
      (a) =>
        `${a.taluka} (${a.wardOrLocality}): ${a.openComplaints} open case(s), avg SLA ${a.avgProposedSlaDays}d`
    );

  const inequalityWarnings: string[] = [];
  const extendedAreas = areaBreakdowns.filter((a) => a.expectedWaitReductionDays < 0);
  if (extendedAreas.length > 0) {
    inequalityWarnings.push(
      `${extendedAreas.length} area(s) experience longer SLA targets under ${candidateVersionId}.`
    );
  }
  if (centroidApproximateCount > verifiedGpsCount && totalEvaluated > 0) {
    inequalityWarnings.push(
      `${centroidApproximateCount} of ${totalEvaluated} record(s) use approximate taluka/locality centroids rather than verified GPS pins.`
    );
  }

  return {
    candidateVersionId,
    baselineVersionId: baselineSnap?.version.version_id ?? null,
    totalAffectedComplaints: totalAffected,
    openAffectedComplaints: openAffected,
    totalEvaluatedComplaints: totalEvaluated,
    verifiedGpsCount,
    centroidApproximateCount,
    suppressedSmallClusterCount,
    privacyNote: `Coordinates are aggregated to ~1.1 km grid cells (2 decimal places), clusters with < ${MIN_MAP_CLUSTER_SIZE} complaints are suppressed, and zero citizen PII is returned.`,
    areaBreakdowns,
    mapClusters,
    areasLikelyToBenefit,
    areasAtRiskOfPoorService,
    inequalityWarnings,
    generatedAt: new Date().toISOString(),
  };
}
