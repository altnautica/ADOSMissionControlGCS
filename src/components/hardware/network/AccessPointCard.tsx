"use client";

/**
 * @module AccessPointCard
 * @description The ground station's Wi-Fi access point: name, passphrase,
 * on/off, and the channel, width, standard and client limit of each radio it
 * runs on. Edits wait in the page's change bar and are sent as one write,
 * because each write restarts the radios it changes. The node never returns
 * the passphrase, so that field starts empty, is checked only when something is
 * typed and is sent only then. Only edited settings are sent; the radios are one
 * list, so an edit to any of them sends them all.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { DraftInput, DraftToggle } from "@/components/command/settings/DraftFields";
import { useDraftGroup } from "@/components/command/settings/SettingsForm";
import { Card } from "@/components/ui/card";
import type { ApRadio, ApUpdate, ApView } from "@/lib/api/ground-station/types";
import { wpaPassphraseProblem } from "@/lib/agent/wifi-passphrase";
import { AccessPointRadio, editedRadios } from "./AccessPointRadio";

/** The node broadcasts only names that start with this. */
const SSID_PREFIX = "ADOS-GS-";

const GROUP = "access-point";

interface Props {
  ap: ApView | null;
  lastError: string | null;
  /** Send the edited settings; rejects with the reason when they did not land. */
  onSave: (update: ApUpdate) => Promise<void>;
}

const NO_RADIOS: ApRadio[] = [];

export function AccessPointCard({ ap, lastError, onSave }: Props) {
  const tk = useTranslations("hardware.wifiSection");
  const t = useTranslations("hardware.connectionRisk");
  const tNet = useTranslations("nodeSettings");

  useDraftGroup(GROUP, (values) => {
    const update: ApUpdate = {};
    if (values["ap.ssid"] !== undefined) update.ssid = values["ap.ssid"];
    if (values["ap.passphrase"]) update.passphrase = values["ap.passphrase"];
    const radios = editedRadios(ap?.radios ?? NO_RADIOS, values);
    if (radios) update.radios = radios;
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
    confirm: { title: t("apTitle"), message: `${t("apMessage")} ${t("apDrones")}`, confirmLabel: t("apConfirm") },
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
          {[ap.pending, ...ap.warnings].filter(Boolean).map((notice) => (
            <p
              key={notice}
              role="status"
              className="mb-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning"
            >
              {notice}
            </p>
          ))}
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
          {ap.radios.map((radio) => (
            <AccessPointRadio key={radio.id} radio={radio} live={ap.enabled === true} field={field} />
          ))}
          {lastError && (
            <p className="mt-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">{lastError}</p>
          )}
        </>
      )}
    </Card>
  );
}
