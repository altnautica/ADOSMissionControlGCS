"use client";

/**
 * @module RelayCard
 * @description Single relay row on a receiver's Distributed RX view.
 * Shows device id, fragment count, last-seen age, and a Revoke button
 * that opens a ConfirmDialog with a typed-phrase gate.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { getFreshness, useClockTick } from "@/lib/agent/freshness";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { meshApiFromAgent } from "@/lib/api/ground-station/mesh-source";
import { Button } from "@/components/ui/button";
import { useToast } from "@/components/ui/toast";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { WfbReceiverRelay } from "@/lib/api/ground-station-api";

interface RelayCardProps {
  relay: WfbReceiverRelay;
}

export function RelayCard({ relay }: RelayCardProps) {
  const t = useTranslations("hardware.distributedRx");
  const tc = useTranslations("hardware.confirms.meshRevokeRelay");
  const agentUrl = useAgentConnectionStore((s) => s.agentUrl);
  const apiKey = useAgentConnectionStore((s) => s.apiKey);
  const revokeRelay = useGroundStationStore((s) => s.revokeRelay);
  const { toast } = useToast();
  useClockTick();
  const [confirming, setConfirming] = useState(false);

  const onConfirm = async () => {
    const api = meshApiFromAgent(agentUrl, apiKey);
    if (!api) return;
    const revoked = await revokeRelay(api, relay.mac);
    setConfirming(false);
    // The next relay poll clears the store's error, so the refusal is a toast.
    const message = useGroundStationStore.getState().distributedRx.error;
    if (!revoked && message) toast(message, "error");
  };

  return (
    <div className="flex items-center justify-between gap-3 rounded-md bg-bg-tertiary/50 px-2.5 py-2">
      <div className="flex flex-col">
        <span className="font-mono text-sm text-text-primary">{relay.mac}</span>
        <span className="text-xs text-text-tertiary">
          {t("fragmentCount", { count: relay.fragments ?? "—" })} · {getFreshness(relay.last_seen_ms || null).label}
        </span>
      </div>
      <Button size="sm" variant="danger" onClick={() => setConfirming(true)}>
        {t("revoke")}
      </Button>
      <ConfirmDialog
        open={confirming}
        title={tc("title")}
        message={tc("body")}
        confirmLabel={tc("confirm")}
        typedPhrase={relay.mac}
        variant="danger"
        onConfirm={onConfirm}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}
