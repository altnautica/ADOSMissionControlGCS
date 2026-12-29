"use client";

/**
 * @module logs/LogsPage
 * @description The flight so far as charts and a track, or what a DataFlash
 * log file holds.
 * @license GPL-3.0-only
 */

import { useRef, useState } from "react";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { ExternalLink, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { StatRow } from "@/components/ui/stat";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { EmptyNote } from "@/components/fc/workbench/full-page";
import { firmwareFamily, type FirmwareFamily } from "@/components/fc/workbench/vehicle-gate";
import { summarizeDataflashOffThread, type DataflashSummary } from "@/lib/dataflash/summary";
import { selectSelectedDrone, useDroneManager } from "@/stores/drone-manager";
import { FlightCharts } from "./FlightCharts";

const GpsTrackMap = dynamic(() => import("./GpsTrackMap").then((m) => m.GpsTrackMap), { ssr: false, loading: () => <Card state="loading" /> });

/** Web tools that read the log each firmware writes. */
const ARDUPILOT = [
  { name: "ArduPilot Log Plotter", url: "https://plot.ardupilot.org", help: "plotterHelp" },
  { name: "ArduPilot Log Reviewer", url: "https://review.ardupilot.org", help: "reviewerHelp" },
] as const;
const ANALYSERS = {
  ardupilot: ARDUPILOT,
  other: ARDUPILOT,
  px4: [{ name: "PX4 Flight Review", url: "https://logs.px4.io", help: "flightReviewHelp" }],
  betaflight: [{ name: "Betaflight Blackbox Explorer", url: "https://blackbox.betaflight.com", help: "blackboxExplorerHelp" }],
  inav: [{ name: "INAV Blackbox Explorer", url: "https://github.com/iNavFlight/blackbox-log-viewer", help: "blackboxExplorerHelp" }],
} as const satisfies Record<FirmwareFamily, readonly { name: string; url: string; help: string }[]>;

type LogFile = { name: string; summary: DataflashSummary } | { name: string; error: string } | { name: string; progress: number };

export function LogsPage() {
  const t = useTranslations("fcLive");
  const tNav = useTranslations("fcNav");
  const firmware = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo.firmwareType);
  const analysers = ANALYSERS[firmware ? firmwareFamily(firmware) : "other"];
  // Only ArduPilot writes the DataFlash logs this page reads.
  const readsFiles = analysers === ARDUPILOT;
  const [picked, setTab] = useState<"live" | "file">("live");
  const tab = readsFiles ? picked : "live";
  const [file, setFile] = useState<LogFile | null>(null);
  const picker = useRef<HTMLInputElement>(null);
  const reading = file !== null && "progress" in file;

  const read = async (log: File) => {
    const { name } = log;
    setTab("file");
    setFile({ name, progress: 0 });
    try {
      // Only the message counts are shown, so nothing is decoded or kept.
      const summary = await summarizeDataflashOffThread(await log.arrayBuffer(), (progress) => setFile({ name, progress }));
      setFile({ name, summary });
    } catch (err) {
      setFile({ name, error: err instanceof Error ? err.message : t("fileUnreadable") });
    }
  };
  const openFile = (
    <Button variant="secondary" size="sm" loading={reading} icon={<Upload size={14} aria-hidden />} onClick={() => picker.current?.click()}>{t("openLog")}</Button>
  );

  return (
    <FcPage
      readsOnly
      id="logs"
      title={tNav("logAnalysis")}
      help={t(readsFiles ? "logsHelp" : "flightChartsHelp")}
      actions={readsFiles &&
        <>
          <SegmentedControl ariaLabel={t("logSource")} value={tab} options={[{ value: "live", label: t("thisFlight") }, { value: "file", label: t("logFile") }]} onChange={setTab} />
          {openFile}
          <input
            ref={picker}
            type="file"
            accept=".bin,.BIN"
            aria-label={t("openLog")}
            className="hidden"
            onChange={(e) => {
              const log = e.target.files?.[0];
              // Cleared so the same file can be picked again.
              e.target.value = "";
              if (log) void read(log);
            }}
          />
        </>
      }
    >
      <div className="flex flex-1 flex-col gap-3">
        {tab === "live" ? (
          <div className="grid flex-1 auto-rows-[minmax(13rem,1fr)] gap-3 @min-[760px]:grid-cols-2 @min-[1300px]:grid-cols-3">
            <FlightCharts />
            <GpsTrackMap />
          </div>
        ) : file === null ? (
          <EmptyNote action={openFile}>{t("noFile")}</EmptyNote>
        ) : "progress" in file ? (
          <EmptyNote>{t("readingFile", { name: file.name, percent: Math.round(file.progress * 100) })}</EmptyNote>
        ) : "error" in file ? (
          <EmptyNote action={openFile}><span role="alert" className="text-status-error">{t("fileFailed", { name: file.name, reason: file.error })}</span></EmptyNote>
        ) : (
          <Card
            title={file.name}
            className="h-auto flex-1"
            trailing={<span className="text-xs text-text-tertiary">{t("fileTotals", { types: file.summary.counts.length, messages: file.summary.counts.reduce((sum, [, count]) => sum + count, 0) })}</span>}
          >
            <div className="grid grid-cols-[repeat(auto-fill,minmax(9rem,1fr))] gap-x-6">
              {file.summary.counts.map(([name, count]) => <StatRow key={name} label={name} value={count.toLocaleString("en-US")} />)}
            </div>
          </Card>
        )}
        <div className="grid gap-3 @min-[760px]:grid-cols-2">
          {analysers.map(({ name, url, help }) => (
            <a key={url} href={url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-lg border border-border-default bg-bg-secondary px-3 py-2 text-ui text-text-primary transition-colors duration-press hover:bg-bg-tertiary focus-ring">
              <span className="min-w-0 flex-1">
                {name}
                <span className="block truncate text-xs text-text-tertiary">{t(help)}</span>
              </span>
              <ExternalLink size={14} className="shrink-0 text-text-tertiary" aria-hidden />
            </a>
          ))}
        </div>
      </div>
    </FcPage>
  );
}
