"use client";

/**
 * @module VehicleProfileCards
 * @description The operator's record of an aircraft: the vehicle, its identity
 * and its totals. Each card reads as rows and turns into fields when edited.
 * Totals come from this browser's flight history until the operator enters a
 * logbook figure; with neither, they are a dash, never a zero.
 * @license GPL-3.0-only
 */

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { useShallow } from "zustand/react/shallow";
import { Pencil, Check, X, type LucideIcon } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatRow } from "@/components/ui/stat";
import { formatDate } from "@/lib/utils";
import { getJurisdictionConfig } from "@/lib/jurisdiction";
import type { NodeRow } from "@/stores/node-registry/use-fleet-drones";
import { useSettingsStore } from "@/stores/settings-store";
import { useHistoryStore } from "@/stores/history-store";
import { useDroneMetadataStore } from "@/stores/drone-metadata-store";

const WEIGHT_KEYS: Record<string, string> = {
  Micro: "micro",
  Small: "small",
  Medium: "medium",
  Large: "large",
};

function IconButton({ icon: Icon, label, onClick }: { icon: LucideIcon; label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={label}
      title={label}
      className="rounded-md p-1 text-text-tertiary transition-colors duration-press hover:bg-bg-tertiary hover:text-text-primary focus-ring"
    >
      <Icon size={13} aria-hidden />
    </button>
  );
}

/**
 * A card with a read face and an edit face. The draft starts from `initial` on
 * every edit, so a cancelled one leaves nothing behind.
 */
function EditableCard<Draft>({
  title,
  initial,
  onSave,
  view,
  edit,
}: {
  title: string;
  initial: () => Draft;
  onSave: (draft: Draft) => void;
  view: ReactNode;
  edit: (draft: Draft, set: (patch: Partial<Draft>) => void) => ReactNode;
}) {
  const t = useTranslations("flightInfo");
  const [draft, setDraft] = useState<Draft | null>(null);
  return (
    <Card
      title={title}
      trailing={
        draft === null ? (
          <IconButton icon={Pencil} label={t("editSection", { section: title })} onClick={() => setDraft(initial())} />
        ) : (
          <>
            <IconButton
              icon={Check}
              label={t("save")}
              onClick={() => {
                onSave(draft);
                setDraft(null);
              }}
            />
            <IconButton icon={X} label={t("cancelEdit")} onClick={() => setDraft(null)} />
          </>
        )
      }
      bodyClassName={draft === null ? undefined : "gap-2"}
    >
      {draft === null ? view : edit(draft, (patch) => setDraft({ ...draft, ...patch }))}
    </Card>
  );
}

export function VehicleCard({ drone }: { drone: NodeRow }) {
  const t = useTranslations("flightInfo");
  const metadata = useDroneMetadataStore((s) => s.profiles[drone.id]);
  const upsertProfile = useDroneMetadataStore((s) => s.upsertProfile);
  const weightKey = metadata ? WEIGHT_KEYS[metadata.weightClass] : undefined;
  const reported = (
    <>
      <StatRow text label={t("frame")} value={drone.frameType} />
      <StatRow label={t("firmware")} value={drone.firmwareVersion} />
    </>
  );
  return (
    <EditableCard
      title={t("vehicleInfo")}
      initial={() => ({
        computeModule: metadata?.computeModule ?? "",
        weightClass: metadata?.weightClass ?? "",
      })}
      onSave={(draft) => upsertProfile(drone.id, draft)}
      view={
        <>
          {reported}
          <StatRow text label={t("compute")} value={metadata?.computeModule} />
          <StatRow text label={t("weight")} value={weightKey ? t(weightKey) : metadata?.weightClass} />
        </>
      }
      edit={(draft, set) => (
        <>
          {reported}
          <Input
            label={t("compute")}
            value={draft.computeModule}
            onChange={(e) => set({ computeModule: e.target.value })}
          />
          <Select
            label={t("weight")}
            value={draft.weightClass}
            onChange={(weightClass) => set({ weightClass })}
            options={Object.entries(WEIGHT_KEYS).map(([value, key]) => ({ value, label: t(key) }))}
          />
        </>
      )}
    />
  );
}

export function IdentityCard({ drone }: { drone: NodeRow }) {
  const t = useTranslations("flightInfo");
  const jurisdiction = useSettingsStore((s) => s.jurisdiction);
  const metadata = useDroneMetadataStore((s) => s.profiles[drone.id]);
  const upsertProfile = useDroneMetadataStore((s) => s.upsertProfile);
  const registrationLabel = getJurisdictionConfig(jurisdiction).registrationLabel;
  return (
    <EditableCard
      title={t("identity")}
      initial={() => ({
        displayName: metadata?.displayName ?? drone.name,
        serial: metadata?.serial ?? "",
        registration: metadata?.registration ?? "",
      })}
      onSave={(draft) => upsertProfile(drone.id, draft)}
      view={
        <>
          <StatRow text label={t("name")} value={metadata?.displayName ?? drone.name} />
          <StatRow label={t("id")} value={drone.id} />
          <StatRow label={t("serial")} value={metadata?.serial} />
          <StatRow label={registrationLabel} value={metadata?.registration} />
        </>
      }
      edit={(draft, set) => (
        <>
          <Input label={t("name")} value={draft.displayName} onChange={(e) => set({ displayName: e.target.value })} />
          <Input label={t("serial")} value={draft.serial} onChange={(e) => set({ serial: e.target.value })} />
          <Input
            label={registrationLabel}
            value={draft.registration}
            onChange={(e) => set({ registration: e.target.value })}
          />
        </>
      )}
    />
  );
}

export function StatisticsCard({ drone }: { drone: NodeRow }) {
  const t = useTranslations("flightInfo");
  const metadata = useDroneMetadataStore((s) => s.profiles[drone.id]);
  const upsertProfile = useDroneMetadataStore((s) => s.upsertProfile);
  // Records are newest first. A heartbeat is not a flight.
  const recorded = useHistoryStore(
    useShallow((s) => {
      let flights = 0;
      let seconds = 0;
      let lastAt: number | null = null;
      for (const r of s.records) {
        if (r.droneId !== drone.id) continue;
        lastAt ??= r.startTime;
        flights++;
        seconds += r.duration;
      }
      return { flights, seconds, lastAt };
    }),
  );
  // A profile starts its totals at zero; only an entered figure overrides the
  // recorded one.
  const flights = metadata?.totalFlights || recorded.flights || null;
  const hours = metadata?.totalHours || recorded.seconds / 3600 || null;
  const lastFlight = (
    <StatRow label={t("lastFlight")} value={recorded.lastAt === null ? null : formatDate(recorded.lastAt)} />
  );
  return (
    <EditableCard
      title={t("statistics")}
      initial={() => ({
        flights: flights === null ? "" : String(flights),
        hours: hours === null ? "" : hours.toFixed(1),
        // An unset date stays unset: pre-filling one would save a guess.
        enrolled: metadata ? new Date(metadata.enrolledAt).toISOString().slice(0, 10) : "",
      })}
      onSave={(draft) => {
        const enrolledAt = new Date(draft.enrolled).getTime();
        upsertProfile(drone.id, {
          totalFlights: parseInt(draft.flights) || 0,
          totalHours: parseFloat(draft.hours) || 0,
          // An empty or unparseable date leaves the stored value alone.
          ...(Number.isFinite(enrolledAt) ? { enrolledAt } : {}),
        });
      }}
      view={
        <>
          <StatRow label={t("totalFlights")} value={flights} />
          <StatRow label={t("hours")} value={hours?.toFixed(1)} unit="h" />
          <StatRow label={t("enrolled")} value={metadata && formatDate(metadata.enrolledAt)} />
          {lastFlight}
        </>
      }
      edit={(draft, set) => (
        <>
          <Input
            type="number"
            min={0}
            label={t("totalFlights")}
            value={draft.flights}
            onChange={(e) => set({ flights: e.target.value })}
          />
          <Input
            type="number"
            min={0}
            step={0.1}
            unit="h"
            label={t("hours")}
            value={draft.hours}
            onChange={(e) => set({ hours: e.target.value })}
          />
          <Input
            type="date"
            label={t("enrolled")}
            value={draft.enrolled}
            onChange={(e) => set({ enrolled: e.target.value })}
          />
          {lastFlight}
        </>
      )}
    />
  );
}
