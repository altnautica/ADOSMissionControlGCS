"use client";

/**
 * @module command/settings/VisionPerceptionSection
 * @description What this drone detects: the engine-wide detector model,
 * through the shared picker. Listing, downloading and uploading models need the
 * node's own connection, so a session without one says so.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { ModelPicker } from "@/components/vision/ModelPicker";
import { resolveVisionClient } from "@/lib/vision/resolve-vision-client";
import { useNodeDirectAgent } from "./use-node-direct-agent";

export function VisionPerceptionSection({ droneId, nodeDeviceId }: {
  droneId: string;
  /** The vision client and the model list resolve from this node, never the
   * focused connection. */
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("nodeSettings.perception");
  const agent = useNodeDirectAgent(nodeDeviceId);
  const client = useMemo(
    () => (agent ? resolveVisionClient(agent.agentUrl, agent.apiKey) : null),
    [agent],
  );
  return (
    <Card
      className="h-auto"
      title={t("detectorTitle")}
      help={t("detectorHint")}
      state={client ? "ready" : "empty"}
      emptyText={t("detectorRequiresLan")}
    >
      <ModelPicker droneId={droneId} mode="compact" hideHeaderLabel />
    </Card>
  );
}
