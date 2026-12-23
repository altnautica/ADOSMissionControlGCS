"use client";

/**
 * @module ground-station/lora/LoraChannelForm
 * @description Channel and power settings inside the active plan: frequency,
 * ERP and spreading factor. Edits wait in the page's change bar and are sent
 * together. The agent rejects values outside the plan with
 * `E_LORA_OUT_OF_PLAN`; the fields check what does not depend on the plan.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Lock } from "lucide-react";
import { DraftInput, useNumberError } from "@/components/command/settings/DraftFields";
import { useDraftGroup } from "@/components/command/settings/SettingsForm";
import type { LoraChannel, LoraUpdate } from "@/lib/api/ground-station-api";

const GROUP = "lora-channel";

/** Saves the channel fields. Lives with the card, not the fields, so an edit
 * can still be saved after the settings are folded away. */
export function useLoraChannelDraft(channel: LoraChannel | null, onSave: (body: LoraUpdate) => Promise<void>): void {
  useDraftGroup(GROUP, (values) => {
    const of = (id: string, current: number | null | undefined) =>
      values[id] === undefined ? (current ?? undefined) : Number(values[id]);
    return onSave({
      freq_mhz: of("lora.freq", channel?.freq_mhz),
      erp_mw: of("lora.erp", channel?.erp_mw),
      sf: of("lora.sf", channel?.sf),
    });
  });
}

const text = (v: number | null | undefined) => (typeof v === "number" ? String(v) : "");

export function LoraChannelForm({ channel, writeLock }: { channel: LoraChannel | null; writeLock: string | null }) {
  const t = useTranslations("groundStationLanes.lora.channel");
  const numberError = useNumberError();
  const field = { numeric: true, keep: true, group: GROUP, disabled: writeLock !== null };

  return (
    <div className="mt-3 border-t border-border-default pt-3">
      <DraftInput
        {...field}
        id="lora.freq"
        label={t("freqLabel")}
        unit="MHz"
        current={text(channel?.freq_mhz)}
        validate={(v) => numberError(v, { type: "number", integer: false, above: 0 })}
      />
      <DraftInput
        {...field}
        id="lora.erp"
        label={t("erpLabel")}
        unit="mW"
        current={text(channel?.erp_mw)}
        validate={(v) => numberError(v, { type: "number", integer: false, above: 0, max: channel?.max_erp_mw ?? undefined })}
      />
      <DraftInput
        {...field}
        id="lora.sf"
        label={t("sfLabel")}
        current={text(channel?.sf)}
        validate={(v) => numberError(v, { type: "number", integer: true, min: 7, max: 12 })}
      />
      {writeLock && (
        <p className="mt-1 flex items-start gap-1.5 text-2xs text-status-warning">
          <Lock size={12} className="mt-px shrink-0" />
          {writeLock}
        </p>
      )}
    </div>
  );
}
