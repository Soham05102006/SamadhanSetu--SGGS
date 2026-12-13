import type { UserRole } from "./types";

export type StaffNavSection = "dashboard" | "queue" | "quarantine" | "directory" | "admin";

export interface StaffNavItem {
  id: StaffNavSection;
  label: string;
  roles: UserRole[];
}

export const STAFF_NAV_ITEMS: StaffNavItem[] = [
  {
    id: "dashboard",
    label: "Dashboard",
    roles: ["DEPT_OPERATOR", "DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "queue",
    label: "Complaint Queue",
    roles: ["DEPT_OPERATOR", "DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "quarantine",
    label: "Flagged / Spam",
    roles: ["DEPT_OPERATOR", "DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "directory",
    label: "Dept & Category Guide",
    roles: ["DEPT_OPERATOR", "DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "admin",
    label: "Admin Console",
    roles: ["ADMIN"],
  },
];

export function getAllowedNavForRole(role: UserRole): StaffNavItem[] {
  return STAFF_NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  CITIZEN: "Submit complaints in EN/HI/MR, track status, reply to information requests, and dispute or reopen resolved cases.",
  DEPT_OPERATOR: "Review incoming department complaints for completeness, request missing details, flag spam, or forward to the Department Officer.",
  DEPT_OFFICER: "Accept department cases, create mock work orders, resolve eligible routine issues, or escalate sensitive/disputed cases.",
  CATEGORY_OFFICER: "Review sensitive, identity-hidden, disputed, low-confidence, and escalated cases within assigned categories.",
  ADMIN: "Monitor aggregate system health, manage staff department/category assignments, and run synthetic AI quality evaluations.",
};

