/**
 * Continuous compliance monitor — checks 8 categories of expiry and
 * threshold conditions from the operator profile, aircraft registry,
 * battery registry, and equipment registry.
 *
 * Pure function — reads store snapshots, returns alerts. No side effects.
 *
 * @module compliance/monitor
 * @license GPL-3.0-only
 */

import type { OperatorProfile, AircraftRecord, BatteryPack, EquipmentItem } from "../types/operator";
import { batteryHealthPercent } from "../battery-pack-health";
import { hoursSinceInspection, isInspectionDue } from "../equipment-inspection";

export type AlertSeverity = "info" | "warning" | "error";
export type AlertCategory =
  | "pilot_license"
  | "operator_cert"
  | "insurance"
  | "airworthiness"
  | "battery_cycles"
  | "equipment_hours"
  | "battery_health"
  | "maintenance_due";

/** A text as its `history.complianceAlert` key and the values it names. */
export interface AlertText {
  key: string;
  values?: Record<string, string | number>;
}

export interface ComplianceAlert {
  id: string;
  category: AlertCategory;
  severity: AlertSeverity;
  title: AlertText;
  message: AlertText;
  /** Which settings section can fix this. */
  fixAction?: { section: "operator" | "aircraft" | "battery" | "equipment"; id?: string };
}

const DAYS_MS = 86_400_000;
const WARNING_DAYS = 30;
const ERROR_DAYS = 7;

/** Local midnight at the start of the calendar day holding `ms`. */
function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Whole calendar days from today until an expiry date, in local time. A
 * document is valid through its whole expiry day, so that day is 0 and the
 * day after is -1. A date-only string (`2026-09-23`) names a local calendar
 * day; `new Date()` would read it as UTC midnight and shift it a day early
 * west of UTC.
 */
function daysUntilExpiry(expiry: string, now: number): number {
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiry);
  const expiryDay = dateOnly
    ? new Date(Number(dateOnly[1]), Number(dateOnly[2]) - 1, Number(dateOnly[3])).getTime()
    : startOfLocalDay(new Date(expiry).getTime());
  // Round, not floor: a DST change makes one calendar day 23 or 25 hours.
  return Math.round((expiryDay - startOfLocalDay(now)) / DAYS_MS);
}

/**
 * Run all compliance checks. Returns an array of alerts sorted by severity
 * (errors first, then warnings, then info).
 */
export function runComplianceChecks(
  operator: OperatorProfile,
  aircraft: Record<string, AircraftRecord>,
  batteries: Record<string, BatteryPack>,
  equipment: Record<string, EquipmentItem>,
): ComplianceAlert[] {
  const alerts: ComplianceAlert[] = [];
  const now = Date.now();

  // 1. Pilot license expiry
  if (operator.pilotLicenseExpiry) {
    const daysLeft = daysUntilExpiry(operator.pilotLicenseExpiry, now);
    if (daysLeft < 0) {
      alerts.push({
        id: "pilot-license-expired",
        category: "pilot_license",
        severity: "error",
        title: { key: "pilotLicenseExpired" },
        message: { key: "licenseExpiredAgo", values: { days: -daysLeft, date: operator.pilotLicenseExpiry } },
        fixAction: { section: "operator" },
      });
    } else if (daysLeft <= WARNING_DAYS) {
      alerts.push({
        id: "pilot-license-expiring",
        category: "pilot_license",
        severity: daysLeft <= ERROR_DAYS ? "error" : "warning",
        title: { key: "pilotLicenseExpiring" },
        message: { key: "licenseExpiresIn", values: { days: daysLeft, date: operator.pilotLicenseExpiry } },
        fixAction: { section: "operator" },
      });
    }
  }

  // 2. Operator cert expiry
  if (operator.operatorCertExpiry) {
    const daysLeft = daysUntilExpiry(operator.operatorCertExpiry, now);
    if (daysLeft < 0) {
      alerts.push({
        id: "operator-cert-expired",
        category: "operator_cert",
        severity: "error",
        title: { key: "operatorCertExpired" },
        message: { key: "certificateExpiredAgo", values: { days: -daysLeft } },
        fixAction: { section: "operator" },
      });
    } else if (daysLeft <= WARNING_DAYS) {
      alerts.push({
        id: "operator-cert-expiring",
        category: "operator_cert",
        severity: daysLeft <= ERROR_DAYS ? "error" : "warning",
        title: { key: "operatorCertExpiring" },
        message: { key: "expiresIn", values: { days: daysLeft } },
        fixAction: { section: "operator" },
      });
    }
  }

  // 3. Insurance expiry
  if (operator.insuranceExpiry) {
    const daysLeft = daysUntilExpiry(operator.insuranceExpiry, now);
    if (daysLeft < 0) {
      alerts.push({
        id: "insurance-expired",
        category: "insurance",
        severity: "error",
        title: { key: "insuranceExpired" },
        message: { key: "insuranceExpiredAgo", values: { days: -daysLeft } },
        fixAction: { section: "operator" },
      });
    } else if (daysLeft <= WARNING_DAYS) {
      alerts.push({
        id: "insurance-expiring",
        category: "insurance",
        severity: daysLeft <= ERROR_DAYS ? "error" : "warning",
        title: { key: "insuranceExpiring" },
        message: { key: "expiresIn", values: { days: daysLeft } },
        fixAction: { section: "operator" },
      });
    }
  }

  // 4. Aircraft airworthiness expiry
  for (const ac of Object.values(aircraft)) {
    if (!ac.airworthinessExpiry) continue;
    const daysLeft = daysUntilExpiry(ac.airworthinessExpiry, now);
    if (daysLeft < 0) {
      alerts.push({
        id: `airworthiness-expired-${ac.id}`,
        category: "airworthiness",
        severity: "error",
        title: { key: "airworthinessExpired", values: { name: ac.name } },
        message: { key: "certificateExpiredAgo", values: { days: -daysLeft } },
        fixAction: { section: "aircraft", id: ac.id },
      });
    } else if (daysLeft <= WARNING_DAYS) {
      alerts.push({
        id: `airworthiness-expiring-${ac.id}`,
        category: "airworthiness",
        severity: daysLeft <= ERROR_DAYS ? "error" : "warning",
        title: { key: "airworthinessExpiring", values: { name: ac.name } },
        message: { key: "expiresIn", values: { days: daysLeft } },
        fixAction: { section: "aircraft", id: ac.id },
      });
    }
  }

  // 5. Battery cycle count (warn at 150, error at 200)
  for (const bat of Object.values(batteries)) {
    if (bat.retiredAt) continue;
    const cycles = bat.cycleCount ?? 0;
    if (cycles >= 200) {
      alerts.push({
        id: `battery-cycles-${bat.id}`,
        category: "battery_cycles",
        severity: "error",
        title: { key: "batteryCycles", values: { name: bat.label, count: cycles } },
        message: { key: "cyclesOver" },
        fixAction: { section: "battery", id: bat.id },
      });
    } else if (cycles >= 150) {
      alerts.push({
        id: `battery-cycles-${bat.id}`,
        category: "battery_cycles",
        severity: "warning",
        title: { key: "batteryCycles", values: { name: bat.label, count: cycles } },
        message: { key: "cyclesNear" },
        fixAction: { section: "battery", id: bat.id },
      });
    }
  }

  // 6. Battery health (warn <80%, error <60%)
  for (const bat of Object.values(batteries)) {
    if (bat.retiredAt) continue;
    const health = Math.round(batteryHealthPercent(bat) * 10) / 10;
    if (health < 60) {
      alerts.push({
        id: `battery-health-${bat.id}`,
        category: "battery_health",
        severity: "error",
        title: { key: "batteryHealth", values: { name: bat.label, health } },
        message: { key: "healthCritical" },
        fixAction: { section: "battery", id: bat.id },
      });
    } else if (health < 80) {
      alerts.push({
        id: `battery-health-${bat.id}`,
        category: "battery_health",
        severity: "warning",
        title: { key: "batteryHealth", values: { name: bat.label, health } },
        message: { key: "healthLow" },
        fixAction: { section: "battery", id: bat.id },
      });
    }
  }

  // 7. Equipment hours past inspection threshold
  for (const eq of Object.values(equipment)) {
    if (eq.retiredAt || !eq.inspectionIntervalHours) continue;
    const hours = hoursSinceInspection(eq);
    if (isInspectionDue(eq)) {
      alerts.push({
        id: `equipment-inspection-${eq.id}`,
        category: "equipment_hours",
        severity: "error",
        title: { key: "inspectionOverdue", values: { name: eq.label } },
        message: { key: "inspectionHours", values: { hours: hours.toFixed(1), interval: eq.inspectionIntervalHours } },
        fixAction: { section: "equipment", id: eq.id },
      });
    } else if (hours >= eq.inspectionIntervalHours * 0.9) {
      alerts.push({
        id: `equipment-inspection-${eq.id}`,
        category: "equipment_hours",
        severity: "warning",
        title: { key: "inspectionSoon", values: { name: eq.label } },
        message: { key: "inspectionHours", values: { hours: hours.toFixed(1), interval: eq.inspectionIntervalHours } },
        fixAction: { section: "equipment", id: eq.id },
      });
    }
  }

  // 8. Aircraft maintenance due
  for (const ac of Object.values(aircraft)) {
    if (!ac.nextMaintenanceDueHours) continue;
    const hours = ac.totalFlightHours ?? 0;
    if (hours >= ac.nextMaintenanceDueHours) {
      alerts.push({
        id: `maintenance-due-${ac.id}`,
        category: "maintenance_due",
        severity: "error",
        title: { key: "maintenanceOverdue", values: { name: ac.name } },
        message: { key: "maintenanceHours", values: { hours: hours.toFixed(1), due: ac.nextMaintenanceDueHours } },
        fixAction: { section: "aircraft", id: ac.id },
      });
    } else if (hours >= ac.nextMaintenanceDueHours * 0.9) {
      alerts.push({
        id: `maintenance-due-${ac.id}`,
        category: "maintenance_due",
        severity: "warning",
        title: { key: "maintenanceSoon", values: { name: ac.name } },
        message: { key: "maintenanceHours", values: { hours: hours.toFixed(1), due: ac.nextMaintenanceDueHours } },
        fixAction: { section: "aircraft", id: ac.id },
      });
    }
  }

  // Sort: errors first, then warnings, then info
  const severityOrder: Record<AlertSeverity, number> = { error: 0, warning: 1, info: 2 };
  alerts.sort((a, b) => severityOrder[a.severity] - severityOrder[b.severity]);

  return alerts;
}
