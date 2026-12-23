"use client";

/**
 * Bulk compliance export modal — pick jurisdiction + format and export
 * the current History selection as a single logbook (PDF/CSV/JSON).
 *
 * Triggered from {@link HistoryBulkActions}. Aggregates the validator across
 * all selected records so the operator sees how many are missing required
 * fields before exporting.
 *
 * @license GPL-3.0-only
 */

import { aircraftIdOf } from "@/lib/aircraft-id";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { useToast } from "@/components/ui/toast";
import { listJurisdictions, resolveJurisdiction, type JurisdictionCode } from "@/lib/compliance/jurisdictions";
import { exportFlights } from "@/lib/compliance/exporter";
import { downloadBlob } from "@/lib/download";
import { validateForJurisdiction } from "@/lib/compliance/validator";
import { formatErrorMessage } from "@/lib/utils";
import { useOperatorProfileStore } from "@/stores/operator-profile-store";
import { useAircraftRegistryStore } from "@/stores/aircraft-registry-store";
import type { FlightRecord } from "@/lib/types";

interface BulkExportModalProps {
  open: boolean;
  records: FlightRecord[];
  onClose: () => void;
}

type Format = "pdf" | "csv" | "json";

const FORMAT_OPTIONS: { value: Format; label: string }[] = [
  { value: "pdf", label: "PDF" },
  { value: "csv", label: "CSV" },
  { value: "json", label: "JSON" },
];

const JURISDICTION_OPTIONS = listJurisdictions().map((j) => ({ value: j.code, label: j.displayName }));

export function BulkExportModal({ open, records, onClose }: BulkExportModalProps) {
  const tq = useTranslations("history.bulkExportModal");
  const { toast } = useToast();
  const operator = useOperatorProfileStore((s) => s.profile);
  const aircraftIndex = useAircraftRegistryStore((s) => s.aircraft);

  const [jurisdiction, setJurisdiction] = useState<JurisdictionCode>(
    () => resolveJurisdiction(operator.defaultJurisdiction, "GENERIC"),
  );
  const [format, setFormat] = useState<Format>("pdf");
  const [busy, setBusy] = useState(false);

  // Aggregate validator across all selected records.
  const totals = useMemo(() => {
    const sum = { errors: 0, warnings: 0, recordsWithErrors: 0 };
    if (!open) return sum;
    for (const r of records) {
      const issues = validateForJurisdiction(r, operator, aircraftIndex[aircraftIdOf(r)], jurisdiction);
      const errors = issues.filter((i) => i.severity === "error").length;
      sum.errors += errors;
      sum.warnings += issues.filter((i) => i.severity === "warning").length;
      if (errors > 0) sum.recordsWithErrors += 1;
    }
    return sum;
  }, [open, records, operator, aircraftIndex, jurisdiction]);

  const handleExport = async () => {
    setBusy(true);
    try {
      const blob = await exportFlights({ records, jurisdiction, format, operator, aircraftIndex });
      const today = new Date().toISOString().slice(0, 10);
      downloadBlob(blob, `ados-${jurisdiction.toLowerCase()}-logbook-${today}.${format}`);
      onClose();
    } catch (err) {
      toast(tq("exportFailed", { error: formatErrorMessage(err) }), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={tq("bulkComplianceExport")}
      size="sm"
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>{tq("cancel")}</Button>
          <Button loading={busy} disabled={records.length === 0} onClick={() => void handleExport()}>
            {tq("exportFlights", { count: records.length })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-4">
        <Select
          label={tq("regulator")}
          value={jurisdiction}
          onChange={(v) => setJurisdiction(resolveJurisdiction(v, jurisdiction))}
          options={JURISDICTION_OPTIONS}
          searchable
        />
        <div className="flex flex-col gap-1">
          <span className="text-xs text-text-secondary">{tq("format")}</span>
          <SegmentedControl ariaLabel={tq("format")} options={FORMAT_OPTIONS} value={format} onChange={setFormat} stretch />
        </div>
        <div className="flex flex-col gap-1.5 text-xs text-text-secondary">
          <Badge
            variant={totals.errors > 0 ? "error" : totals.warnings > 0 ? "warning" : "success"}
            size="sm"
            className="self-start"
          >
            {totals.errors > 0
              ? tq("errorCount", { count: totals.errors })
              : totals.warnings > 0
                ? tq("warningCount", { count: totals.warnings })
                : tq("ready")}
          </Badge>
          {totals.errors > 0 && (
            <p>{tq("missingFields", { count: totals.recordsWithErrors, total: records.length })}</p>
          )}
        </div>
      </div>
    </Modal>
  );
}
