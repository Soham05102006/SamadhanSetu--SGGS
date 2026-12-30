import { getCachedAsync, invalidateCache } from "@/lib/server-cache";
import type { ActivePolicySnapshot } from "./policy-types";

const ACTIVE_POLICY_CACHE_KEY = "policy:active:snapshot";
const ACTIVE_POLICY_TTL_MS = 60_000;

export async function getCachedActivePolicy(
  loader: () => Promise<ActivePolicySnapshot | null>
): Promise<ActivePolicySnapshot | null> {
  return getCachedAsync(ACTIVE_POLICY_CACHE_KEY, ACTIVE_POLICY_TTL_MS, loader);
}

export function invalidatePolicyCaches(): void {
  invalidateCache(["policy:", "meta:", "triage:", "admin:", "dept:"]);
}
