"use client";

/**
 * Fleet Coverage Modal — map with heatmap, polyline overlay, and polygon
 * geographic search.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import type { FlightRecord } from "@/lib/types";

const FleetCoverageMapInner = dynamic(() => import("./FleetCoverageMapInner"), {
  ssr: false,
  loading: () => <div className="h-full animate-pulse bg-bg-tertiary" />,
});

interface FleetCoverageModalProps {
  open: boolean;
  records: FlightRecord[];
  onClose: () => void;
  /** Receives the flights inside a drawn search area (empty when it is cleared). */
  onPolygonFilter: (matchingIds: Set<string>) => void;
}

export function FleetCoverageModal({
  open,
  records,
  onClose,
  onPolygonFilter,
}: FleetCoverageModalProps) {
  const t = useTranslations("history.fleetCoverageModal");
  const [matchCount, setMatchCount] = useState<number | null>(null);
  const located = useMemo(() => records.filter((r) => r.path && r.path.length >= 2), [records]);

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={t("fleetCoverage")}
      size="xl"
      noBodyPadding
      footer={
        <>
          <span role="status" className="mr-auto text-xs text-text-secondary">
            {[
              t("withPaths", { count: located.length, total: records.length }),
              matchCount !== null && t("matched", { count: matchCount }),
            ].filter(Boolean).join(" · ")}
          </span>
          <Button variant="secondary" onClick={onClose}>{t("close")}</Button>
        </>
      }
    >
      <FleetCoverageMapInner
        records={located}
        onPolygonFilter={(ids) => {
          setMatchCount(ids ? ids.size : null);
          onPolygonFilter(ids ?? new Set());
        }}
      />
    </Modal>
  );
}
