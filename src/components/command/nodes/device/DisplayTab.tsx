"use client";

/**
 * @module DisplayTab
 * @description Command-tab home for the LCD-related cards: status,
 * live preview, remote control, theme toggle, touch calibration,
 * camera switch, recording monitor. Calibration is captured on the
 * device panel itself (the operator taps the crosshairs shown on the
 * LCD); the live preview mirrors it and the status pill reflects the
 * result. Shared by every node with a local display (ground station, Visor).
 * The renderer and the kiosk page are config keys, so the tab reads this node's
 * config and saves through the change bar.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { LocalDisplayCard } from "@/components/hardware/LocalDisplayCard";
import { HdmiKioskCard } from "@/components/hardware/HdmiKioskCard";
import { LinkUpPlaceholder } from "@/components/shared/link-up/LinkUpPlaceholder";
import { LcdPagePreview } from "@/components/hardware/LcdPagePreview";
import { LcdRemoteControl } from "@/components/hardware/LcdRemoteControl";
import { LcdThemeToggle } from "@/components/hardware/LcdThemeToggle";
import { LcdCameraSwitch } from "@/components/hardware/LcdCameraSwitch";
import { LcdRecordingMonitor } from "@/components/hardware/LcdRecordingMonitor";
import { useNodeConfig } from "@/components/command/settings/use-node-config";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { CardPairs } from "../CardPairs";
import { GsPage } from "../ground-station/GsPage";

export interface DisplayTabProps {
  /** The node this tab is rendered for: its reads and writes go to this node,
   * never the previously focused one. */
  nodeDeviceId: string | null;
}

export function DisplayTab({ nodeDeviceId }: DisplayTabProps) {
  const t = useTranslations("hardware.displayPage");
  // This node's own connection, never the focused one: every card below reads
  // or commands the box behind it.
  const direct = useNodeDirectAgent(nodeDeviceId);
  const node = useNodeConfig(nodeDeviceId);

  return (
    <GsPage id="display" nodeDeviceId={nodeDeviceId} node={node} title={t("title")} help={t("description")}>
      {direct === null ? (
        <LinkUpPlaceholder variant="loading" />
      ) : (
        <CardPairs>
          <LocalDisplayCard nodeDeviceId={nodeDeviceId} />
          <LcdPagePreview nodeDeviceId={nodeDeviceId} />
          <LcdRemoteControl nodeDeviceId={nodeDeviceId} />
          <LcdThemeToggle nodeDeviceId={nodeDeviceId} />
          <HdmiKioskCard nodeDeviceId={nodeDeviceId} />
          <LcdCameraSwitch nodeDeviceId={nodeDeviceId} />
          <LcdRecordingMonitor nodeDeviceId={nodeDeviceId} />
        </CardPairs>
      )}
    </GsPage>
  );
}
