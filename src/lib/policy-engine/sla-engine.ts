export interface WorkingDaySlaConfig {
  slaDays: number;
  startDateIso: string;
  holidays?: string[];
  pausedDays?: number;
  officeStartHour?: number;
  officeEndHour?: number;
  escalationHours?: string;
}

export interface WorkingDaySlaSchedule {
  dueDateIso: string;
  warningDateIso: string;
  firstEscalationHours: number;
  secondEscalationHours: number;
  workingDaysCounted: number;
  pausedDaysApplied: number;
  officeHours: string;
}

const DEFAULT_PUBLIC_HOLIDAYS = new Set([
  "2026-01-26",
  "2026-05-01",
  "2026-08-15",
  "2026-10-02",
  "2026-12-25",
]);

function isWeekend(dt: Date): boolean {
  const day = dt.getUTCDay();
  return day === 0 || day === 6; // Sunday or Saturday
}

/**
 * Computes working-day SLA schedule with public holidays, department office hours,
 * pause allowance while waiting for citizen information, warning date, and L1/L2 escalation windows.
 */
export function computeWorkingDaySla(config: WorkingDaySlaConfig): WorkingDaySlaSchedule {
  const baseDateStr = /^\d{4}-\d{2}-\d{2}/.test(config.startDateIso)
    ? config.startDateIso.slice(0, 10)
    : new Date().toISOString().slice(0, 10);

  const holidaySet = new Set([...DEFAULT_PUBLIC_HOLIDAYS, ...(config.holidays ?? [])]);
  const totalWorkingDays = Math.max(1, config.slaDays) + Math.max(0, config.pausedDays ?? 0);
  const warningThreshold = Math.max(1, Math.floor(Math.max(1, config.slaDays) / 2));

  const cursor = new Date(`${baseDateStr}T00:00:00Z`);
  let counted = 0;
  let warningDateIso = baseDateStr;

  while (counted < totalWorkingDays) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const iso = cursor.toISOString().slice(0, 10);
    if (isWeekend(cursor) || holidaySet.has(iso)) {
      continue;
    }
    counted += 1;
    if (counted === warningThreshold) {
      warningDateIso = iso;
    }
  }

  const dueDateIso = cursor.toISOString().slice(0, 10);
  const escParts = (config.escalationHours || "24|12").split("|").map((n) => Number(n.trim()));
  const firstEscalationHours = Number.isInteger(escParts[0]) && escParts[0] > 0 ? escParts[0] : 24;
  const secondEscalationHours = Number.isInteger(escParts[1]) && escParts[1] > 0 ? escParts[1] : 12;
  const startHr = config.officeStartHour ?? 10;
  const endHr = config.officeEndHour ?? 18;

  return {
    dueDateIso,
    warningDateIso,
    firstEscalationHours,
    secondEscalationHours,
    workingDaysCounted: totalWorkingDays,
    pausedDaysApplied: Math.max(0, config.pausedDays ?? 0),
    officeHours: `${String(startHr).padStart(2, "0")}:00-${String(endHr).padStart(2, "0")}:00 IST`,
  };
}
