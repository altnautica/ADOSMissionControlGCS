"use client";

/**
 * @module ground-station/lora/LoraRegionCard
 * @description The active region (code, name, plan, band, where it came
 * from and the rule's legal source), the fitted module and channel, the
 * transmit verdict with the next-TX countdown, and the amber mismatch chips.
 * Hosts the channel and power settings form.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Globe } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { LoraStatus, LoraUpdate } from "@/lib/api/ground-station-api";
import { Card } from "@/components/ui/card";
import { NO_VALUE } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { reading } from "@/lib/reading";
import {
  AIRBORNE_RESTRICTED,
  loraTxState,
  formatCountdown,
  parseBand,
  type LoraMismatch,
} from "./lora-format";
import { LoraChannelForm, useLoraChannelDraft } from "./LoraChannelForm";

const SOURCE_KEY: Record<string, string> = {
  "lora.region": "loraRegion",
  "network.regulatory.region": "countrySetting",
};

interface LoraRegionCardProps {
  status: LoraStatus;
  remainingMs: number;
  settingsOpen: boolean;
  onToggleSettings: () => void;
  onOpenRegionPicker: () => void;
  writeLock: string | null;
  onSaveChannel: (body: LoraUpdate) => Promise<void>;
  /** Advisory mismatches (Meshtastic preset, country setting, ELRS domain). */
  mismatches: readonly LoraMismatch[];
}

export function LoraRegionCard({
  status,
  remainingMs,
  settingsOpen,
  onToggleSettings,
  onOpenRegionPicker,
  writeLock,
  onSaveChannel,
  mismatches,
}: LoraRegionCardProps) {
  const t = useTranslations("groundStationLanes.lora");
  const region = status.region;
  const channel = status.channel;
  useLoraChannelDraft(channel, onSaveChannel);
  const txState = loraTxState(status);
  const band = region?.band_mhz ?? null;
  const bandText = band ? t("region.band", { lo: band[0].toFixed(1), hi: band[1].toFixed(1) }) : null;
  const moduleBand = parseBand(status.module_band);
  const moduleCovers = !band || !moduleBand || (moduleBand[0] <= band[0] && moduleBand[1] >= band[1]);
  const moduleMismatch = status.blocked_reason === "module_band_mismatch" || !moduleCovers;
  const rulesEmpty = (status.governor?.rules.length ?? 0) === 0;
  const sourceKey = region ? SOURCE_KEY[region.source] : undefined;
  const tooltip = region ? [region.citation, bandText].filter(Boolean).join(" · ") : undefined;
  const advisories: string[] = [];
  if (!moduleCovers && band && moduleBand) {
    advisories.push(
      t("region.moduleBandChip", { module: status.module_band ?? "", lo: band[0].toFixed(1), hi: band[1].toFixed(1) }),
    );
  }
  if (region && Object.hasOwn(AIRBORNE_RESTRICTED, region.code)) {
    advisories.push(t("region.airborneChip", { code: region.code }));
  }
  for (const m of mismatches) {
    if (m.kind === "meshtastic") advisories.push(t("region.meshtasticChip", { preset: m.preset, expected: m.expected }));
    else if (m.kind === "country") advisories.push(t("region.countryChip", { country: m.country, code: m.code }));
    else advisories.push(t("region.elrsChip", { module: m.module, domain: m.domain, code: m.code, expected: m.expected }));
  }

  return (
    <Card
      title={t("region.title")}
      icon={Globe}
      trailing={
        <Button size="sm" variant="secondary" onClick={onOpenRegionPicker}>
          {t("region.change")}
        </Button>
      }
    >
      <div className="flex flex-wrap items-center gap-2 text-xs">
        {region ? (
          <span
            title={tooltip}
            className="inline-flex items-center gap-2 rounded-sm bg-bg-tertiary px-2 py-0.5 font-mono text-text-primary"
          >
            <span className="font-semibold">{region.code}</span>
            <span className="font-sans">{region.name}</span>
            <span>{region.plan_id}</span>
            {bandText ? <span>{bandText}</span> : null}
          </span>
        ) : (
          <LinkChip tone="error">{t("region.none")}</LinkChip>
        )}
        {region ? (
          <span className="text-text-tertiary">
            {t("region.from")} {sourceKey ? t(`region.source.${sourceKey}`) : region.source}
          </span>
        ) : null}
      </div>
      {region?.citation ? (
        <p className="mt-1 text-2xs text-text-tertiary">{t("region.citation", { citation: region.citation })}</p>
      ) : null}
      {region && rulesEmpty && status.blocked_reason === "region_unset" ? (
        <p className="mt-1 text-2xs text-status-warning">{t("region.noVerifiedPlan", { name: region.name })}</p>
      ) : null}

      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-xs text-text-primary">
        <span className="flex items-center gap-1.5 font-sans">
          <span className="text-text-secondary">{t("module.label")}</span>
          <span className="font-mono">
            {status.transport ?? "?"} ({status.module_band ?? "?"} MHz)
          </span>
          <LinkChip tone={moduleMismatch ? "warning" : "success"}>
            {moduleMismatch ? t("module.mismatch") : t("module.ok")}
          </LinkChip>
        </span>
        {channel ? (
          <>
            <span>{t("channel.freq", { freq: reading(channel.freq_mhz, "", 3) ?? NO_VALUE })}</span>
            <span>{t("channel.bw", { bw: reading(channel.bw_khz) ?? NO_VALUE })}</span>
            <span>{t("channel.sf", { sf: reading(channel.sf) ?? NO_VALUE })}</span>
            <span>{t("channel.erp", { erp: reading(channel.erp_mw) ?? NO_VALUE, max: reading(channel.max_erp_mw) ?? NO_VALUE })}</span>
          </>
        ) : null}
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
        <span className="text-text-secondary">{t("tx.label")}</span>
        <LinkChip tone={txState === "allowed" ? "success" : txState === "paused" ? "warning" : "error"}>
          {t(`tx.${txState}`)}
        </LinkChip>
        {txState !== "blocked" ? (
          <span className="font-mono tabular-nums text-text-tertiary">
            {remainingMs > 0 ? t("tx.nextIn", { time: formatCountdown(remainingMs) }) : t("tx.nextNow")}
          </span>
        ) : null}
      </div>

      {advisories.length > 0 ? (
        <ul className="mt-2 flex flex-wrap gap-2" aria-label={t("region.advisories")}>
          {advisories.map((text) => (
            <li key={text}>
              <LinkChip tone="warning">{text}</LinkChip>
            </li>
          ))}
        </ul>
      ) : null}

      <div className="mt-3">
        <Button size="sm" variant="ghost" className="-ml-2.5" onClick={onToggleSettings} aria-expanded={settingsOpen}>
          {t("channel.settings")}
        </Button>
        {settingsOpen ? <LoraChannelForm channel={channel} writeLock={writeLock} /> : null}
      </div>
    </Card>
  );
}
