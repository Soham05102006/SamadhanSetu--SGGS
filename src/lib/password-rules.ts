export function validatePasswordComplexity(password: string): string[] {
  const issues: string[] = [];
  if (password.length < 8) issues.push("At least 8 characters");
  if (!/[A-Z]/.test(password)) issues.push("At least one uppercase letter");
  if (!/[a-z]/.test(password)) issues.push("At least one lowercase letter");
  if (!/[0-9]/.test(password)) issues.push("At least one number");
  if (!/[^A-Za-z0-9]/.test(password)) issues.push("At least one special character");
  return issues;
}
