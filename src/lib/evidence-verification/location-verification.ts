import { getGpsToleranceMeters, type LocationVerificationResult } from "./verification-types";

/**
 * Computes great-circle distance in meters using the Haversine formula.
 */
export function haversineDistanceMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const R = 6371000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c);
}

export function verifyEvidenceLocation(params: {
  citizenLat?: number | null;
  citizenLng?: number | null;
  submittedLat?: number | null;
  submittedLng?: number | null;
  submittedAccuracyM?: number | null;
  exifLat?: number | null;
  exifLng?: number | null;
  toleranceMeters?: number;
}): LocationVerificationResult {
  const tolerance = params.toleranceMeters ?? getGpsToleranceMeters();
  const isValid = (lat?: number | null, lng?: number | null): lat is number =>
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180;

  const citizenCoords = isValid(params.citizenLat, params.citizenLng)
    ? { lat: params.citizenLat!, lng: params.citizenLng! }
    : null;
  const submittedCoords = isValid(params.submittedLat, params.submittedLng)
    ? {
        lat: params.submittedLat!,
        lng: params.submittedLng!,
        accuracyMeters: params.submittedAccuracyM ?? null,
      }
    : null;
  const exifCoords = isValid(params.exifLat, params.exifLng)
    ? { lat: params.exifLat!, lng: params.exifLng! }
    : null;

  const distSubToCitizen =
    citizenCoords && submittedCoords
      ? haversineDistanceMeters(citizenCoords.lat, citizenCoords.lng, submittedCoords.lat, submittedCoords.lng)
      : null;
  const distExifToCitizen =
    citizenCoords && exifCoords
      ? haversineDistanceMeters(citizenCoords.lat, citizenCoords.lng, exifCoords.lat, exifCoords.lng)
      : null;
  const distExifToSub =
    submittedCoords && exifCoords
      ? haversineDistanceMeters(submittedCoords.lat, submittedCoords.lng, exifCoords.lat, exifCoords.lng)
      : null;

  const warnings: string[] = [];

  if (!citizenCoords) {
    return {
      status: "UNAVAILABLE",
      toleranceMeters: tolerance,
      citizenCoords,
      submittedCoords,
      exifCoords,
      distanceSubmittedToCitizenMeters: null,
      distanceExifToCitizenMeters: null,
      distanceExifToSubmittedMeters: distExifToSub,
      summary: "Citizen complaint GPS coordinates are unavailable; automated location comparison could not run.",
      warnings: ["No reference GPS coordinates recorded on the original complaint."],
    };
  }

  if (!submittedCoords && !exifCoords) {
    return {
      status: "UNAVAILABLE",
      toleranceMeters: tolerance,
      citizenCoords,
      submittedCoords,
      exifCoords,
      distanceSubmittedToCitizenMeters: null,
      distanceExifToCitizenMeters: null,
      distanceExifToSubmittedMeters: null,
      summary: "Neither field GPS nor image EXIF GPS was provided; manual officer location check required.",
      warnings: ["Field submission did not include GPS coordinates and image lacks EXIF GPS."],
    };
  }

  if (distSubToCitizen !== null && distSubToCitizen > tolerance) {
    warnings.push(
      `Field submission GPS is ${distSubToCitizen}m away from complaint location (tolerance: ${tolerance}m).`
    );
  }
  if (distExifToCitizen !== null && distExifToCitizen > tolerance) {
    warnings.push(
      `Image EXIF GPS is ${distExifToCitizen}m away from complaint location (tolerance: ${tolerance}m).`
    );
  }
  if (distExifToSub !== null && distExifToSub > tolerance) {
    warnings.push(
      `Image EXIF GPS differs from field-submitted GPS by ${distExifToSub}m.`
    );
  }

  if (warnings.length > 0) {
    return {
      status: "MISMATCH",
      toleranceMeters: tolerance,
      citizenCoords,
      submittedCoords,
      exifCoords,
      distanceSubmittedToCitizenMeters: distSubToCitizen,
      distanceExifToCitizenMeters: distExifToCitizen,
      distanceExifToSubmittedMeters: distExifToSub,
      summary: `Location mismatch warning detected (exceeds ${tolerance}m tolerance). Human review required.`,
      warnings,
    };
  }

  const bestDist = distExifToCitizen ?? distSubToCitizen ?? 0;
  return {
    status: "CONSISTENT",
    toleranceMeters: tolerance,
    citizenCoords,
    submittedCoords,
    exifCoords,
    distanceSubmittedToCitizenMeters: distSubToCitizen,
    distanceExifToCitizenMeters: distExifToCitizen,
    distanceExifToSubmittedMeters: distExifToSub,
    summary: `Location consistent within tolerance (${bestDist}m ≤ ${tolerance}m). Note: browser GPS and EXIF can be modified and are not cryptographic proof.`,
    warnings: [],
  };
}
