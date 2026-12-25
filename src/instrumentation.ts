export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    // Pre-warm the Supabase Postgres TLS pool and schema readiness probe in background on server start
    void import("@/lib/db")
      .then((m) => m.warmDb())
      .catch(() => {});
  }
}
