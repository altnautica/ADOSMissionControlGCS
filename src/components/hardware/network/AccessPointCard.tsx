"use client";

/**
 * @module AccessPointCard
 * @description The ground station's Wi-Fi access point: name, passphrase,
 * channel and on/off. The node never returns the passphrase, so that field
 * starts empty, is checked only when something is typed and is sent only then.
 * Only edited settings are sent.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import type { ApUpdate, ApView } from "@/lib/api/ground-station/types";
import { wpaPassphraseProblem } from "@/lib/agent/wifi-passphrase";

/** The AP runs hostapd with hw_mode=g, so only 2.4 GHz channels are valid. */
const CHANNEL_OPTIONS = Array.from({ length: 13 }, (_, i) => ({ value: String(i + 1), label: `CH ${i + 1}` }));

/** The node broadcasts only names that start with this. */
const SSID_PREFIX = "ADOS-GS-";

interface Draft {
  ssid?: string;
  passphrase?: string;
  channel?: number;
  enabled?: boolean;
}

interface Props {
  ap: ApView | null;
  lastError: string | null;
  /** Send the edited settings. Resolves true when the node applied them. */
  onSave: (update: ApUpdate) => Promise<boolean>;
}

export function AccessPointCard({ ap, lastError, onSave }: Props) {
  const tk = useTranslations("hardware.wifiSection");
  const t = useTranslations("hardware.connectionRisk");
  const tNet = useTranslations("nodeSettings");
  // Only what the operator changed; everything else follows the node.
  const [draft, setDraft] = useState<Draft>({});
  const [revealPass, setRevealPass] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  const update: ApUpdate = {};
  if (ap && draft.ssid !== undefined && draft.ssid !== ap.ssid) update.ssid = draft.ssid;
  if (ap && draft.channel !== undefined && draft.channel !== ap.channel) update.channel = draft.channel;
  if (ap && draft.enabled !== undefined && draft.enabled !== ap.enabled) update.enabled = draft.enabled;
  if (draft.passphrase) update.passphrase = draft.passphrase;
  const dirty = Object.keys(update).length > 0;

  let ssidProblem: string | null = null;
  if (update.ssid != null) {
    if (!update.ssid.startsWith(SSID_PREFIX)) ssidProblem = tk("namePrefix", { prefix: SSID_PREFIX });
    else if (new TextEncoder().encode(update.ssid).length > 32 || /[\x00-\x1f\x7f]/.test(update.ssid)) {
      ssidProblem = tk("nameLength");
    }
  }
  const passKey = update.passphrase ? wpaPassphraseProblem(update.passphrase) : null;
  const problem = ssidProblem ?? (passKey && tNet(`network.${passKey}`));

  const enabled = draft.enabled ?? ap?.enabled ?? null;
  const channel = draft.channel ?? ap?.channel ?? null;

  const save = async () => {
    setConfirmOpen(false);
    setSaving(true);
    const applied = await onSave(update);
    setSaving(false);
    // A failed write keeps the edits so the operator can retry or revert.
    if (applied) setDraft({});
  };

  return (
    <>
      <Card
        title={tk("accessPoint")}
        state={ap ? "ready" : "loading"}
        trailing={
          ap && (
            <span className="text-2xs text-text-tertiary">{tk("clients", { count: ap.connected_clients.length })}</span>
          )
        }
      >
        {ap && (
          <div className="flex flex-col gap-3">
            {ap.standing_down ? (
              <p role="status" className="rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
                {tk("standingDown")}
              </p>
            ) : ap.enabled && ap.running === false ? (
              <p role="status" className="rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
                {tk("notRunning")}
              </p>
            ) : null}
            <Input
              label="SSID"
              value={draft.ssid ?? ap.ssid ?? ""}
              onChange={(e) => setDraft((d) => ({ ...d, ssid: e.target.value }))}
              placeholder={`${SSID_PREFIX}…`}
              spellCheck={false}
              autoComplete="off"
            />

            <div className="flex items-end gap-2">
              <div className="min-w-0 flex-1">
                <Input
                  label={tk("passphrase")}
                  type={revealPass ? "text" : "password"}
                  value={draft.passphrase ?? ""}
                  onChange={(e) => setDraft((d) => ({ ...d, passphrase: e.target.value }))}
                  placeholder={tk("passphraseUnchanged")}
                  spellCheck={false}
                  autoComplete="new-password"
                />
              </div>
              <Button variant="secondary" size="md" onClick={() => setRevealPass((v) => !v)}>
                {revealPass ? tk("hide") : tk("show")}
              </Button>
            </div>

            <Select
              label={tk("channel")}
              value={channel === null ? "" : String(channel)}
              onChange={(v) => setDraft((d) => ({ ...d, channel: Number(v) }))}
              options={CHANNEL_OPTIONS}
            />

            <Toggle
              label={enabled === null ? tk("enabledUnknown") : tk("enabled")}
              checked={enabled === true}
              onChange={(on) => setDraft((d) => ({ ...d, enabled: on }))}
            />

            {problem && <p className="text-xs text-status-error">{problem}</p>}
            {lastError && (
              <p className="rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">{lastError}</p>
            )}

            <div className="flex justify-end">
              <Button
                variant="primary"
                onClick={() => setConfirmOpen(true)}
                disabled={!dirty || problem !== null}
                loading={saving}
              >
                {tk("save")}
              </Button>
            </div>
          </div>
        )}
      </Card>

      <ConfirmDialog
        open={confirmOpen}
        variant="danger"
        title={t("apTitle")}
        message={t("apMessage")}
        confirmLabel={t("apConfirm")}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={() => void save()}
      />
    </>
  );
}
