"use client";

/**
 * @module command/settings/DisplaySection
 * @description The ground station's local screen: which renderer it brings up
 * at boot, and the HDMI kiosk. The renderer picker is the shared card, which
 * offers only renderers the node reports and confirms the change, because the
 * wrong one leaves the box with no local screen. The running kiosk applies a
 * new resolution and turns itself off; turning it on again needs its service
 * started, which the node's display route does.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { LocalDisplayCard } from "@/components/hardware/LocalDisplayCard";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import type { RelayReach } from "@/lib/nodes/relay-reach";
import { ConfigSelectField, ConfigTextField, ConfigToggleField } from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { useNodeDirectAgent } from "./use-node-direct-agent";
import { webAddressProblem } from "./web-address";

const KIOSK_ENABLED = "ground_station.kiosk.enabled";

export function DisplaySection({ nodeDeviceId, relayReach }: {
  nodeDeviceId: string | null;
  relayReach: RelayReach | null;
}) {
  const t = useTranslations("nodeSettings.display");
  const tNode = useTranslations("nodeSettings");
  const { setValue } = useSettingsForm();
  const direct = useNodeDirectAgent(nodeDeviceId);

  return (
    <CardPairs>
      <LocalDisplayCard nodeDeviceId={nodeDeviceId} relayReach={relayReach} />
      <Card title={t("kioskTitle")} help={t("kioskBlurb")}>
        <ConfigToggleField
          configKey={KIOSK_ENABLED}
          label={t("kioskEnabledLabel")}
          help={t("kioskEnabledHint")}
          write={async (value) => {
            if (value === "true" && direct) {
              await groundStationApiFromAgent(direct.agentUrl, direct.apiKey)?.setDisplay({ kiosk_enabled: true });
            }
            return setValue(KIOSK_ENABLED, value);
          }}
        />
        <ConfigSelectField
          configKey="ground_station.kiosk.resolution"
          label={t("kioskResolutionLabel")}
          help={t("kioskResolutionHint")}
          options={[
            { value: "auto", label: t("kioskResolutionAuto") },
            { value: "720p", label: "720p" },
            { value: "1080p", label: "1080p" },
          ]}
        />
        <ConfigTextField
          stacked
          configKey="ground_station.kiosk.target_url"
          label={t("kioskTargetUrl")}
          help={t("kioskTargetUrlHint")}
          placeholder={t("kioskTargetUrlDefault")}
          validate={(url) => (webAddressProblem(url) ? tNode("webAddressInvalid") : null)}
        />
      </Card>
    </CardPairs>
  );
}
