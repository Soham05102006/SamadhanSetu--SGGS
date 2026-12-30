export function isDemoCredentialsDisabled(): boolean {
  if (process.env.DISABLE_DEMO_CREDENTIALS === "true") return true;
  // In cloud production deployments (e.g., Vercel), disable demo credentials unless explicitly opted in
  if (
    process.env.NODE_ENV === "production" &&
    process.env.VERCEL === "1" &&
    process.env.ALLOW_DEMO_CREDENTIALS !== "true"
  ) {
    return true;
  }
  return false;
}

export function getSeededDemoPassword(userId: string): string | null {
  const id = userId.toUpperCase();
  if (id === "USR-ADMIN-01") return "Admin#Nanded2026!";
  if (id === "USR-CAT-INFRA") return "CatInfra#2026!";
  if (id === "USR-CAT-SAFETY") return "CatSafety#2026!";
  if (id === "USR-CAT-CIVIC") return "CatCivic#2026!";
  const deptCatMatch = id.match(/^USR-CAT-(D\d{3})$/);
  if (deptCatMatch) return `Grievance#${deptCatMatch[1]}#2026!`;
  const offMatch = id.match(/^USR-OFF-(D\d{3})$/);
  if (offMatch) return `Officer#${offMatch[1]}#2026`;
  const staffMatch = id.match(/^USR-STAFF-(D\d{3})$/);
  if (staffMatch) return `Staff#${staffMatch[1]}#2026`;
  const rosterStaffMatch = id.match(/^USR-STF-(D\d{3}-[A-Z0-9]+)$/);
  if (rosterStaffMatch) return `Staff#${rosterStaffMatch[1]}#2026`;
  const citizenMatch = id.match(/^USR-CITIZEN-(\d+)$/);
  if (citizenMatch) return `Citizen#${citizenMatch[1]}#2026`;
  return null;
}

export function isSeededDemoAccount(userId: string): boolean {
  return getSeededDemoPassword(userId) !== null;
}
