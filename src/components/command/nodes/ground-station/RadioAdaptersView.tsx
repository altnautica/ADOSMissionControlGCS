"use client";

/**
 * @module ground-station/RadioAdaptersView
 * @description Multi-adapter WFB view: a receive-diversity summary (receive
 * adapters, combined loss vs the best single adapter and the gain ratio) and
 * one card per adapter (interface, role, TX badge, antenna, driver, RSSI per
 * chain, packets, loss, FEC recoveries, verification). With a role writer the
 * card carries a role and a radio group selector; the radio services apply a new
 * choice when they next start, which the card says.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Antenna, Layers } from "lucide-react";
import {
  adapterLossPct,
  type DiversitySummary,
  type RadioAdapter,
  type RadioAdapterRole,
  type RadioGroupId,
} from "@/lib/api/ground-station-api";
import { RADIO_GROUPS } from "@/lib/api/ground-station/types/radio-adapters";
import type { RingBuffer } from "@/lib/ring-buffer";
import { useAdapterRssiHistoryStore } from "@/stores/ground-station/adapter-rssi-history-store";
import { Card } from "@/components/ui/card";
import { NO_VALUE, StatRow } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { reading } from "@/lib/reading";
import { RssiSparkline } from "./RssiSparkline";

const ROLES: RadioAdapterRole[] = ["rxtx", "rx", "tx", "mesh", "survey", "idle"];

/** Store `role` for `adapter`, and its radio group when one is given (null
 * pairs it automatically); rejects when the write fails. */
export type SetAdapterRole = (
  adapter: RadioAdapter,
  role: RadioAdapterRole,
  group?: RadioGroupId | null,
) => Promise<void>;

interface AdapterCardProps {
  adapter: RadioAdapter;
  rings: RingBuffer<number>[] | undefined;
  rev: number;
  onSetRole?: SetAdapterRole;
}

interface ChoiceSelectProps {
  label: string;
  /** What the node reports. */
  reported: string;
  options: readonly { value: string; label: string }[];
  failed: string;
  save: (value: string) => Promise<void>;
}

/** One stored setting of an adapter, applied when the radio next starts. */
function ChoiceSelect({ label, reported, options, failed, save }: ChoiceSelectProps) {
  const t = useTranslations("hardware.radio.adapters");
  const [write, setWrite] = useState<{
    value: string;
    /** What the node reported when this one was chosen. */
    from: string;
    status: "saving" | "saved" | "failed";
  } | null>(null);
  // Once the node reports another value, that report replaces the choice.
  const state = write?.from === reported ? write : null;
  const choose = (value: string) => {
    setWrite({ value, from: reported, status: "saving" });
    save(value).then(
      () => setWrite({ value, from: reported, status: "saved" }),
      () => setWrite({ value, from: reported, status: "failed" }),
    );
  };
  return (
    <div className="mb-2 flex flex-col gap-1">
      <label className="flex items-center justify-between gap-2 text-xs text-text-secondary">
        {label}
        <select
          className="h-7 rounded-md border border-border-default bg-bg-tertiary px-1.5 text-xs text-text-primary focus-ring"
          value={(state?.status === "failed" ? null : state?.value) ?? reported}
          disabled={state?.status === "saving"}
          onChange={(e) => choose(e.target.value)}
        >
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {state?.status === "saved" ? (
        <p className="text-xs text-status-warning">{t("roleRestart")}</p>
      ) : state?.status === "failed" ? (
        <p className="text-xs text-status-error">{failed}</p>
      ) : null}
    </div>
  );
}

function AdapterSettings({ adapter, onSetRole }: { adapter: RadioAdapter; onSetRole: SetAdapterRole }) {
  const t = useTranslations("hardware.radio.adapters");
  const { role } = adapter;
  return (
    <>
      <ChoiceSelect
        label={t("roleSelect")}
        reported={role ?? ""}
        options={[
          ...(role === null ? [{ value: "", label: t("role.unknown") }] : []),
          ...ROLES.map((r) => ({ value: r, label: t(`role.${r}`) })),
        ]}
        failed={t("roleFailed")}
        save={(value) => onSetRole(adapter, value as RadioAdapterRole)}
      />
      {/* A group is stored beside the role, so an unknown one cannot carry it. */}
      {role === "rxtx" || role === "rx" || role === "tx" ? (
        <ChoiceSelect
          label={t("groupSelect")}
          reported={adapter.group ?? ""}
          options={[
            { value: "", label: t("groupAuto") },
            ...RADIO_GROUPS.map((id) => ({ value: id, label: id })),
          ]}
          failed={t("groupFailed")}
          save={(value) => onSetRole(adapter, role, RADIO_GROUPS.find((id) => id === value) ?? null)}
        />
      ) : null}
    </>
  );
}

function AdapterCard({ adapter, rings, rev, onSetRole }: AdapterCardProps) {
  const t = useTranslations("hardware.radio.adapters");
  const loss = adapterLossPct(adapter);
  const canSetRole = onSetRole !== undefined && (adapter.usb_path !== null || adapter.mac !== null);
  return (
    <div className="rounded-md bg-bg-tertiary/50 px-2.5 py-2" aria-label={adapter.iface} role="group">
      <div className="mb-2 flex flex-wrap items-center gap-1.5">
        <span className="font-mono text-sm font-semibold text-text-primary">{adapter.iface}</span>
        <LinkChip>
          {adapter.role ? t(`role.${adapter.role}`) : t("role.unknown")}
        </LinkChip>
        {adapter.group ? <LinkChip>{t("groupBadge", { group: adapter.group })}</LinkChip> : null}
        {adapter.tx_active ? <LinkChip>{t("txBadge")}</LinkChip> : null}
        {adapter.verified === true ? (
          <LinkChip tone="success">{t("verified")}</LinkChip>
        ) : adapter.verified === false ? (
          <LinkChip tone="warning">{t("unverified")}</LinkChip>
        ) : null}
      </div>
      {canSetRole ? <AdapterSettings adapter={adapter} onSetRole={onSetRole} /> : null}
      <div>
        <StatRow label={t("antenna")} value={adapter.antenna ?? t("notReported")} />
        <StatRow label={t("driver")} value={adapter.driver ?? t("notReported")} />
        {adapter.rssi_dbm.length === 0 ? (
          <StatRow label={t("rssi")} value={null} />
        ) : (
          adapter.rssi_dbm.map((v, i) => {
            const chainLabel = t("rssiChain", { chain: String.fromCharCode(65 + i) });
            return (
              <StatRow
                key={i}
                label={chainLabel}
                value={
                  <span className="inline-flex items-baseline gap-2">
                    <RssiSparkline ring={rings?.[i]} rev={rev} label={t("rssiHistory", { iface: adapter.iface, chain: chainLabel })} />
                    {reading(v, "dBm") ?? NO_VALUE}
                  </span>
                }
              />
            );
          })
        )}
        <StatRow label={t("packets")} value={reading(adapter.packets)} />
        {adapter.fec_rec === null && loss !== null ? (
          // FEC is per stream when several adapters receive it, so the
          // per-adapter loss is the agent's estimate.
          <StatRow label={t("lost")} value={<span title={t("lostEstimate")}>≈ {reading(loss, "%", 2)}</span>} />
        ) : (
          <StatRow label={t("lost")} value={reading(loss, "%", 2)} />
        )}
        <StatRow
          label={t("fecRec")}
          value={reading(adapter.fec_rec)}
          help={adapter.fec_rec === null ? t("fecRecPerStream") : undefined}
        />
      </div>
    </div>
  );
}

interface RadioAdaptersViewProps {
  adapters: readonly RadioAdapter[];
  summary: DiversitySummary;
  /** Keys the RSSI history (the node the adapters belong to). */
  historyKey: string;
  /** Writes an adapter's role; without it the role is shown, not editable. */
  onSetRole?: SetAdapterRole;
}

export function RadioAdaptersView({ adapters, summary, historyKey, onSetRole }: RadioAdaptersViewProps) {
  const t = useTranslations("hardware.radio.adapters");
  const record = useAdapterRssiHistoryStore((s) => s.record);
  const history = useAdapterRssiHistoryStore((s) => s.byNode[historyKey]);
  const rev = useAdapterRssiHistoryStore((s) => s.rev);
  // Each new adapters reading appends one sample per chain to its ring.
  useEffect(() => {
    record(historyKey, adapters);
  }, [record, historyKey, adapters]);
  return (
    <div className="flex flex-col gap-3">
      {/* Diversity needs two receive adapters; a TX or mesh second card is not diversity. */}
      {summary.rxAdapters >= 2 ? (
        <Card className="@container" title={t("diversity.title")} icon={Layers}>
          <div className="grid gap-x-6 @min-[520px]:grid-cols-3">
            <StatRow label={t("diversity.rxAdapters")} value={summary.rxAdapters} />
            <StatRow label={t("diversity.combined")} value={reading(summary.combinedLossPct, "%", 2)} />
            <StatRow label={t("diversity.best")} value={reading(summary.bestSingleLossPct, "%", 2)} />
          </div>
          <p className="mt-2 text-xs text-text-secondary">
            {summary.gainRatio !== null
              ? t("diversity.gain", { ratio: summary.gainRatio.toFixed(1) })
              : t("diversity.gainNone")}
          </p>
        </Card>
      ) : null}
      <Card title={t("title")} icon={Antenna} help={t("description")}>
        <div className="grid gap-3 @min-[700px]:grid-cols-2 @min-[1100px]:grid-cols-3">
          {adapters.map((a) => (
            <AdapterCard key={a.iface} adapter={a} rings={history?.[a.iface]} rev={rev} onSetRole={onSetRole} />
          ))}
        </div>
      </Card>
    </div>
  );
}
