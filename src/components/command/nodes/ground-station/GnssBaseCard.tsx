"use client";

/**
 * @module ground-station/GnssBaseCard
 * @description RTK base station card: live state (survey-in progress and
 * accuracy, or the fixed position) and the off / survey / fixed settings. Edits
 * wait in the page's change bar and go out as one body, built by `gnssBaseBody`
 * so only a complete, in-range one is ever sent. Saving a survey starts it; one
 * that is already configured can be started again. Writes are disabled while the
 * vehicle may be armed.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Crosshair, Lock } from "lucide-react";
import { DraftInput, DraftSelect } from "@/components/command/settings/DraftFields";
import { useDraftGroup, useSettingsForm, type ReadDraft } from "@/components/command/settings/SettingsForm";
import { Button } from "@/components/ui/button";
import {
  gnssBaseBody,
  type GnssBase,
  type GnssBaseBody,
  type GnssBaseMode,
  type GnssReceiver,
} from "@/lib/api/ground-station-api";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { NO_VALUE, StatRow } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import type { RadioDiagTone } from "@/components/hardware/radio/labels";
import { reading } from "@/lib/reading";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";

const STATE_TONE: Record<GnssBase["state"], RadioDiagTone> = {
  off: "muted",
  surveying: "muted",
  fixed: "success",
  failed: "error",
};

interface GnssBaseCardProps {
  base: GnssBase | null;
  /** Seeds the fixed-position form when the base has no position yet. */
  receiver: GnssReceiver | null;
  /** Non-null while writes are refused (vehicle may be armed). */
  writeLock: string | null;
  /** Sends the base settings; rejects when they did not land. */
  onApply: (body: GnssBaseBody) => Promise<void>;
}

const draftOf = (v: number | null | undefined, digits: number) =>
  typeof v === "number" && Number.isFinite(v) ? v.toFixed(digits) : "";

const GROUP = "gnss-base";

export function GnssBaseCard({ base, receiver, writeLock, onApply }: GnssBaseCardProps) {
  const t = useTranslations("groundStationLanes.gnss.base");
  const { drafts, apply, saving } = useSettingsForm();
  const [restarting, setRestarting] = useState(false);
  // The receiver's position moves with every fix, so the form starts from the
  // one it was opened with.
  const [opened] = useState(receiver);
  const seed = base?.fixed ?? opened;
  const current: Record<string, string> = {
    "base.mode": base?.mode ?? "off",
    "base.minDur": draftOf(base?.min_dur_s ?? 300, 0),
    "base.accuracy": draftOf(base?.target_accuracy_m ?? 2, 1),
    "base.lat": draftOf(seed?.lat_deg, 7),
    "base.lon": draftOf(seed?.lon_deg, 7),
    "base.height": draftOf(seed?.h_ellipsoid_m, 2),
  };

  /** The whole body the fields describe, or null when one does not fit. */
  const bodyOf = (read: (id: string) => string | undefined) => {
    const number = (id: string) => Number((read(id) ?? "").trim() || NaN);
    return gnssBaseBody({
      mode: read("base.mode") as GnssBaseMode,
      minDurS: number("base.minDur"),
      accuracyM: number("base.accuracy"),
      latDeg: number("base.lat"),
      lonDeg: number("base.lon"),
      hEllipsoidM: number("base.height"),
    });
  };
  useDraftGroup(GROUP, async (values) => {
    const body = bodyOf((id) => values[id] ?? current[id]);
    if (!body) throw new AgentWriteRefusal(t("invalid"));
    await onApply(body);
  });

  const mode = drafts.get("base.mode")?.value ?? current["base.mode"];
  const field = (id: string, label: string) => ({
    id,
    label,
    group: GROUP,
    current: current[id],
    disabled: writeLock !== null,
    // One field can complete or break the others, so each is judged with them.
    validate: (value: string, read: ReadDraft) =>
      bodyOf((other) => (other === id ? value : read(other) || current[other])) ? null : t("invalid"),
  });
  const surveyAgain = async () => {
    const body = bodyOf((id) => current[id]);
    if (!body) return;
    setRestarting(true);
    await apply(() => onApply(body));
    setRestarting(false);
  };

  const surveyPct =
    base?.elapsed_s != null && base.min_dur_s ? (base.elapsed_s / base.min_dur_s) * 100 : null;

  return (
    <Card
      title={t("title")}
      icon={Crosshair}
      trailing={base ? <LinkChip tone={STATE_TONE[base.state] ?? "muted"}>{t(`state.${base.state}`)}</LinkChip> : null}
    >
      {base ? (
        <div>
          <StatRow label={t("mode")} value={t(`modeLabel.${base.mode}`)} />
          {base.state === "surveying" ? (
            <>
              <Meter
                badWhen="none"
                className="py-1"
                label={t("surveyTime")}
                value={surveyPct}
                detail={t("surveyProgress", {
                  elapsed: reading(base.elapsed_s) ?? NO_VALUE,
                  min: reading(base.min_dur_s) ?? NO_VALUE,
                })}
              />
              <StatRow
                label={t("accuracyLabel")}
                value={t("accuracy", {
                  accuracy: reading(base.accuracy_m, "", 2) ?? NO_VALUE,
                  target: reading(base.target_accuracy_m, "", 2) ?? NO_VALUE,
                })}
              />
            </>
          ) : null}
          {base.fixed ? (
            <StatRow
              label={t("fixedAt")}
              value={`${base.fixed.lat_deg.toFixed(7)}, ${base.fixed.lon_deg.toFixed(7)} · ${base.fixed.h_ellipsoid_m.toFixed(2)} m`}
            />
          ) : null}
        </div>
      ) : (
        <p className="text-xs text-text-tertiary">{t("none")}</p>
      )}

      <div className="mt-4 border-t border-border-default pt-3">
        <DraftSelect
          {...field("base.mode", t("modeControl"))}
          options={(["off", "survey", "fixed"] as const).map((value) => ({ value, label: t(`modeLabel.${value}`) }))}
        />
        {mode === "survey" && (
          <>
            <DraftInput {...field("base.minDur", t("minDur"))} numeric unit="s" />
            <DraftInput {...field("base.accuracy", t("targetAccuracy"))} numeric unit="m" />
          </>
        )}
        {mode === "fixed" && (
          <>
            <DraftInput {...field("base.lat", t("lat"))} numeric unit="°" />
            <DraftInput {...field("base.lon", t("lon"))} numeric unit="°" />
            <DraftInput {...field("base.height", t("hEll"))} numeric unit="m" />
          </>
        )}
        {writeLock && (
          <p className="mt-1 flex items-start gap-1.5 text-2xs text-status-warning">
            <Lock size={12} className="mt-px shrink-0" />
            {writeLock}
          </p>
        )}
        {base?.mode === "survey" && drafts.size === 0 && (
          <div className="mt-2 flex justify-end">
            <Button
              size="sm"
              variant="secondary"
              loading={restarting}
              disabled={writeLock !== null || restarting || saving}
              onClick={() => void surveyAgain()}
            >
              {t("surveyAgain")}
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
}
