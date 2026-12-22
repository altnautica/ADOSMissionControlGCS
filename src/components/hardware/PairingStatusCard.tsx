"use client";

/**
 * @module PairingStatusCard
 * @description Receiver-side pairing window summary with countdown, open
 * and close controls, and the list of pending relay join requests.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { meshApiFromAgent } from "@/lib/api/ground-station/mesh-source";

/** Cadence of the pairing-window poll while the window is open. */
const PAIRING_POLL_MS = 1000;

export function PairingStatusCard() {
  const t = useTranslations("hardware.distributedRx");
  const role = useGroundStationStore((s) => s.role.info?.current ?? "direct");
  const distRx = useGroundStationStore((s) => s.distributedRx);
  const openPairingWindow = useGroundStationStore((s) => s.openPairingWindow);
  const closePairingWindow = useGroundStationStore((s) => s.closePairingWindow);
  const approvePairing = useGroundStationStore((s) => s.approvePairing);
  const loadPairingPending = useGroundStationStore((s) => s.loadPairingPending);
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);

  const { toast } = useToast();
  // The next pending-list poll clears the store's error within a second, so a
  // refused write is also a toast.
  const reportRefusal = (ok: boolean) => {
    const message = useGroundStationStore.getState().distributedRx.error;
    if (!ok && message) toast(message, "error");
  };

  // Defensive: pairing controls only make sense on a receiver. If this
  // card gets reused outside the receiver branch of DistributedRxPanel,
  // render nothing rather than show a broken window control.
  const [openPending, setOpenPending] = useState(false);
  const [closePending, setClosePending] = useState(false);
  const [approvePending, setApprovePending] = useState<Record<string, boolean>>({});
  const [now, setNow] = useState(Date.now());

  useEffect(() => {
    if (role !== "receiver" || !distRx.pairingWindowOpen) return;
    const interval = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(interval);
  }, [role, distRx.pairingWindowOpen]);

  useEffect(() => {
    if (role !== "receiver" || !distRx.pairingWindowOpen) return;
    const api = meshApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    // Self-scheduling: a 1 Hz fixed interval with no in-flight guard and no
    // `document.hidden` check stacked requests onto the agent while the tab
    // was in the background.
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const tick = async () => {
      if (cancelled) return;
      if (!document.hidden) {
        try {
          await loadPairingPending(api);
        } catch {
          // The store owns the operator-visible error.
        }
      }
      if (!cancelled) timer = setTimeout(tick, PAIRING_POLL_MS);
    };
    void tick();
    return () => {
      cancelled = true;
      clearTimeout(timer ?? undefined);
    };
  }, [role, distRx.pairingWindowOpen, agentUrl, apiKey, loadPairingPending]);

  if (role !== "receiver") {
    return null;
  }

  const remainingS = distRx.pairingWindowExpiresAt
    ? Math.max(0, Math.floor((distRx.pairingWindowExpiresAt - now) / 1000))
    : 0;

  const onOpen = async () => {
    if (openPending) return;
    const api = meshApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    setOpenPending(true);
    try {
      reportRefusal(await openPairingWindow(api, 60));
    } finally {
      setOpenPending(false);
    }
  };

  const onClose = async () => {
    if (closePending) return;
    const api = meshApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    setClosePending(true);
    try {
      reportRefusal(await closePairingWindow(api));
    } finally {
      setClosePending(false);
    }
  };

  const onApprove = async (deviceId: string) => {
    if (approvePending[deviceId]) return;
    const api = meshApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    setApprovePending((prev) => ({ ...prev, [deviceId]: true }));
    try {
      reportRefusal(await approvePairing(api, deviceId));
    } finally {
      setApprovePending((prev) => {
        const next = { ...prev };
        delete next[deviceId];
        return next;
      });
    }
  };

  if (!distRx.pairingWindowOpen) {
    return (
      <Card
        title={t("pairingTitle")}
        trailing={
          <Button size="sm" variant="secondary" onClick={onOpen} loading={openPending}>
            {openPending ? t("openingPairing") : t("openPairing")}
          </Button>
        }
      >
        <p className="text-xs text-text-tertiary">{t("pairingIdle")}</p>
      </Card>
    );
  }

  return (
    <Card
      title={t("pairingOpen")}
      help={t("pairingCodeHint")}
      trailing={
        <>
          <span className="font-mono text-2xs text-text-tertiary tabular-nums" aria-live="polite">
            {t("pairingRemaining", { seconds: remainingS })}
          </span>
          <Button size="sm" variant="secondary" onClick={onClose} loading={closePending}>
            {closePending ? t("closingPairing") : t("closePairing")}
          </Button>
        </>
      }
      bodyClassName="gap-3"
    >
      <div>
        <div className="text-2xs text-text-tertiary">{t("pairingCodeLabel")}</div>
        <div className="font-mono text-2xl tracking-[0.3em] text-text-primary" data-testid="pairing-join-code">
          {distRx.pairingCode ?? "—"}
        </div>
      </div>
      {distRx.pendingRequests.length === 0 ? (
        <p className="text-xs text-text-tertiary">{t("pendingEmpty")}</p>
      ) : (
        <div className="flex flex-col gap-1">
          <div className="text-2xs text-text-tertiary">
            {t("pendingTitle")} ({distRx.pendingRequests.length})
          </div>
          {distRx.pendingRequests.map((req) => (
            <div
              key={req.device_id}
              className="flex items-center justify-between gap-3 rounded-md bg-bg-tertiary/50 px-2.5 py-2"
            >
              <div className="flex min-w-0 flex-col">
                <span className="truncate font-mono text-xs text-text-primary">{req.device_id}</span>
                <span className="text-2xs text-text-tertiary">{t("pendingFrom", { ip: req.remote_ip })}</span>
              </div>
              <Button
                size="sm"
                variant="secondary"
                onClick={() => onApprove(req.device_id)}
                loading={!!approvePending[req.device_id]}
              >
                {approvePending[req.device_id] ? t("approving") : t("approve")}
              </Button>
            </div>
          ))}
        </div>
      )}
    </Card>
  );
}
