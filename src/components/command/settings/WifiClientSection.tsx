"use client";

/**
 * @module command/settings/WifiClientSection
 * @description The node's Wi-Fi: the current connection, joining a network by
 * name or from a scan, and the saved networks. The connection is the agent's
 * own report, so a status that could not be read is never shown as "not
 * connected". The password goes to the node on join, is cleared here, and never
 * comes back. Joining can take most of a minute while the node waits for the
 * network.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Input } from "@/components/ui/input";
import { StatRow } from "@/components/ui/stat";
import { Toggle } from "@/components/ui/toggle";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { InfoNote, PollFailureNote } from "./Section";
import { useWifiClient } from "./use-wifi-client";

export function WifiClientSection({
  nodeDeviceId,
}: {
  /** The node this page is rendered for. Reads and writes go only to a
   * connection attached to this node; any other node's page reads "needs a
   * LAN connection" rather than acting on the focused one. */
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("nodeSettings");
  const {
    ctx, status, statusFailed, fetchedAt, saved, networks, scanning, scanError,
    ssid, setSsid, passphrase, setPassphrase, joining,
    forcePrompt, setForcePrompt, leavePrompt, setLeavePrompt, leaving,
    forgetPrompt, setForgetPrompt, rowBusy,
    onScan, doJoin, onLeave, onForget, onAutoconnect, pickNetwork, armedOverrideDialog,
  } = useWifiClient(nodeDeviceId);

  if (!ctx) return <InfoNote>{t("network.liveRequiresLan")}</InfoNote>;

  return (
    <>
      <CardPairs>
        <Card
          title={t("wifi.currentTitle")}
          state={status || statusFailed ? "ready" : "loading"}
          bodyClassName="gap-2"
          trailing={status?.connected && (
            <Button variant="secondary" size="sm" onClick={() => setLeavePrompt(true)} loading={leaving}>
              {t("wifi.leaveAction")}
            </Button>
          )}
        >
          <PollFailureNote failed={statusFailed} fetchedAt={status ? fetchedAt : null} message={t("wifi.statusFailed")} />
          {status?.connected ? (
            <div>
              <StatRow text label={t("wifi.ssidLabel")} value={status.ssid ?? t("wifi.unknownSsid")} />
              <StatRow label={t("wifi.signalLabel")} value={status.signal} unit="%" />
              <StatRow label={t("wifi.ipLabel")} value={status.ip} />
              <StatRow text label={t("wifi.securityLabel")} value={status.security} />
            </div>
          ) : status ? (
            <p className="m-auto text-xs text-text-tertiary">{t("wifi.noConnectionReported")}</p>
          ) : null}
        </Card>

        {/* Typing the name works for hidden networks too. */}
        <Card
          title={t("wifi.joinTitle")}
          help={t("wifi.passwordHint")}
          bodyClassName="gap-3"
          trailing={
            <Button variant="secondary" size="sm" onClick={() => void onScan()} loading={scanning}>
              {scanning ? t("wifi.scanning") : t("wifi.scanAction")}
            </Button>
          }
        >
          {scanError ? (
            <p role="status" className="text-xs text-status-warning">
              {scanError.unexposed
                ? t("wifi.scanUnsupported")
                : t("wifi.scanFailed", { message: scanError.message })}
            </p>
          ) : networks?.length === 0 ? (
            <p role="status" className="text-xs text-text-tertiary">{t("wifi.scanEmpty")}</p>
          ) : networks && (
            <ul className="flex max-h-56 flex-col gap-1 overflow-y-auto">
              {networks.map((n) => (
                <li key={`${n.ssid}-${n.bssid}`}>
                  <button
                    type="button"
                    onClick={() => pickNetwork(n)}
                    className="flex min-h-8 w-full cursor-pointer items-center justify-between gap-3 rounded-md bg-bg-tertiary/50 px-3 text-left transition-colors duration-press hover:bg-bg-tertiary focus-ring"
                    aria-label={t("wifi.useNetwork", { ssid: n.ssid })}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="truncate text-ui text-text-primary">{n.ssid}</span>
                      {n.in_use && <Badge size="sm">{t("wifi.inUse")}</Badge>}
                    </span>
                    <span className="flex shrink-0 gap-2 font-mono text-2xs text-text-tertiary">
                      <span>{n.security || t("wifi.openNetwork")}</span>
                      <span>{n.signal}%</span>
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          <form
            className="mt-auto flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              void doJoin(false);
            }}
          >
            <div className="min-w-40 flex-1">
              <Input
                id="wifi-join-ssid"
                label={t("wifi.ssidLabel")}
                value={ssid}
                onChange={(e) => setSsid(e.target.value)}
                placeholder={t("wifi.ssidPlaceholder")}
                disabled={joining}
              />
            </div>
            <div className="min-w-40 flex-1">
              <Input
                id="wifi-join-passphrase"
                label={t("wifi.passwordLabel")}
                type="password"
                autoComplete="new-password"
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                placeholder={t("wifi.passwordPlaceholder")}
                disabled={joining}
              />
            </div>
            <Button type="submit" loading={joining} disabled={ssid.trim().length === 0}>
              {joining ? t("wifi.joining") : t("wifi.joinAction")}
            </Button>
          </form>
        </Card>

        <Card
          title={t("wifi.savedTitle")}
          state={saved?.length ? "ready" : "empty"}
          emptyText={saved ? t("wifi.savedEmpty") : t("wifi.savedNotReported")}
          bodyClassName="gap-1"
        >
          {saved?.map((c) => (
            <div key={c.name} className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 rounded-md bg-bg-tertiary/50 px-3 py-1">
              <span className="flex min-w-0 items-baseline gap-2">
                <span className="truncate text-ui text-text-primary">{c.name}</span>
                {c.device && <span className="font-mono text-2xs text-text-tertiary">{c.device}</span>}
              </span>
              <span className="flex shrink-0 items-center gap-3">
                <Toggle
                  label={t("wifi.autoconnectLabel")}
                  checked={c.autoconnect}
                  onChange={(v) => void onAutoconnect(c.name, v)}
                  disabled={rowBusy !== null}
                />
                <Button variant="ghost" size="sm" onClick={() => setForgetPrompt(c.name)} disabled={rowBusy !== null}>
                  {t("wifi.forgetAction")}
                </Button>
              </span>
            </div>
          ))}
        </Card>
      </CardPairs>

      {/* Force-join: the node's AP holds the radio; joining takes it over. */}
      <ConfirmDialog
        open={forcePrompt}
        title={t("wifi.forceTitle")}
        message={t("wifi.forceMessage")}
        confirmLabel={t("wifi.forceConfirm")}
        variant="danger"
        onCancel={() => setForcePrompt(false)}
        onConfirm={() => {
          setForcePrompt(false);
          void doJoin(true);
        }}
      />
      <ConfirmDialog
        open={leavePrompt}
        title={t("wifi.leaveTitle")}
        message={t("wifi.leaveMessage", {
          ssid: status?.ssid ?? t("wifi.unknownSsid"),
        })}
        confirmLabel={t("wifi.leaveConfirm")}
        variant="danger"
        onCancel={() => setLeavePrompt(false)}
        onConfirm={() => {
          setLeavePrompt(false);
          void onLeave();
        }}
      />
      <ConfirmDialog
        open={forgetPrompt !== null}
        title={t("wifi.forgetTitle")}
        message={t("wifi.forgetMessage", { name: forgetPrompt ?? "" })}
        confirmLabel={t("wifi.forgetConfirm")}
        variant="danger"
        onCancel={() => setForgetPrompt(null)}
        onConfirm={() => {
          const name = forgetPrompt;
          setForgetPrompt(null);
          if (name) void onForget(name);
        }}
      />
      {armedOverrideDialog}
    </>
  );
}
