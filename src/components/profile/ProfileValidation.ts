export interface PasswordRuleResult {
  id: string;
  label: string;
  passed: boolean;
}

export function evaluatePasswordRules(password: string): {
  rules: PasswordRuleResult[];
  score: number;
  strengthLabel: "Weak" | "Fair" | "Good" | "Strong";
  allPassed: boolean;
} {
  const rules: PasswordRuleResult[] = [
    { id: "len", label: "At least 8 characters", passed: password.length >= 8 },
    { id: "upper", label: "One uppercase letter (A-Z)", passed: /[A-Z]/.test(password) },
    { id: "lower", label: "One lowercase letter (a-z)", passed: /[a-z]/.test(password) },
    { id: "num", label: "One number (0-9)", passed: /[0-9]/.test(password) },
    { id: "spec", label: "One special character (!@#$...)", passed: /[^A-Za-z0-9]/.test(password) },
  ];

  const score = rules.filter((r) => r.passed).length;
  const strengthLabel: "Weak" | "Fair" | "Good" | "Strong" =
    score <= 2 ? "Weak" : score === 3 ? "Fair" : score === 4 ? "Good" : "Strong";

  return {
    rules,
    score,
    strengthLabel,
    allPassed: score === rules.length,
  };
}

export function validatePersonalInfoFields(input: {
  first_name: string;
  last_name: string;
  email: string;
  phone: string;
}): Record<string, string> {
  const errors: Record<string, string> = {};
  const first = input.first_name.trim();
  const last = input.last_name.trim();
  const email = input.email.trim();
  const phone = input.phone.trim();

  if (!first || first.length < 2 || first.length > 50) {
    errors.first_name = "First name must be 2 to 50 characters.";
  }
  if (last.length > 60) {
    errors.last_name = "Last name must be 60 characters or fewer.";
  }
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    errors.email = "Enter a valid email address.";
  }
  if (phone) {
    const digits = phone.replace(/[\s\-().]/g, "");
    if (!/^\+?\d{10,13}$/.test(digits)) {
      errors.phone = "Enter 10 to 13 digits (optional + prefix).";
    }
  }
  return errors;
}

export const MAX_AVATAR_BYTES = 2 * 1024 * 1024;
export const ALLOWED_AVATAR_MIMES = new Set(["image/jpeg", "image/png", "image/webp"]);
export const ALLOWED_AVATAR_EXT = /\.(jpe?g|png|webp)$/i;
