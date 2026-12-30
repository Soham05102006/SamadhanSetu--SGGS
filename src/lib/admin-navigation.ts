import type { UserRole } from "./types";

export type AdminNavId =
  | "overview"
  | "complaints"
  | "grievance-officers"
  | "department-officers"
  | "citizens"
  | "registry"
  | "departments-sla"
  | "policy-management"
  | "regional-map"
  | "analytics"
  | "hotspots"
  | "communication"
  | "announcements"
  | "requests"
  | "reports"
  | "ai-monitoring"
  | "learning"
  | "audit-settings"
  | "security-events"
  | "profile"
  | "sessions";

export type AdminNavSection = "OPERATIONS" | "CONFIGURATION" | "ANALYTICS" | "GOVERNANCE";

export interface AdminNavItem {
  id: AdminNavId;
  section: AdminNavSection;
  href: string;
  label: string;
  shortLabel: string;
  description: string;
  icon:
    | "LayoutDashboard"
    | "ClipboardList"
    | "UserCheck"
    | "Building2"
    | "Users"
    | "CalendarCheck"
    | "FolderCog"
    | "Map"
    | "BarChart3"
    | "Flame"
    | "MessageSquare"
    | "Newspaper"
    | "Inbox"
    | "FileText"
    | "Bot"
    | "Settings"
    | "ShieldAlert"
    | "UserCircle"
    | "Monitor";
  roles: UserRole[];
  hasComplaintBadge?: boolean;
}

export const ADMIN_NAV_ITEMS: AdminNavItem[] = [
  {
    id: "overview",
    section: "OPERATIONS",
    href: "/admin",
    label: "Executive Overview",
    shortLabel: "Overview",
    description: "Platform-wide grievance statistics, officer activity, department & regional performance, and SLA health.",
    icon: "LayoutDashboard",
    roles: ["ADMIN"],
  },
  {
    id: "complaints",
    section: "OPERATIONS",
    href: "/admin/complaints",
    label: "All Complaints",
    shortLabel: "Complaints",
    description: "Search, filter, sort, inspect, assign, reassign, and track SLA deadlines across registered complaints.",
    icon: "ClipboardList",
    roles: ["ADMIN", "DEPT_OFFICER", "CATEGORY_OFFICER"],
    hasComplaintBadge: true,
  },
  {
    id: "grievance-officers",
    section: "OPERATIONS",
    href: "/admin/grievance-officers",
    label: "Grievance Officers",
    shortLabel: "Grievance Off.",
    description: "Manage Category Grievance Officers, department & region assignments, workload, and performance.",
    icon: "UserCheck",
    roles: ["ADMIN"],
  },
  {
    id: "department-officers",
    section: "OPERATIONS",
    href: "/admin/department-officers",
    label: "Department Officers",
    shortLabel: "Dept Off.",
    description: "Manage Department Officers, department-wise rosters, officer permissions, and assigned responsibilities.",
    icon: "Building2",
    roles: ["ADMIN"],
  },
  {
    id: "citizens",
    section: "OPERATIONS",
    href: "/admin/citizens",
    label: "Citizen Management",
    shortLabel: "Citizens",
    description: "Search registered citizens, verify accounts, inspect complaint histories, and moderate account status.",
    icon: "Users",
    roles: ["ADMIN"],
  },
  {
    id: "registry",
    section: "CONFIGURATION",
    href: "/admin/registry",
    label: "Department & Category Registry",
    shortLabel: "Dept & Cat Registry",
    description: "Discover, inspect, and audit all Departments, Department Staff, and Grievance Categories in one registry.",
    icon: "Building2",
    roles: ["ADMIN"],
  },
  {
    id: "departments-sla",
    section: "CONFIGURATION",
    href: "/admin/departments-sla",
    label: "Depts, Categories & SLA",
    shortLabel: "Depts & SLA",
    description: "Manage departments, categories, resolution time limits, escalation thresholds, and assignment rules.",
    icon: "FolderCog",
    roles: ["ADMIN"],
  },
  {
    id: "policy-management",
    section: "CONFIGURATION",
    href: "/admin/policy-management",
    label: "Live Policy Management",
    shortLabel: "Policy Mgmt",
    description: "Upload, validate, preview, activate, roll back policy versions, and run controlled open-case re-evaluation.",
    icon: "Settings",
    roles: ["ADMIN"],
  },
  {
    id: "regional-map",
    section: "ANALYTICS",
    href: "/admin/regional-map",
    label: "Regional 2D Map",
    shortLabel: "Regional Map",
    description: "Interactive 2D taluka-level complaint map with status/category/department filters and privacy masking.",
    icon: "Map",
    roles: ["ADMIN", "DEPT_OFFICER", "CATEGORY_OFFICER"],
  },
  {
    id: "analytics",
    section: "ANALYTICS",
    href: "/admin/analytics",
    label: "Analytics",
    shortLabel: "Analytics",
    description: "Backend-driven complaint trends, department & officer performance, regional stats, and resolution times.",
    icon: "BarChart3",
    roles: ["ADMIN"],
  },
  {
    id: "hotspots",
    section: "ANALYTICS",
    href: "/admin/hotspots",
    label: "Recurring Hotspots",
    shortLabel: "Hotspots",
    description: "E6 Recurring Hotspot Detection Engine: geographical, departmental, temporal, and post-resolution civic problem clusters.",
    icon: "Flame",
    roles: ["ADMIN"],
  },
  {
    id: "communication",
    section: "OPERATIONS",
    href: "/admin/communication",
    label: "Communication",
    shortLabel: "Communication",
    description: "Centralized notifications to citizens and officers, official announcements, delivery logs, and channel policies.",
    icon: "MessageSquare",
    roles: ["ADMIN", "DEPT_OFFICER", "CATEGORY_OFFICER"],
  },
  {
    id: "announcements",
    section: "OPERATIONS",
    href: "/admin/announcements",
    label: "Latest Updates",
    shortLabel: "Latest Updates",
    description: "Create, edit, publish, and manage Nanded Municipal Corporation news & updates shown on the public landing sidebar.",
    icon: "Newspaper",
    roles: ["ADMIN"],
  },
  {
    id: "requests",
    section: "OPERATIONS",
    href: "/admin/requests",
    label: "Requests",
    shortLabel: "Requests",
    description: "Manage officer and citizen requests with search, filters, approval/rejection, and administrative remarks.",
    icon: "Inbox",
    roles: ["ADMIN", "DEPT_OFFICER", "CATEGORY_OFFICER"],
  },
  {
    id: "reports",
    section: "ANALYTICS",
    href: "/admin/reports",
    label: "Reports & Export",
    shortLabel: "Reports",
    description: "Generate complaint, officer, department, regional, and SLA reports with CSV, Excel, and PDF export.",
    icon: "FileText",
    roles: ["ADMIN"],
  },
  {
    id: "ai-monitoring",
    section: "ANALYTICS",
    href: "/admin/ai-monitoring",
    label: "AI Monitoring & Eval",
    shortLabel: "AI & Eval",
    description: "Monitor 6-agent triage performance, confidence & errors, synthetic eval suite, and human overrides.",
    icon: "Bot",
    roles: ["ADMIN"],
  },
  {
    id: "learning",
    section: "ANALYTICS",
    href: "/admin/learning",
    label: "AI Continuous Learning",
    shortLabel: "AI Learning",
    description: "Review anonymized interview examples, build versioned datasets, and manage QLoRA model versions.",
    icon: "Bot",
    roles: ["ADMIN"],
  },
  {
    id: "audit-settings",
    section: "GOVERNANCE",
    href: "/admin/audit-settings",
    label: "Audit Logs & Settings",
    shortLabel: "Audit & Settings",
    description: "Immutable activity & security audit logs, system configuration, role permissions, and notification policies.",
    icon: "Settings",
    roles: ["ADMIN"],
  },
  {
    id: "security-events",
    section: "GOVERNANCE",
    href: "/admin/security-events",
    label: "AI Security Events",
    shortLabel: "Security Events",
    description: "Monitor prompt-injection defenses, blocked escalation attempts, and human-review security flags.",
    icon: "ShieldAlert",
    roles: ["ADMIN"],
  },
  {
    id: "profile",
    section: "GOVERNANCE",
    href: "/profile",
    label: "My Profile",
    shortLabel: "My Profile",
    description: "Manage your account details, profile picture, password, and security settings.",
    icon: "UserCircle",
    roles: ["ADMIN", "DEPT_OFFICER", "CATEGORY_OFFICER"],
  },
  {
    id: "sessions",
    section: "GOVERNANCE",
    href: "/admin/sessions",
    label: "Active Sessions",
    shortLabel: "Sessions",
    description: "Monitor active login sessions across devices and revoke unfamiliar access.",
    icon: "Monitor",
    roles: ["ADMIN", "DEPT_OFFICER", "CATEGORY_OFFICER"],
  },
];

export function getAdminNavForRole(role: UserRole): AdminNavItem[] {
  return ADMIN_NAV_ITEMS.filter((item) => item.roles.includes(role));
}

export function resolveActiveAdminNav(pathname: string): AdminNavItem {
  const clean = pathname.replace(/\/+$/, "") || "/admin";
  if (clean === "/admin" || clean === "/admin/overview") {
    return ADMIN_NAV_ITEMS[0];
  }
  if (clean === "/profile") {
    return ADMIN_NAV_ITEMS.find((item) => item.id === "profile") ?? ADMIN_NAV_ITEMS[0];
  }
  const match = ADMIN_NAV_ITEMS.find((item) => item.href !== "/admin" && clean.startsWith(item.href));
  return match ?? ADMIN_NAV_ITEMS[0];
}

export function canRoleAccessAdminNav(role: UserRole, navId: AdminNavId): boolean {
  const item = ADMIN_NAV_ITEMS.find((n) => n.id === navId);
  return item ? item.roles.includes(role) : false;
}
