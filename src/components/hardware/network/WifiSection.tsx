"use client";

/**
 * @module WifiSection
 * @description Two cards on the network page: the access-point editor
 * (SSID, passphrase, channel, enabled toggle) and the WiFi client status
 * card (scan, leave, signal/IP/gateway readout).
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatRow } from "@/components/ui/stat";
import { Toggle } from "@/components/ui/toggle";
import type { ApStatus, WifiClientStatus } from "@/lib/api/ground-station/types";
import { wpaPassphraseProblem } from "@/lib/agent/wifi-passphrase";

/** The AP runs hostapd with hw_mode=g, so only 2.4 GHz channels are valid. */
const CHANNEL_OPTIONS: number[] = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13];

interface ApFormState {
  ssid: string;
  passphrase: string;
  channel: number;
  /** Null while the agent cannot say; the toggle then reads as unknown. */
  enabled: boolean | null;
  revealPass: boolean;
  saving: boolean;
  dirty: boolean;
}

interface Props {
  ap: ApStatus | null;
  wifiClient: WifiClientStatus | undefined;
  clients: number | null;
  lastError: string | null;
  form: ApFormState;
  setSsid: (v: string) => void;
  setPassphrase: (v: string) => void;
  setChannel: (v: number) => void;
  setEnabled: (v: boolean) => void;
  setRevealPass: (fn: (prev: boolean) => boolean) => void;
  onSave: () => void;
  onScan: () => void;
  onLeave: () => void;
}

export function WifiSection({
  ap,
  wifiClient,
  clients,
  lastError,
  form,
  setSsid,
  setPassphrase,
  setChannel,
  setEnabled,
  setRevealPass,
  onSave,
  onScan,
  onLeave,
}: Props) {
  const tk = useTranslations("hardware.wifiSection");
  const t = useTranslations("hardware.connectionRisk");
  const tNet = useTranslations("nodeSettings");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const ssidBytes = new TextEncoder().encode(form.ssid).length;
  const ssidBad = ssidBytes < 1 || ssidBytes > 32 || /[\x00-\x1f\x7f]/.test(form.ssid);
  const passProblem = wpaPassphraseProblem(form.passphrase);
  return (
    <>
      {/* AP card (live) */}
      <Card
        title={tk("accessPoint")}
        state={ap ? "ready" : "loading"}
        trailing={
          clients !== null && (
            <span className="text-2xs text-text-tertiary">{tk("clients", { count: clients })}</span>
          )
        }
      >
        {ap && (
          <div className="flex flex-col gap-3">
            {ap.standing_down && (
              <p role="status" className="rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
                {tk("standingDown")}
              </p>
            )}
            <Input
              label="SSID"
              value={form.ssid}
              onChange={(e) => setSsid(e.target.value)}
              placeholder="ADOS-GS"
              spellCheck={false}
              autoComplete="off"
            />

            <div className="flex flex-col gap-1">
              <label htmlFor="ap-pass" className="text-xs text-text-secondary">
                {tk("passphrase")}
              </label>
              <div className="flex items-stretch gap-2">
                <input
                  id="ap-pass"
                  type={form.revealPass ? "text" : "password"}
                  value={form.passphrase}
                  onChange={(e) => setPassphrase(e.target.value)}
                  placeholder={tk("n8Characters")}
                  spellCheck={false}
                  autoComplete="off"
                  className="h-8 min-w-0 flex-1 rounded-md border border-border-default bg-bg-tertiary px-2 font-mono text-ui text-text-primary placeholder:text-text-tertiary focus:border-accent-primary focus:outline-none focus-ring"
                />
                <Button
                  variant="secondary"
                  size="md"
                  onClick={() => setRevealPass((v) => !v)}
                >
                  {form.revealPass ? tk("hide") : tk("show")}
                </Button>
              </div>
            </div>

            <div className="flex flex-col gap-1">
              <Select
                label={tk("channel")}
                value={String(form.channel)}
                onChange={(v) => setChannel(Number(v))}
                options={CHANNEL_OPTIONS.map((ch) => ({
                  value: String(ch),
                  label: `CH ${ch}`,
                }))}
              />
            </div>

            <Toggle
              label={form.enabled === null ? tk("enabledUnknown") : tk("enabled")}
              checked={form.enabled === true}
              onChange={setEnabled}
            />

            {form.dirty && passProblem ? (
              <div className="text-xs text-status-error">{tNet(`network.${passProblem}`)}</div>
            ) : null}

            {lastError ? (
              <div className="rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
                {lastError}
              </div>
            ) : null}

            <div className="flex justify-end">
              <Button
                variant="primary"
                onClick={() => setConfirmOpen(true)}
                disabled={!form.dirty || ssidBad || passProblem !== null}
                loading={form.saving}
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
        onConfirm={() => {
          setConfirmOpen(false);
          onSave();
        }}
      />

      {/* WiFi Client card (live) */}
      <Card
        className="@container"
        title={tk("wifiClient")}
        trailing={
          <>
            {wifiClient?.connected && (
              <Button variant="ghost" size="sm" onClick={onLeave}>
                {tk("leave")}
              </Button>
            )}
            <Button variant="secondary" size="sm" onClick={onScan}>
              {tk("scanNetworks")}
            </Button>
          </>
        }
      >
        {!wifiClient?.available ? (
          <div className="text-xs text-text-tertiary">{tk("wifiClientNotAvailableOn")}</div>
        ) : wifiClient?.connected ? (
          <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
            <StatRow label="SSID" value={wifiClient.ssid} />
            <StatRow label={tk("signal")} value={wifiClient.signal ?? wifiClient.rssi_dbm} unit="dBm" />
            <StatRow label="IP" value={wifiClient.ip} />
            <StatRow label={tk("gateway")} value={wifiClient.gateway} />
          </div>
        ) : (
          <div className="text-xs text-text-tertiary">{tk("notConnectedToAnyNetwork")}</div>
        )}
      </Card>
    </>
  );
}
