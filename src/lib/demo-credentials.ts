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
  if (userId === "USR-ADMIN-01") return "Admin@Nanded2026";
  if (userId === "USR-CAT-INFRA") return "Infra@2026";
  if (userId === "USR-CAT-SAFETY") return "Safety@2026";
  if (userId === "USR-CAT-CIVIC") return "Civic@2026";
  if (/^USR-OFF-(D\d{3})$/i.test(userId)) {
    const match = userId.toUpperCase().match(/^USR-OFF-(D\d{3})$/);
    if (match) return `Officer@${match[1]}!`;
  }
  if (/^USR-STAFF-(D\d{3})$/i.test(userId)) {
    const match = userId.toUpperCase().match(/^USR-STAFF-(D\d{3})$/);
    if (match) return `Staff@${match[1]}!`;
  }
  if (/^USR-CITIZEN-\d+$/i.test(userId)) {
    return "Citizen@2026";
  }
  return null;
}

export function isSeededDemoAccount(userId: string): boolean {
  return getSeededDemoPassword(userId) !== null;
}
