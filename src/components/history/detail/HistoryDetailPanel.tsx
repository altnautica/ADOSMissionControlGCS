"use client";

/**
 * History detail panel — tabbed shell for the right rail.
 *
 * Hosts Overview, Map, Notes, Export, Charts, Events, and Analysis tabs.
 *
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { X, Play, Lock, Unlock, PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import type { FlightRecord, FlightEvent } from "@/lib/types";
import { listRecordings, type TelemetryRecording } from "@/lib/telemetry-recorder";
import { signRecord, verifyRecord } from "@/lib/compliance/sign";
import { useHistoryStore } from "@/stores/history-store";
import { useOperatorProfileStore } from "@/stores/operator-profile-store";
import { OverviewTab } from "./tabs/OverviewTab";
import { MapTab } from "./tabs/MapTab";
import { EventsTab } from "./tabs/EventsTab";
import { AnalysisTab } from "./tabs/AnalysisTab";
import { NotesTab } from "./tabs/NotesTab";
import { ExportTab } from "./tabs/ExportTab";
import { MediaTab } from "./tabs/MediaTab";
import { MANUAL_EVENT_TYPE } from "./tabs/use-reanalysis";
import { cn, formatErrorMessage } from "@/lib/utils";
import { FlightStatusBadge } from "../FlightStatus";

// The chart library loads with the first look at a flight's charts.
const ChartsTab = dynamic(() => import("./tabs/ChartsTab").then((m) => m.ChartsTab), {
  ssr: false,
  loading: () => <div className="h-56 animate-pulse rounded-lg bg-bg-tertiary" />,
});

type TabId = "overview" | "map" | "charts" | "events" | "analysis" | "notes" | "media" | "export";

const TABS: readonly TabId[] = ["overview", "map", "charts", "events", "analysis", "notes", "media", "export"];

interface HistoryDetailPanelProps {
  record: FlightRecord;
  onClose: () => void;
  onReplay?: (recording: TelemetryRecording) => void;
  listCollapsed?: boolean;
  onToggleListCollapsed?: () => void;
}

export function HistoryDetailPanel({ record, onClose, onReplay, listCollapsed, onToggleListCollapsed }: HistoryDetailPanelProps) {
  const tq = useTranslations("history.historyDetailPanel");
  const [active, setActive] = useState<TabId>("overview");
  const [recordings, setRecordings] = useState<TelemetryRecording[]>([]);
  const [signing, setSigning] = useState(false);
  const [confirmUnseal, setConfirmUnseal] = useState(false);
  const { toast } = useToast();
  const operatorProfile = useOperatorProfileStore((s) => s.profile);

  useEffect(() => {
    listRecordings().then(setRecordings);
  }, []);

  const sealed = !!record.pilotSignatureHash;

  const handleSign = async () => {
    setSigning(true);
    try {
      const patch = await signRecord(record, operatorProfile.signatureImageBase64);
      const store = useHistoryStore.getState();
      store.updateRecord(record.id, patch);
      void store.persistToIDB();
    } catch (err) {
      toast(tq("signFailed", { error: formatErrorMessage(err) }), "error");
    } finally {
      setSigning(false);
    }
  };

  const unseal = () => {
    setConfirmUnseal(false);
    const store = useHistoryStore.getState();
    const auditEvent: FlightEvent = {
      t: 0,
      type: MANUAL_EVENT_TYPE,
      severity: "warning",
      label: tq("unsealedEvent", { time: new Date().toLocaleString() }),
    };
    const newEvents = [...(record.events ?? []), auditEvent];
    store.updateRecord(record.id, {
      pilotSignatureHash: undefined,
      pilotSignedAt: undefined,
      events: newEvents,
    });
    void store.persistToIDB();
  };

  const handleVerify = async () => {
    const ok = await verifyRecord(record, operatorProfile.signatureImageBase64);
    toast(ok ? tq("verifyOk") : tq("verifyBad"), ok ? "success" : "error");
  };

  const matchedRecording = matchRecording(recordings, record);

  return (
    <div className="flex-1 min-w-0 border-l border-border-default bg-bg-secondary flex flex-col overflow-hidden">
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b border-border-default flex-shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          {onToggleListCollapsed && (
            <button
              onClick={onToggleListCollapsed}
              className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer p-1"
              aria-label={listCollapsed ? tq("showList") : tq("hideList")}
              title={listCollapsed ? tq("showList") : tq("hideList")}
            >
              {listCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
            </button>
          )}
          <h3 className="text-xs font-semibold text-text-primary truncate">
            {record.customName || tq("flightDetail")}
          </h3>
          <FlightStatusBadge status={record.status} size="sm" />
        </div>
        <div className="flex items-center gap-1">
          {sealed ? (
            <>
              <Badge variant="success" size="sm">
                <Lock size={10} className="inline mr-1" />
                {tq("sealed")}
              </Badge>
              <Button
                variant="ghost"
                size="sm"
                onClick={handleVerify}
                title={tq("verifySignatureHash")}
              >
                {tq("verify")}
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={<Unlock size={12} />}
                onClick={() => setConfirmUnseal(true)}
                title={tq("unsealToAllowEdits")}
              >
                {tq("unseal")}
              </Button>
            </>
          ) : (
            <Button
              variant="ghost"
              size="sm"
              icon={<Lock size={12} />}
              onClick={handleSign}
              disabled={signing}
              title={tq("signAndLockThisRecord")}
            >
              {signing ? tq("signing") : tq("signAndLock")}
            </Button>
          )}
          {matchedRecording && matchedRecording.channels.includes("position") && onReplay && (
            <Button
              variant="ghost"
              size="sm"
              icon={<Play size={12} />}
              onClick={() => onReplay(matchedRecording)}
              title={tq("replayFlight")}
            >
              {tq("replay")}
            </Button>
          )}
          <button
            onClick={onClose}
            className="text-text-tertiary hover:text-text-primary transition-colors cursor-pointer p-1"
            aria-label={tq("close")}
          >
            <X size={14} />
          </button>
        </div>
      </div>

      {record.truncatedAtMs !== undefined && (
        <div className="px-3 py-1.5 text-2xs text-status-warning border-b border-border-default shrink-0" role="note">
          {tq("recordingStopped", { time: formatMinutesSeconds(record.truncatedAtMs) })}
        </div>
      )}

      {/* Tab strip */}
      <div className="flex border-b border-border-default px-1 shrink-0 overflow-x-auto scrollbar-hide" role="tablist" aria-label={tq("flightDetailTabs")}>
        {TABS.map((id) => (
          <button
            key={id}
            role="tab"
            aria-selected={active === id}
            aria-controls={`tabpanel-${id}`}
            onClick={() => setActive(id)}
            className={cn(
              "h-8 cursor-pointer border-b-2 border-transparent px-3 text-xs font-medium transition-colors whitespace-nowrap focus-ring",
              active === id
                ? "border-accent-primary text-text-primary"
                : "text-text-secondary hover:text-text-primary",
            )}
          >
            {tq(`tabs.${id}`)}
          </button>
        ))}
      </div>

      {/* Tab body */}
      <div className="flex-1 overflow-y-auto bg-bg-primary p-3" role="tabpanel" id={`tabpanel-${active}`}>
        {active === "overview" && <OverviewTab record={record} />}
        {active === "map" && <MapTab record={record} />}
        {active === "charts" && <ChartsTab record={record} />}
        {active === "events" && <EventsTab record={record} />}
        {active === "analysis" && <AnalysisTab record={record} />}
        {active === "notes" && <NotesTab record={record} />}
        {active === "media" && <MediaTab record={record} />}
        {active === "export" && <ExportTab record={record} matchedRecording={matchedRecording} />}
      </div>
      <ConfirmDialog
        open={confirmUnseal}
        title={tq("unseal")}
        message={tq("unsealConfirm")}
        confirmLabel={tq("unseal")}
        onConfirm={unseal}
        onCancel={() => setConfirmUnseal(false)}
      />
    </div>
  );
}

/** `mm:ss` of an offset in ms, minutes unbounded. */
function formatMinutesSeconds(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(total / 60)).padStart(2, "0")}:${String(total % 60).padStart(2, "0")}`;
}

/** Window within which a recording's start is taken to be this flight's arm. */
const FUZZY_MATCH_MS = 60_000;

/**
 * The recording that belongs to `record`: the exact `recordingId` when the
 * record has one, otherwise the same drone's recording whose start is closest
 * to the flight start, within {@link FUZZY_MATCH_MS}.
 */
export function matchRecording(
  recordings: TelemetryRecording[],
  record: FlightRecord,
): TelemetryRecording | undefined {
  if (record.recordingId) return recordings.find((rec) => rec.id === record.recordingId);
  const start = record.startTime ?? record.date;
  let best: TelemetryRecording | undefined;
  let bestDiff = FUZZY_MATCH_MS;
  for (const rec of recordings) {
    if (!rec.droneId || rec.droneId !== record.droneId) continue;
    const diff = Math.abs(rec.startTime - start);
    if (diff < bestDiff) {
      best = rec;
      bestDiff = diff;
    }
  }
  return best;
}
