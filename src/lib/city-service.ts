import { getDb } from "./db";
import { getCachedAsync } from "./server-cache";
import {
  DEFAULT_SUPPORTED_CITIES,
  getAllSupportedTalukas,
  isWithinSupportedCityBounds,
  type SupportedCityConfig,
} from "./locations";

export {
  DEFAULT_SUPPORTED_CITIES,
  getAllSupportedTalukas,
  isWithinSupportedCityBounds,
  type SupportedCityConfig,
};

// Known unsupported cities so explicit mentions in taluka/city/locality are caught cleanly
const UNSUPPORTED_CITY_NAMES = [
  "mumbai",
  "pune",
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
  "nagpur",
  "wardha",
  "chandrapur",
];

export async function getSupportedCities(): Promise<SupportedCityConfig[]> {
  return getCachedAsync("meta:supported_cities", 300_000, async () => {
    try {
      const db = await getDb();
      const row = (await db
        .prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'supported_cities_json'")
        .get()) as { setting_value?: string } | undefined;
      if (row?.setting_value) {
        const parsed = JSON.parse(row.setting_value) as SupportedCityConfig[];
        if (Array.isArray(parsed) && parsed.length > 0) {
          const active = parsed.filter((c) => c.active);
          if (active.length > 0) return active;
        }
      }
    } catch {
      // Fallback to default platform cities
    }
    return DEFAULT_SUPPORTED_CITIES;
  });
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
    cities.flatMap((c) => [c.city, c.district ?? c.city, ...c.talukas]).map((t) => t.toLowerCase())
  );
  const cityNamesText = cities.map((c) => c.city).join(", ") || "Nanded";
  const rejectionMsg =
    cities.length <= 1
      ? `Complaints are currently accepted only within ${cityNamesText} District. Please select a valid complaint location.`
      : `Complaints are currently accepted only within ${cityNamesText} and other supported platform cities. Please select a valid complaint location.`;

  const rawTaluka = String(input.cityOrTaluka ?? "").trim();
  const rawLocality = String(input.locality ?? "").trim();

  // Check coordinates against any supported city bounds when supplied
  if (typeof input.lat === "number" && typeof input.lng === "number" && Number.isFinite(input.lat) && Number.isFinite(input.lng)) {
    if (!isWithinSupportedCityBounds(input.lat, input.lng, cities)) {
      return {
        ok: false,
        error: `Selected map coordinates are outside supported service areas (${cityNamesText}).`,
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
