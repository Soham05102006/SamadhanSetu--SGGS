import React from "react";
import {
  Activity,
  Building2,
  Bus,
  CloudRain,
  Compass,
  Droplets,
  FileCheck,
  GraduationCap,
  HeartPulse,
  Scale,
  ShieldAlert,
  ShieldCheck,
  ShoppingBasket,
  Sprout,
  Trash2,
  Trees,
  Users,
  Wrench,
  Zap,
} from "lucide-react";

/** Renders a domain-specific icon for each of the 20 Nanded departments (D001-D020). */
export function DepartmentIcon({
  id,
  className = "w-5 h-5",
}: {
  id: string;
  className?: string;
}) {
  switch (id) {
    case "D001":
      return <Wrench className={className} />;
    case "D002":
      return <Droplets className={className} />;
    case "D003":
      return <Trash2 className={className} />;
    case "D004":
      return <HeartPulse className={className} />;
    case "D005":
      return <Zap className={className} />;
    case "D006":
      return <FileCheck className={className} />;
    case "D007":
      return <Trees className={className} />;
    case "D008":
      return <Building2 className={className} />;
    case "D009":
      return <Users className={className} />;
    case "D010":
      return <Scale className={className} />;
    case "D011":
      return <GraduationCap className={className} />;
    case "D012":
      return <Bus className={className} />;
    case "D013":
      return <Sprout className={className} />;
    case "D014":
      return <Activity className={className} />;
    case "D015":
      return <ShoppingBasket className={className} />;
    case "D016":
      return <ShieldAlert className={className} />;
    case "D017":
    case "D018":
      return <ShieldCheck className={className} />;
    case "D019":
      return <CloudRain className={className} />;
    case "D020":
      return <Compass className={className} />;
    default:
      return <Building2 className={className} />;
  }
}

/** Returns a clean light-mode domain color theme for a department card or hero header. */
export function getDepartmentTheme(id: string): {
  topBar: string;
  iconBox: string;
  sectorTag: string;
  sectorLabel: string;
} {
  switch (id) {
    case "D002":
    case "D019":
      return {
        topBar: "bg-sky-500",
        iconBox: "bg-sky-50 border-sky-200 text-sky-700",
        sectorTag: "bg-sky-50 text-sky-800 border-sky-200",
        sectorLabel: "Water & Relief",
      };
    case "D005":
    case "D012":
      return {
        topBar: "bg-amber-500",
        iconBox: "bg-amber-50 border-amber-200 text-amber-700",
        sectorTag: "bg-amber-50 text-amber-900 border-amber-200",
        sectorLabel: "Power & Mobility",
      };
    case "D004":
    case "D016":
    case "D017":
    case "D018":
      return {
        topBar: "bg-rose-500",
        iconBox: "bg-rose-50 border-rose-200 text-rose-700",
        sectorTag: "bg-rose-50 text-rose-800 border-rose-200",
        sectorLabel: "Health & Safety",
      };
    case "D006":
    case "D009":
    case "D010":
    case "D011":
    case "D014":
    case "D015":
    case "D020":
      return {
        topBar: "bg-indigo-500",
        iconBox: "bg-indigo-50 border-indigo-200 text-indigo-700",
        sectorTag: "bg-indigo-50 text-indigo-800 border-indigo-200",
        sectorLabel: "Citizen Services",
      };
    default:
      return {
        topBar: "bg-[#143d2b]",
        iconBox: "bg-[#e8f5ee] border-[#cde4d8] text-[#143d2b]",
        sectorTag: "bg-[#e8f5ee] text-[#143d2b] border-[#cde4d8]",
        sectorLabel: "Civic Infrastructure",
      };
  }
}

/** Computes a consistent operational status pill for directory cards and department detail headers. */
export function getDepartmentHealthStatus(
  highSlaRiskCount: number,
  hasSensitive: boolean,
  slaCompliancePct?: number
) {
  if (highSlaRiskCount >= 5 || (slaCompliancePct !== undefined && slaCompliancePct < 50)) {
    return {
      label: "Needs Attention",
      cls: "bg-amber-50 text-amber-800 border-amber-200",
    };
  }
  if (hasSensitive) {
    return {
      label: "Protected Review",
      cls: "bg-purple-50 text-purple-800 border-purple-200",
    };
  }
  return {
    label: "On Track",
    cls: "bg-emerald-50 text-emerald-800 border-emerald-200",
  };
}
