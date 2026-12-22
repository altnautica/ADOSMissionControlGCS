"use client";

/**
 * @module home/HomeNotices
 * @description What stands between this browser and part of the node, one slim
 * row above the page. Nothing here renders while everything answers.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { GsRepairingBanner } from "@/components/hardware/radio/GsRepairingBanner";
import { openPairNode } from "@/components/shared/link-up/link-up-actions";
import { Button } from "@/components/ui/button";
import { useNodeLastSeen } from "@/hooks/use-node-last-seen";
import { livenessFromTimestamp } from "@/lib/nodes/presence";
import { useReachedViaName } from "@/lib/nodes/reach-provenance";
import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { useUiStore } from "@/stores/ui-store";
import { NodeNotAttachedNotice } from "../overview/NodeNotAttachedNotice";
import { StaleBanner } from "../shared/StaleBanner";
import { VideoRestartBanner } from "../shared/VideoRestartBanner";
import type { HomeContext } from "./types";

export function HomeNotices({ home }: { home: HomeContext }) {
  const { ctx } = home;
  const nodeLive = livenessFromTimestamp(useNodeLastSeen(home.nodeDeviceId)) === "live";
  const reachedViaName = useReachedViaName(ctx.drone.reachedVia);
  if (home.agent) {
    return (
      <>
        <StaleBanner />
        <VideoRestartBanner />
        {home.ground && <GsRepairingBanner />}
      </>
    );
  }
  if (!home.companionKnown) return null;
  // Heard from but not attached here: the node is up, so say this browser is
  // not connected to it rather than that its computer is unreachable.
  if (nodeLive) return <NodeNotAttachedNotice />;
  const reachable = ctx.agentDeviceId !== null || ctx.relayReach !== null;
  // The hop is named as not answering only when the node has no reach at all.
  return <CompanionOfflineNotice reachedViaName={reachable ? undefined : (reachedViaName ?? undefined)} />;
}

/**
 * A companion the node has but this browser cannot reach right now: says so,
 * and offers the two things that recover it.
 */
function CompanionOfflineNotice({ reachedViaName }: { reachedViaName?: string }) {
  const t = useTranslations("dronePanel.companionOffline");
  const setPendingDetailTab = useUiStore((s) => s.setPendingDetailTab);
  return (
    <div
      role="status"
      className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg bg-status-warning/10 px-3 py-2.5"
    >
      <div className="min-w-0 flex-1">
        <h3 className="text-ui font-medium text-status-warning">{t("title")}</h3>
        <p className="text-xs text-text-secondary">
          {reachedViaName ? t("viaHop", { hop: reachedViaName }) : t("body")}
        </p>
      </div>
      <Button size="sm" variant="ghost" onClick={() => setPendingDetailTab("agent")}>
        {t("openAgent")}
      </Button>
      <Button size="sm" variant="secondary" onClick={openPairNode}>
        {t("repair")}
      </Button>
    </div>
  );
}
