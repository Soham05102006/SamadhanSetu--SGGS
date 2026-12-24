import type { UserRole } from "./types";

export type StaffNavSection =
  | "dashboard"
  | "queue"
  | "map"
  | "analytics"
  | "reports"
  | "team"
  | "grievance-officers"
  | "comms"
  | "quarantine"
  | "directory"
  | "admin"
  | "profile"
  | "sessions";

export interface StaffNavItem {
  id: StaffNavSection;
  label: string;
  roles: UserRole[];
}

export const STAFF_NAV_ITEMS: StaffNavItem[] = [
  {
    id: "dashboard",
    label: "Overview",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "queue",
    label: "Complaint Queue",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "map",
    label: "Department Map",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "analytics",
    label: "Analytics",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "reports",
    label: "Reports",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "team",
    label: "Department Staff",
    roles: ["DEPT_OFFICER", "ADMIN"],
  },
  {
    id: "grievance-officers",
    label: "Grievance Officers",
    roles: ["DEPT_OFFICER"],
  },
  {
    id: "comms",
    label: "Requests & Comms",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "quarantine",
    label: "Flagged / Spam",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "directory",
    label: "Dept & Category Guide",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "admin",
    label: "Admin Console",
    roles: ["ADMIN"],
  },
  {
    id: "profile",
    label: "My Profile",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
  {
    id: "sessions",
    label: "Active Sessions",
    roles: ["DEPT_OFFICER", "CATEGORY_OFFICER", "ADMIN"],
  },
];

export function getAllowedNavForRole(role: UserRole): StaffNavItem[] {
  return STAFF_NAV_ITEMS.filter((item) => item.roles.includes(role)).map((item) => {
    if (item.id === "map" && role === "CATEGORY_OFFICER") {
      return { ...item, label: "Category Map" };
    }
    return item;
  });
}

export const ROLE_DESCRIPTIONS: Record<UserRole, string> = {
  CITIZEN: "Submit complaints in EN/HI/MR, track status, reply to information requests, and dispute or reopen resolved cases.",
  DEPT_STAFF:
    "View assigned department field tasks, inspect locations, update work progress, upload completion evidence, and submit leave requests.",
  DEPT_OFFICER:
    "Review incoming department complaints for completeness, request missing details, flag suspected spam, accept/assign work, create mock work orders, resolve eligible routine cases, or escalate policy-restricted cases.",
  CATEGORY_OFFICER:
    "Review sensitive, identity-hidden, disputed, low-confidence, overdue, and escalated cases within assigned categories.",
  ADMIN:
    "Monitor aggregate system health, manage staff assignments, inspect department maps, and run synthetic AI quality evaluations.",
};
