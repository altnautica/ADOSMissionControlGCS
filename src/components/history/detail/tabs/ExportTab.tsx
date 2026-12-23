"use client";

/**
 * Export tab — download the flight's data in one of its formats, or a
 * compliance logbook page for a regulator.
 *
 * CSV / KML / KMZ need the matched telemetry recording, GPX the flight's
 * path; a format whose data is missing is shown disabled with the reason.
 *
 * @license GPL-3.0-only
 */

import { aircraftIdOf } from "@/lib/aircraft-id";
import { useTranslations } from "next-intl";
import { useUnitFormat } from "@/hooks/use-unit-format";
import { useState } from "react";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import {
  downloadTelemetryCSV,
  downloadTelemetryKML,
  downloadTelemetryKMZ,
} from "@/lib/telemetry-export";
import { downloadGpx } from "@/lib/formats/gpx-exporter";
import { exportFlightsAsIcs } from "@/lib/export/ics";
import { exportFlights } from "@/lib/compliance/exporter";
import { downloadBlob } from "@/lib/download";
import { formatErrorMessage } from "@/lib/utils";
import { validateForJurisdiction } from "@/lib/compliance/validator";
import { listJurisdictions, JURISDICTIONS, resolveJurisdiction, type JurisdictionCode } from "@/lib/compliance/jurisdictions";
import { useOperatorProfileStore } from "@/stores/operator-profile-store";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import type { FlightRecord } from "@/lib/types";
import type { TelemetryRecording } from "@/lib/telemetry-recorder";

interface ExportTabProps {
  record: FlightRecord;
  matchedRecording: TelemetryRecording | undefined;
}

const TELEMETRY_FORMATS = {
  CSV: downloadTelemetryCSV,
  KML: downloadTelemetryKML,
  KMZ: downloadTelemetryKMZ,
} as const;

const JURISDICTION_OPTIONS = listJurisdictions().map((j) => ({ value: j.code, label: j.displayName }));

function fileBaseFor(record: FlightRecord): string {
  return (record.customName || `${record.droneName}-${new Date(record.startTime ?? record.date).toISOString().slice(0, 10)}`)
    .replace(/[^a-z0-9-_]+/gi, "-")
    .toLowerCase();
}

/** One export running at a time; a failure is reported, not lost. */
function useExportRunner() {
  const t = useTranslations("history.exportTab");
  const { toast } = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const run = async (id: string, action: () => unknown) => {
    setBusy(id);
    try {
      await action();
    } catch (err) {
      toast(t("exportFailed", { error: formatErrorMessage(err) }), "error");
    } finally {
      setBusy(null);
    }
  };
  return { busy, run };
}

export function ExportTab(props: ExportTabProps) {
  return (
    <div className="@container">
      <div className="grid grid-cols-1 gap-3 @min-[760px]:grid-cols-2">
        <DataExports {...props} />
        <ComplianceExport record={props.record} />
      </div>
    </div>
  );
}

function DataExports({ record, matchedRecording }: ExportTabProps) {
  const t = useTranslations("history.exportTab");
  const fmt = useUnitFormat();
  const { busy, run } = useExportRunner();
  const fileBase = fileBaseFor(record);
  const path = record.path ?? [];

  const exportGpx = () =>
    downloadGpx(`${fileBase}.gpx`, {
      name: record.customName || `${record.droneName} flight`,
      description: [
        `Duration ${record.duration}s`,
        record.distance !== undefined ? fmt.distance(record.distance) : undefined,
        record.maxAlt !== undefined ? `max alt ${fmt.altitude(record.maxAlt)}` : undefined,
      ]
        .filter(Boolean)
        .join(" · "),
      points: path.map(([lat, lon]) => ({ lat, lon })),
    });

  const rows = [
    {
      title: t("telemetry"),
      detail: matchedRecording
        ? t("recordingSize", { frames: matchedRecording.frameCount, channels: matchedRecording.channels.length })
        : t("noTelemetryRecordingAttachedConnect"),
      formats: Object.entries(TELEMETRY_FORMATS).map(([format, download]) => ({
        format,
        action: matchedRecording && (() => download(matchedRecording)),
      })),
    },
    {
      title: t("track"),
      detail: path.length > 0 ? t("trackPoints", { count: path.length }) : t("noPathDataOnThis"),
      formats: [{ format: "GPX", action: path.length > 0 ? exportGpx : undefined }],
    },
    {
      title: t("record"),
      detail: t("recordContents"),
      formats: [
        {
          format: "JSON",
          action: () =>
            downloadBlob(new Blob([JSON.stringify(record, null, 2)], { type: "application/json" }), `${fileBase}.json`),
        },
        { format: "ICS", action: () => exportFlightsAsIcs([record], `${fileBase}.ics`) },
      ],
    },
  ];

  return (
    <Card title={t("flightData")}>
      <ul className="flex flex-col divide-y divide-border-default">
        {rows.map((row) => (
          <li key={row.title} className="flex items-center gap-3 py-2">
            <div className="min-w-0 flex-1 text-xs">
              <p className="text-text-primary">{row.title}</p>
              <p className="text-text-tertiary">{row.detail}</p>
            </div>
            <div className="flex shrink-0 gap-1.5">
              {row.formats.map(({ format, action }) => (
                <Button
                  key={format}
                  variant="secondary"
                  size="sm"
                  loading={busy === format}
                  disabled={busy !== null || !action}
                  onClick={() => action && void run(format, action)}
                >
                  {format}
                </Button>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function ComplianceExport({ record }: { record: FlightRecord }) {
  const t = useTranslations("history.exportTab");
  const { busy, run } = useExportRunner();
  const operator = useOperatorProfileStore((s) => s.profile);
  const aircraftIndex = useAircraftRegistryStore((s) => s.aircraft);
  // Defaults to the operator's saved regulator when it names a known one.
  const [jurisdiction, setJurisdiction] = useState<JurisdictionCode>(
    () => resolveJurisdiction(operator.defaultJurisdiction, "GENERIC"),
  );

  const issues = validateForJurisdiction(record, operator, aircraftIndex[aircraftIdOf(record)], jurisdiction);
  const errors = issues.filter((i) => i.severity === "error").length;
  const warnings = issues.filter((i) => i.severity === "warning").length;
  const formats: ("pdf" | "csv" | "json" | "xml")[] = ["pdf", "csv", "json"];
  if (JURISDICTIONS[jurisdiction].outputFormats.includes("xml")) formats.push("xml");

  const exportAs = (format: (typeof formats)[number]) =>
    run(format, async () => {
      const blob = await exportFlights({ records: [record], jurisdiction, format, operator, aircraftIndex });
      downloadBlob(blob, `${fileBaseFor(record)}-${jurisdiction.toLowerCase()}.${format}`);
    });

  return (
    <Card
      title={t("compliance")}
      help={t("complianceHelp")}
      trailing={
        <Badge variant={errors > 0 ? "error" : warnings > 0 ? "warning" : "success"} size="sm">
          {errors > 0
            ? t("errorCount", { count: errors })
            : warnings > 0
              ? t("warningCount", { count: warnings })
              : t("ready")}
        </Badge>
      }
    >
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-48 flex-1">
            <Select
              label={t("jurisdiction")}
              value={jurisdiction}
              onChange={(v) => setJurisdiction(resolveJurisdiction(v, jurisdiction))}
              options={JURISDICTION_OPTIONS}
              searchable
            />
          </div>
          {formats.map((format) => (
            <Button
              key={format}
              variant={format === "pdf" ? "primary" : "secondary"}
              loading={busy === format}
              disabled={busy !== null}
              onClick={() => void exportAs(format)}
            >
              {format.toUpperCase()}
            </Button>
          ))}
        </div>
        {issues.length > 0 && (
          <ul className="flex flex-col gap-1 text-xs text-text-secondary">
            {issues.map((issue) => (
              <li key={issue.field} className="flex items-start gap-1.5">
                <AlertTriangle
                  size={12}
                  aria-hidden
                  className={issue.severity === "error" ? "mt-0.5 shrink-0 text-status-error" : "mt-0.5 shrink-0 text-status-warning"}
                />
                {issue.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
