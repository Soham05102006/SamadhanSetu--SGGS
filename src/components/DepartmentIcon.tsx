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

/** Computes a consistent operational status pill for directory cards and department detail headers. */
export function getDepartmentHealthStatus(highSlaRiskCount: number, hasSensitive: boolean) {
  if (highSlaRiskCount >= 5) {
    return {
      label: "Attention Needed",
      cls: "bg-amber-50 text-amber-900 border-amber-200",
    };
  }
  if (hasSensitive) {
    return {
      label: "Protected Human Review",
      cls: "bg-purple-50 text-purple-900 border-purple-200",
    };
  }
  return {
    label: "On Track",
    cls: "bg-emerald-50 text-emerald-900 border-emerald-200",
  };
}
