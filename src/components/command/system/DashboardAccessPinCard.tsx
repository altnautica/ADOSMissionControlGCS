"use client";

/**
 * @module command/system/DashboardAccessPinCard
 * @description Per-node control for the DASHBOARD-ACCESS PIN. A paired node's own
 * web dashboard (`http://<node>:8080`) is unlocked from another device on the
 * network by a 4-digit PIN. Mission Control — which holds the node's API key —
 * shows whether a PIN is set and can set or clear it. Clearing removes the PIN
 * and signs out every browser currently unlocked on that node's dashboard (the
 * session tokens are keyed with a salt the clear rotates); the dashboard is
 * then open until a new PIN is set.
 *
 * Local-first: the control reaches the node over the LAN via the `/api/lan-pair`
 * proxy with the node's stored key. It renders only for a locally-paired node,
 * resolved from the node the page is rendered for (never the focused
 * connection, which lags the render on a node switch).
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, KeyRound } from "lucide-react";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { connectionCandidates } from "@/lib/nodes/target-reach";
import { useToast } from "@/components/ui/toast";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import {
  clearDashboardPin,
  dashboardPinLockCopy,
  getDashboardPinStatus,
  setDashboardPin,
  type DashboardPinStatus,
} from "@/lib/agent/local-pair-client";

const PIN_LENGTH = 4;

/** This node's LAN pairing record; without one the PIN is managed on the
 * device and there is no card to show. */
export function useLocalNode(nodeDeviceId: string | null) {
  return useLocalNodesStore((s) =>
    nodeDeviceId ? (s.nodes.find((n) => n.deviceId === nodeDeviceId) ?? null) : null,
  );
}

export function DashboardAccessPinCard({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const tk = useTranslations("command.dashboardAccessPinCard");
  const node = useLocalNode(nodeDeviceId);
  const { toast } = useToast();
  // The base this page reaches the node at: its LAN host, or its Tailscale
  // HTTPS address where that is the reachable one.
  const host = node ? (connectionCandidates(node)[0] ?? node.hostname) : null;
  const apiKey = node?.apiKey ?? null;

  // The status read is tagged with the host it was issued for, so a late
  // response for a previously shown node never lands on this one. `failed`
  // keeps an unreadable status distinct from "no PIN".
  const [read, setRead] = useState<{
    host: string;
    status: DashboardPinStatus | null;
    failed: boolean;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmingReset, setConfirmingReset] = useState(false);
  const latestHost = useRef<string | null>(null);
  latestHost.current = host;

  const refresh = useCallback(async () => {
    if (!host || !apiKey) return;
    setLoading(true);
    let next: { status: DashboardPinStatus | null; failed: boolean };
    try {
      next = { status: await getDashboardPinStatus(host, apiKey), failed: false };
    } catch {
      next = { status: null, failed: true };
    }
    if (latestHost.current !== host) return;
    setRead({ host, ...next });
    setLoading(false);
  }, [host, apiKey]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  // No local key path for this node: the PIN is managed on the device. Hide
  // the card rather than show a control that cannot reach the node.
  if (!node) return null;
  const current = read && read.host === host ? read : null;
  const status = current?.status ?? null;
  const failed = current?.failed === true;

  const onSet = async () => {
    if (pin.length !== PIN_LENGTH || busy) return;
    setBusy(true);
    try {
      await setDashboardPin(host ?? node.hostname, node.apiKey, pin);
      toast(tk("dashboardPINSet"), "success");
      setPin("");
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : tk("setFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const onReset = async () => {
    if (busy) return;
    setBusy(true);
    try {
      await clearDashboardPin(host ?? node.hostname, node.apiKey);
      toast(tk("dashboardPINCleared"), "success");
      setConfirmingReset(false);
      await refresh();
    } catch (err) {
      toast(err instanceof Error ? err.message : tk("clearFailed"), "error");
    } finally {
      setBusy(false);
    }
  };

  const reachUrl = host ?? node.hostname; // a normalised base URL

  return (
    <Card
      className="@container"
      title={tk("dashboardAccess")}
      icon={KeyRound}
      help={tk("visitorsToThisNodeApos")}
      trailing={
        loading && !current ? (
          <span className="text-2xs text-text-tertiary">{tk("checking")}</span>
        ) : failed ? (
          <LinkChip>{tk("unknown")}</LinkChip>
        ) : status?.locked ? (
          <LinkChip tone="warning">{tk("locked")}</LinkChip>
        ) : status?.pinSet ? (
          <LinkChip tone="success">{tk("pinSet")}</LinkChip>
        ) : (
          status && <LinkChip>{tk("noPin")}</LinkChip>
        )
      }
      bodyClassName="gap-3"
    >
      {failed && (
        <div className="flex flex-wrap items-center gap-2 text-xs text-text-secondary">
          <span>{tk("couldNotReadThePIN")}</span>
          <Button variant="ghost" size="sm" onClick={() => void refresh()} disabled={loading}>
            {tk("retry")}
          </Button>
        </div>
      )}

      {status?.locked && (
        <p role="status" className="text-xs text-status-warning">
          {dashboardPinLockCopy(status, Math.floor(Date.now() / 1000))}
        </p>
      )}

      <StatRow
        label={tk("webDashboard")}
        value={
          <a
            href={reachUrl}
            target="_blank"
            rel="noreferrer"
            className="inline-flex items-center gap-1.5 text-accent-primary hover:underline"
          >
            {reachUrl}
            <ExternalLink size={12} aria-hidden />
          </a>
        }
      />

      {status && !status.pinSet ? (
        // Trust-on-first-use: Mission Control can seed the initial PIN.
        <div className="flex flex-col gap-3 @min-[420px]:flex-row @min-[420px]:items-end">
          <div className="min-w-[160px]">
            <label className="mb-1 block text-xs text-text-secondary">{tk("setA4DigitPIN")}</label>
            <input
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_LENGTH}
              value={pin}
              placeholder="0000"
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, PIN_LENGTH))}
              className="h-8 w-full rounded-md border border-border-default bg-bg-tertiary px-2 text-center font-mono text-lg tracking-[0.4em] text-text-primary focus:border-accent-primary focus:outline-none focus-ring"
            />
          </div>
          <Button
            variant="primary"
            onClick={() => void onSet()}
            disabled={pin.length !== PIN_LENGTH || busy}
          >
            {busy ? tk("setting") : tk("setPin")}
          </Button>
        </div>
      ) : status?.pinSet ? (
        // A PIN exists: offer a reset behind an inline confirm (destructive).
        confirmingReset ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-text-secondary">
              {tk("clearThePINConnectedBrowsers")}
            </span>
            <Button variant="danger" size="sm" onClick={() => void onReset()} disabled={busy}>
              {busy ? tk("clearing") : tk("confirmClear")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setConfirmingReset(false)}
              disabled={busy}
            >
              {tk("cancel")}
            </Button>
          </div>
        ) : (
          <Button variant="danger" size="sm" className="self-start" onClick={() => setConfirmingReset(true)}>
            {tk("clearPIN")}
          </Button>
        )
      ) : null}
    </Card>
  );
}
