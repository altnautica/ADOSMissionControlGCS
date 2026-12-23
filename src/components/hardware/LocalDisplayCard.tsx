"use client";

/**
 * @module LocalDisplayCard
 * @description Which renderer a node with its own screen brings up at boot, and
 * the panel it reports: type, touch and calibration. The picker shows the value
 * stored in this node's config, whether or not a panel is bound, so a node set
 * to None can go back to Auto. It renders inside a settings form, which owns
 * the config. "Calibrate touch" asks the panel itself to open its wizard; the
 * operator taps the crosshairs there and the next status report carries the
 * result.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Monitor } from "lucide-react";
import { ConfigSelectField } from "@/components/command/settings/ConfigFields";
import { useSettingsForm } from "@/components/command/settings/SettingsForm";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import type { SelectOption } from "@/components/ui/select";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { getFreshness } from "@/lib/agent/freshness";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";

const RENDERER_KEY = "ground_station.display.type";

export function LocalDisplayCard({ nodeDeviceId }: {
  /** The panel facts and the calibration request are this node's own. */
  nodeDeviceId: string | null;
}) {
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const { write } = useSettingsForm();
  const t = useTranslations("hardware.localDisplay");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();
  const [calibrating, setCalibrating] = useState(false);

  const panel = caps?.display && caps.display.type !== "none" ? caps.display : null;
  // The display service starts on this value, so a renderer that is not wired
  // takes the node's own screen dark at the next start, and that screen is how a
  // node whose network is down is recovered. Only a renderer the node reports
  // can be picked; the others stay in the list and say why not.
  const present: Record<string, boolean> = { hdmi: panel?.type === "hdmi", lcd: panel?.type === "spi-lcd" };
  const option = (value: string): SelectOption => {
    const absent = present[value] === false;
    return {
      value,
      label: t(`override.${value}`),
      disabled: absent,
      description: absent ? t("override.notDetected") : undefined,
    };
  };

  const calibrate = async () => {
    if (!client) return;
    setCalibrating(true);
    try {
      await client.startDisplayCalibration();
      toast(t("calibrateStarted"), "info");
    } catch (err) {
      toast(describeAgentError(err, t("calibrateError")), "error");
    } finally {
      setCalibrating(false);
    }
  };

  const typeLabel = panel?.type === "spi-lcd" ? t("spiLcd") : panel?.type === "hdmi" ? t("hdmi") : panel?.type;
  const theme = caps?.uiTheme;
  return (
    <Card
      className="@container"
      title={t("title")}
      icon={Monitor}
      help={t("overrideNote")}
      bodyClassName="gap-3"
      trailing={
        panel && (
          <>
            <LinkChip tone={panel.hasTouch ? "success" : "muted"}>
              {panel.hasTouch ? t("touchEnabled") : t("touchDisabled")}
            </LinkChip>
            {panel.hasTouch && (
              <Tooltip content={panel.touchCalibrated ? t("calibratedTooltip") : t("uncalibratedTooltip")}>
                <LinkChip tone={panel.touchCalibrated ? "success" : "warning"}>
                  {panel.touchCalibrated ? t("calibrated") : t("uncalibrated")}
                </LinkChip>
              </Tooltip>
            )}
          </>
        )
      }
    >
      <ConfigSelectField
        configKey={RENDERER_KEY}
        label={t("override.label")}
        help={t("override.help")}
        options={["auto", "hdmi", "lcd", "none"].map(option)}
        write={async (next) => {
          if (present[next] === false) throw new AgentWriteRefusal(t("override.blockedAbsent"));
          return write(RENDERER_KEY, next);
        }}
      />

      {panel ? (
        <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
          <StatRow text label={t("typeLabel")} value={typeLabel} />
          {panel.controller && <StatRow label={t("controller")} value={panel.controller} />}
          {panel.resolution && <StatRow label={t("resolution")} value={panel.resolution} />}
          {panel.rotation !== undefined && <StatRow label={t("rotation")} value={`${panel.rotation}°`} />}
          {(theme === "light" || theme === "dark") && (
            <StatRow text label={t("theme")} value={theme === "light" ? t("themeLight") : t("themeDark")} />
          )}
          {panel.lastTouchAt ? (
            <StatRow text label={t("lastTouch")} value={getFreshness(panel.lastTouchAt).label} />
          ) : null}
          {panel.activePage && <StatRow label={t("activePage")} value={panel.activePage} />}
        </div>
      ) : (
        <p className="text-xs text-text-tertiary">{t("notReported")}</p>
      )}

      {panel?.hasTouch && (
        <div className="mt-auto flex justify-end">
          <Button variant="secondary" size="sm" onClick={() => void calibrate()} loading={calibrating} disabled={!client || calibrating}>
            {t("calibrateButton")}
          </Button>
        </div>
      )}
    </Card>
  );
}
