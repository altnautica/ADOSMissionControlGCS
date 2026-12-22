"use client";

/**
 * @module system/PeripheralsPanel
 * @description Every device the agent found on the board, filtered by category.
 * Scans once when the agent connects with nothing listed, and on request.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { HardDrive, ScanLine } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useAgentPeripheralsStore } from "@/stores/agent-peripherals-store";
import { CategoryFilter } from "../shared/CategoryFilter";
import { DeviceCard, useCategoryLabel } from "./shared";

export function PeripheralsPanel() {
  const t = useTranslations("command.hardwareStatusPanel");
  const categoryLabel = useCategoryLabel();
  const connected = useAgentConnectionStore((s) => s.connected);
  const peripherals = useAgentPeripheralsStore((s) => s.peripherals);
  const scanPeripherals = useAgentPeripheralsStore((s) => s.scanPeripherals);
  const [scanning, setScanning] = useState(false);
  const [scanFailed, setScanFailed] = useState(false);
  const [active, setActive] = useState("all");

  const runScan = useCallback(async () => {
    setScanning(true);
    setScanFailed(false);
    const outcome = await scanPeripherals();
    setScanning(false);
    setScanFailed(outcome === "failed");
  }, [scanPeripherals]);
  const empty = peripherals.length === 0;
  useEffect(() => {
    if (connected && empty) void runScan();
  }, [connected, empty, runScan]);

  const categories = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const p of peripherals) counts[p.category] = (counts[p.category] ?? 0) + 1;
    return Object.entries(counts);
  }, [peripherals]);
  const shown = active === "all" ? peripherals : peripherals.filter((p) => p.category === active);

  return (
    <Card
      className="@container"
      title={empty ? t("peripherals") : `${t("peripherals")} (${peripherals.length})`}
      icon={HardDrive}
      state={empty ? (scanning ? "loading" : "empty") : "ready"}
      emptyText={
        scanFailed ? t("theHardwareScanDidNot") : `${t("noPeripheralsDetected")}. ${t("clickScanNowToDiscover")}`
      }
      trailing={
        <Button
          size="sm"
          variant="secondary"
          icon={<ScanLine size={12} />}
          loading={scanning}
          onClick={() => void runScan()}
        >
          {scanning ? t("scanning") : t("scanNow")}
        </Button>
      }
      bodyClassName="gap-3"
    >
      {categories.length > 1 && (
        <CategoryFilter
          label={t("filterLabel")}
          categories={[
            { id: "all", label: t("allCategories"), count: peripherals.length },
            ...categories.map(([id, count]) => ({ id, label: categoryLabel(id), count })),
          ]}
          active={active}
          onChange={setActive}
        />
      )}
      <div className="grid gap-2 @min-[520px]:grid-cols-2 @min-[900px]:grid-cols-3 @min-[1400px]:grid-cols-4">
        {shown.map((device, i) => (
          <DeviceCard key={`${device.bus}-${device.address}-${i}`} device={device} />
        ))}
      </div>
    </Card>
  );
}
