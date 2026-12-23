"use client";

/**
 * @module AccessPointCard
 * @description The ground station's Wi-Fi access point: name, passphrase,
 * channel and on/off. Edits wait in the page's change bar and are sent as one
 * write, because each write restarts the access point. The node never returns
 * the passphrase, so that field starts empty, is checked only when something is
 * typed and is sent only then. Only edited settings are sent.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { DraftInput, DraftSelect, DraftToggle } from "@/components/command/settings/DraftFields";
import { useDraftGroup } from "@/components/command/settings/SettingsForm";
import { Card } from "@/components/ui/card";
import type { ApUpdate, ApView } from "@/lib/api/ground-station/types";
import { wpaPassphraseProblem } from "@/lib/agent/wifi-passphrase";

/** The AP runs hostapd with hw_mode=g, so only 2.4 GHz channels are valid. */
const CHANNEL_OPTIONS = Array.from({ length: 13 }, (_, i) => ({ value: String(i + 1), label: `CH ${i + 1}` }));

/** The node broadcasts only names that start with this. */
const SSID_PREFIX = "ADOS-GS-";

const GROUP = "access-point";

interface Props {
  ap: ApView | null;
  lastError: string | null;
  /** Send the edited settings; rejects with the reason when they did not land. */
  onSave: (update: ApUpdate) => Promise<void>;
}

export function AccessPointCard({ ap, lastError, onSave }: Props) {
  const tk = useTranslations("hardware.wifiSection");
  const t = useTranslations("hardware.connectionRisk");
  const tNet = useTranslations("nodeSettings");

  useDraftGroup(GROUP, (values) => {
    const update: ApUpdate = {};
    if (values["ap.ssid"] !== undefined) update.ssid = values["ap.ssid"];
    if (values["ap.passphrase"]) update.passphrase = values["ap.passphrase"];
    if (values["ap.channel"] !== undefined) update.channel = Number(values["ap.channel"]);
    if (values["ap.enabled"] !== undefined) update.enabled = values["ap.enabled"] === "true";
    return onSave(update);
  });

  const ssidProblem = (ssid: string) => {
    if (!ssid.startsWith(SSID_PREFIX)) return tk("namePrefix", { prefix: SSID_PREFIX });
    return new TextEncoder().encode(ssid).length > 32 || /[\x00-\x1f\x7f]/.test(ssid) ? tk("nameLength") : null;
  };
  const passphraseProblem = (passphrase: string) => {
    const problem = wpaPassphraseProblem(passphrase);
    return problem && tNet(`network.${problem}`);
  };
  const field = {
    group: GROUP,
    confirm: { title: t("apTitle"), message: t("apMessage"), confirmLabel: t("apConfirm") },
  };

  return (
    <Card
      title={tk("accessPoint")}
      state={ap ? "ready" : "loading"}
      trailing={
        ap && <span className="text-2xs text-text-tertiary">{tk("clients", { count: ap.connected_clients.length })}</span>
      }
    >
      {ap && (
        <>
          {ap.standing_down ? (
            <p role="status" className="mb-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
              {tk("standingDown")}
            </p>
          ) : ap.enabled && ap.running === false ? (
            <p role="status" className="mb-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
              {tk("notRunning")}
            </p>
          ) : null}
          <DraftToggle
            {...field}
            id="ap.enabled"
            label={tk("enabled")}
            current={ap.enabled === null ? "" : String(ap.enabled)}
            note={ap.enabled === null ? tNet("notReported") : undefined}
          />
          <DraftInput
            {...field}
            id="ap.ssid"
            label="SSID"
            current={ap.ssid ?? ""}
            placeholder={`${SSID_PREFIX}…`}
            validate={ssidProblem}
          />
          <DraftInput
            {...field}
            secret
            exact
            id="ap.passphrase"
            label={tk("passphrase")}
            current=""
            placeholder={tk("passphraseUnchanged")}
            validate={passphraseProblem}
          />
          <DraftSelect
            {...field}
            id="ap.channel"
            label={tk("channel")}
            current={ap.channel === null ? "" : String(ap.channel)}
            options={CHANNEL_OPTIONS}
          />
          {lastError && (
            <p className="mt-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">{lastError}</p>
          )}
        </>
      )}
    </Card>
  );
}
