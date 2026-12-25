import { getDb } from "./db";
import { isWithinNandedMunicipalBoundary } from "./nanded-gis";
import { SAMPLE_TALUKAS } from "./triage";

export interface SupportedCityConfig {
  city: string;
  state: string;
  active: boolean;
  talukas: string[];
  bounds?: { minLat: number; maxLat: number; minLng: number; maxLng: number };
}

export const DEFAULT_SUPPORTED_CITIES: SupportedCityConfig[] = [
  {
    city: "Nanded",
    state: "Maharashtra",
    active: true,
    talukas: SAMPLE_TALUKAS,
    bounds: {
      minLat: 18.25,
      maxLat: 19.95,
      minLng: 76.75,
      maxLng: 78.5,
    },
  },
];

// Known unsupported cities so explicit mentions in taluka/city/locality are caught cleanly
const UNSUPPORTED_CITY_NAMES = [
  "mumbai",
  "pune",
  "nagpur",
  "nashik",
  "aurangabad",
  "chhatrapati sambhajinagar",
  "thane",
  "delhi",
  "new delhi",
  "bengaluru",
  "bangalore",
  "hyderabad",
  "chennai",
  "kolkata",
  "ahmedabad",
  "surat",
  "jaipur",
  "lucknow",
  "indore",
  "bhopal",
  "solapur",
  "kolhapur",
  "amravati",
  "akola",
  "latur",
  "parbhani",
  "jalna",
  "beed",
  "satara",
  "sangli",
];

export async function getSupportedCities(): Promise<SupportedCityConfig[]> {
  try {
    const db = await getDb();
    const row = (await db
      .prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'supported_cities_json'")
      .get()) as { setting_value?: string } | undefined;
    if (row?.setting_value) {
      const parsed = JSON.parse(row.setting_value) as SupportedCityConfig[];
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.filter((c) => c.active);
      }
    }
  } catch {
    // Fallback to default platform cities
  }
  return DEFAULT_SUPPORTED_CITIES;
}

export async function validateComplaintServiceArea(input: {
  cityOrTaluka?: string;
  locality?: string;
  lat?: number | null;
  lng?: number | null;
}): Promise<
  | { ok: true; normalizedTaluka: string }
  | { ok: false; error: string }
> {
  const cities = await getSupportedCities();
  const activeTalukas = new Set(
    cities.flatMap((c) => [c.city, ...c.talukas]).map((t) => t.toLowerCase())
  );
  const cityNamesText = cities.map((c) => c.city).join(", ") || "Nanded";
  const rejectionMsg = `Complaints are currently accepted only within ${cityNamesText} and other supported platform cities. Please select a valid complaint location.`;

  const rawTaluka = String(input.cityOrTaluka ?? "").trim();
  const rawLocality = String(input.locality ?? "").trim();

  // Check coordinates against Nanded-Waghala Municipal Corporation boundary when supplied
  if (typeof input.lat === "number" && typeof input.lng === "number" && Number.isFinite(input.lat) && Number.isFinite(input.lng)) {
    if (!isWithinNandedMunicipalBoundary(input.lat, input.lng)) {
      return {
        ok: false,
        error:
          "Selected map coordinates are outside Nanded-Waghala Municipal Corporation jurisdiction. Please select a location inside Nanded city.",
      };
    }
  }

  // Reject explicit unsupported city names in city/taluka or locality
  const combinedLoc = `${rawTaluka} ${rawLocality}`.toLowerCase();
  for (const bad of UNSUPPORTED_CITY_NAMES) {
    const re = new RegExp(`\\b${bad.replace(/\s+/g, "\\s+")}\\b`, "i");
    if (re.test(combinedLoc) && !activeTalukas.has(bad)) {
      return { ok: false, error: rejectionMsg };
    }
  }

  if (rawTaluka && rawTaluka.toLowerCase() !== "auto") {
    const matched = cities
      .flatMap((c) => c.talukas)
      .find((t) => t.toLowerCase() === rawTaluka.toLowerCase());
    if (!matched && !activeTalukas.has(rawTaluka.toLowerCase())) {
      return { ok: false, error: rejectionMsg };
    }
    return { ok: true, normalizedTaluka: matched ?? rawTaluka };
  }

  return { ok: true, normalizedTaluka: rawTaluka || "Nanded" };
}
