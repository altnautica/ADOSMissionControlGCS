"use client";

/**
 * @module command/PairedRegionOffer
 * @description Asks, right after a node is paired, whether to set the
 * operator's own region on its radio. Shown only when the node says its radio
 * has no region and the operator chose one in setup; nothing is written unless
 * they press the button.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useToast } from "@/components/ui/toast";
import { useArmedOverrideConfirm } from "@/hooks/use-armed-override-confirm";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { useSuggestedRegion } from "@/hooks/use-suggested-region";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { applySetupViaAccess, directClientForNode, resolveConfigAccess } from "@/lib/agent/config-access";
import { regionName } from "@/lib/operating-region";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { useRegionOfferStore } from "@/stores/region-offer-store";

/** How long to wait for the node to describe its radio before dropping the
 * offer, so it never appears long after the pairing it belongs to. */
const OFFER_WINDOW_MS = 30_000;

export function PairedRegionOffer() {
  const t = useTranslations("operatingRegion");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const { withArmedOverride, armedOverrideDialog } = useArmedOverrideConfirm();
  const node = useRegionOfferStore((s) => s.node);
  const clear = useRegionOfferStore((s) => s.clear);
  const region = useSuggestedRegion(node?.deviceId ?? null);
  const [saving, setSaving] = useState(false);
  const showing = node !== null && region !== null;

  useEffect(() => {
    if (!node || showing) return;
    const timer = setTimeout(clear, OFFER_WINDOW_MS);
    return () => clearTimeout(timer);
  }, [node, showing, clear]);

  if (!showing) return null;

  const apply = async () => {
    setSaving(true);
    try {
      const { client, nodeDeviceId } = useAgentConnectionStore.getState();
      const access = resolveConfigAccess(directClientForNode(client, nodeDeviceId, node.deviceId), node.deviceId, null);
      const update = { regulatory: { mode: "region", region } };
      const result = await withArmedOverride((force) =>
        applySetupViaAccess(access, force ? { ...update, force } : update),
      );
      if (!result.overall) {
        throw new AgentWriteRefusal(result.sections?.regulatory?.message || t("applyFailed"));
      }
      useLocalNodesStore.getState().setNodeRegion(node.deviceId, region);
      toast(t("applied"), "success");
      clear();
    } catch (err) {
      toast(describeAgentError(err, t("applyFailed")), "error");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open
      onClose={clear}
      closeBlocked={saving}
      size="sm"
      title={t("offer.title", { name: node.name })}
      footer={
        <>
          <Button variant="ghost" onClick={clear} disabled={saving}>{t("offer.later")}</Button>
          <Button onClick={() => void apply()} loading={saving}>
            {t("offer.set", { region: regionName(region) })}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-2 text-sm text-text-secondary">
        <p>{t("offer.body", { region: regionName(region) })}</p>
        <p className="text-xs text-text-tertiary">{t("offer.changeLater")}</p>
      </div>
      {armedOverrideDialog}
    </Modal>
  );
}
