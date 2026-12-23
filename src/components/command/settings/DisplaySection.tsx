"use client";

/**
 * @module command/settings/DisplaySection
 * @description The ground station's local screen: which renderer it brings up
 * at boot, and the HDMI kiosk. The renderer picker is the shared card, which
 * offers only renderers the node reports and confirms the change, because the
 * wrong one leaves the box with no local screen. The running kiosk applies a
 * new resolution and turns itself off; turning it on again needs its service
 * started, which only the node's own display route does, so without a direct
 * connection it cannot be turned on.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { LocalDisplayCard } from "@/components/hardware/LocalDisplayCard";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { ConfigSelectField, ConfigTextField, ConfigToggleField } from "./ConfigFields";
import { useSettingsForm } from "./SettingsForm";
import { readConfigPath } from "./use-node-config";
import { useNodeDirectAgent } from "./use-node-direct-agent";
import { webAddressProblem } from "./web-address";

const KIOSK_ENABLED = "ground_station.kiosk.enabled";

export function DisplaySection({ nodeDeviceId }: { nodeDeviceId: string | null }) {
  const t = useTranslations("nodeSettings.display");
  const tNode = useTranslations("nodeSettings");
  const { config, write } = useSettingsForm();
  const direct = useNodeDirectAgent(nodeDeviceId);
  const cannotStart = direct === null && readConfigPath(config, KIOSK_ENABLED) === false;

  return (
    <CardPairs>
      <LocalDisplayCard nodeDeviceId={nodeDeviceId} />
      <Card title={t("kioskTitle")} help={t("kioskBlurb")}>
        <ConfigToggleField
          configKey={KIOSK_ENABLED}
          label={t("kioskEnabledLabel")}
          help={t("kioskEnabledHint")}
          locked={cannotStart}
          write={async (value) => {
            if (value === "true") {
              if (!direct) throw new AgentWriteRefusal(t("kioskNeedsDirect"));
              await groundStationApiFromAgent(direct.agentUrl, direct.apiKey)?.setDisplay({ kiosk_enabled: true });
            }
            return write(KIOSK_ENABLED, value);
          }}
        />
        {cannotStart && <p role="status" className="text-xs text-status-warning">{t("kioskNeedsDirect")}</p>}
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
