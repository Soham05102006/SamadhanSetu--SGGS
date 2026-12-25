export async function register() {
  if (
    process.env.NEXT_RUNTIME === "nodejs" &&
    process.env.NEXT_PHASE !== "phase-production-build"
  ) {
    // Pre-warm the Supabase Postgres TLS pool, schema probe, and core metadata caches on server start
    void import("@/lib/db")
      .then(async (m) => {
        await m.warmDb();
        await Promise.allSettled([
          import("@/lib/grievance-service").then((g) =>
            Promise.all([g.listDepartments(), g.listCategories()])
          ),
          import("@/lib/auth").then((a) => a.listDemoAccounts()),
        ]);
      })
      .catch(() => {});
  }
}
