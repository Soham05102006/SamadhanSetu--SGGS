export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const [{ warmDb }, { getSupportedCities }, { listCategories, listDepartments }] =
        await Promise.all([
          import("@/lib/db"),
          import("@/lib/city-service"),
          import("@/lib/grievance-service"),
        ]);
      await warmDb();
      await Promise.allSettled([
        getSupportedCities(),
        listDepartments(),
        listCategories(),
      ]);
    } catch (err) {
      console.warn(
        "[instrumentation] warm-up skipped:",
        err instanceof Error ? err.message : String(err)
      );
    }
  }
}
