"use client";

/**
 * @module LocalDisplayCard
 * @description Renders the SPI LCD attached to the ground-station
 * companion board (e.g. Waveshare 3.5" RPi LCD on Cubie A7Z or Rock 5C)
 * plus the effective-primary-path picker. The peripheral-status block
 * stays gated on a bound LCD; the picker shows on every ground-station
 * agent so the operator can swap between HDMI / LCD / none / auto-detect
 * without an SPI panel being present. Touch calibration status, theme,
 * last-touch age, and active page stay under the bound-LCD gate. The
 * "Calibrate touch" button requests the on-device calibration wizard;
 * the operator taps the crosshairs on the panel itself, and the status
 * pill reflects the result from the next heartbeat.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Monitor } from "lucide-react";
import { useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import {
  directClientForNode,
  resolveConfigAccess,
  setConfigValueViaAccess,
} from "@/lib/agent/config-access";
import { configWriteFailure } from "@/lib/agent/config-write";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { Tooltip } from "@/components/ui/tooltip";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Select, type SelectOption } from "@/components/ui/select";
import { StatRow } from "@/components/ui/stat";
import { LinkChip } from "@/components/hardware/radio/LinkChip";
import type { RelayReach } from "@/lib/nodes/relay-reach";

/** Format an absolute epoch ms into a short relative string. */
function formatLastTouch(ts: number | undefined): string | null {
  if (!ts) return null;
  const secs = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (secs < 60) return `${secs} s`;
  const mins = Math.floor(secs / 60);
  if (mins < 60) return `${mins} m`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs} h`;
  const days = Math.floor(hrs / 24);
  return `${days} d`;
}

export interface LocalDisplayCardProps {
  /** The node this card is rendered for. The renderer override is a config
   * WRITE, so its transport resolves from this id — the attached client serves
   * the FOCUSED node and focus lags the render, so an ambient write can retire
   * the display on a different box. */
  nodeDeviceId: string | null;
  /** The ground station's relay-proxy reach when this node is reached only
   * over another node's radio; null when it has none. */
  relayReach: RelayReach | null;
}

export function LocalDisplayCard({ nodeDeviceId, relayReach }: LocalDisplayCardProps) {
  const display = useAgentCapabilitiesStore((s) => s.display);
  const displayType = useAgentCapabilitiesStore((s) => s.displayType);
  const uiTheme = useAgentCapabilitiesStore((s) => s.uiTheme);
  const loaded = useAgentCapabilitiesStore((s) => s.loaded);
  const storeClient = useAgentConnectionStore((s) => s.client);
  const attachedDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const localNodes = useLocalNodesStore((s) => s.nodes);
  const t = useTranslations("hardware.localDisplay");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();

  // The direct client ONLY when it is this node's. `startDisplayCalibration`
  // is a direct-only endpoint (the server-side config proxy forwards a fixed
  // path map that does not include it), so it needs the client itself;
  // calibrating a different box's panel is the same class of mistake as
  // writing its config.
  const nodeClient = directClientForNode(
    storeClient,
    attachedDeviceId,
    nodeDeviceId,
  );
  // This node's own config lane: its direct client when the attached one
  // serves it, else the server-side proxy against its stored LAN pairing,
  // else its ground station's relay-proxy.
  const access = resolveConfigAccess(nodeClient, nodeDeviceId, relayReach, { localNodes });

  const [calibrating, setCalibrating] = useState(false);
  // The override picker holds an operator-pending selection until the
  // PUT /config round-trip lands. While `pending` is non-null we render
  // it as the picker's value; once the agent echoes a new resolved
  // displayType (or the request fails), we clear `pending` so the picker
  // tracks the agent again.
  const [pendingOverride, setPendingOverride] = useState<string | null>(null);
  const [overrideSaving, setOverrideSaving] = useState(false);
  // The renderer the operator picked and has not yet confirmed. The write is
  // boot-critical, so nothing reaches the agent until this is acknowledged.
  const [confirmTarget, setConfirmTarget] = useState<string | null>(null);

  // Clear the pending selection once the agent's reported displayType
  // matches it. For "auto" we wait for the resolved value the agent
  // probes; the next agent-side displayType ("hdmi" | "lcd" | "none")
  // is the confirmation. For a concrete pick the agent should echo the
  // same string back.
  useEffect(() => {
    if (pendingOverride == null) return;
    if (!displayType) return;
    if (pendingOverride === "auto") {
      // Any concrete resolution clears the pending "auto" selection.
      if (
        displayType === "hdmi" ||
        displayType === "lcd" ||
        displayType === "none"
      ) {
        setPendingOverride(null);
      }
      return;
    }
    if (displayType === pendingOverride) {
      setPendingOverride(null);
    }
  }, [displayType, pendingOverride]);

  if (!loaded) return <Card title={t("title")} icon={Monitor} state="loading" />;

  // No agent transport sends `displayType` today (the cloud heartbeat leaves
  // it unset), so without a bound display there is nothing to pick from.
  const hasBoundDisplay =
    display !== undefined && display.type !== "none";
  const hasDisplayTypeField = displayType !== undefined && displayType !== null;
  if (!hasBoundDisplay && !hasDisplayTypeField) {
    return <Card title={t("title")} icon={Monitor} state="empty" emptyText={t("notReported")} />;
  }

  // Resolve the picker's current value. Operator selection wins; if no
  // selection is pending we mirror the agent's resolved value (or fall
  // back to "auto" when the agent hasn't reported yet).
  const overrideValue: string =
    pendingOverride ?? (displayType && displayType !== null ? displayType : "auto");

  // PRESENCE DETECTION. `ground_station.display.type` is boot-critical: the
  // display service gates its early startup on it, so selecting a renderer
  // that is not wired takes the on-box UI dark at the next start — and the
  // box's local UI is how an operator recovers a node whose network is down,
  // so the recovery path for this mistake is the very thing the mistake
  // removes. A renderer is offerable only when the node REPORTS it: either as
  // the bound peripheral, or as the value the agent itself resolved under
  // auto-detect (which means it found one).
  const lcdPresent = display?.type === "spi-lcd" || displayType === "lcd";
  const hdmiPresent = display?.type === "hdmi" || displayType === "hdmi";

  const overrideOptions: SelectOption[] = [
    { value: "auto", label: t("override.auto") },
    {
      value: "hdmi",
      label: t("override.hdmi"),
      disabled: !hdmiPresent,
      // Kept visible-but-disabled rather than hidden: an operator who cannot
      // find the option they expect needs to be told the renderer was not
      // detected, not left guessing where it went.
      description: hdmiPresent ? undefined : t("override.notDetected"),
    },
    {
      value: "lcd",
      label: t("override.lcd"),
      disabled: !lcdPresent,
      description: lcdPresent ? undefined : t("override.notDetected"),
    },
    { value: "none", label: t("override.none") },
  ];

  /** The operator-facing name of a renderer value, for the confirmation copy. */
  const rendererLabel = (value: string): string => {
    switch (value) {
      case "hdmi":
        return t("override.hdmi");
      case "lcd":
        return t("override.lcd");
      case "none":
        return t("override.none");
      case "auto":
        return t("override.auto");
      default:
        return value;
    }
  };

  const effectiveLabel = (() => {
    if (!hasDisplayTypeField) return t("effectiveUnknown");
    switch (displayType) {
      case "hdmi":
        return t("override.hdmi");
      case "lcd":
        return t("override.lcd");
      case "none":
        return t("override.none");
      case "auto":
        return t("effectiveAutoDetecting");
      default:
        return t("effectiveUnknown");
    }
  })();

  /** Commit the renderer override. Only reached past the presence gate and,
   * for anything other than the agent's own resolved value, past the
   * confirmation. */
  const commitOverride = async (next: string) => {
    if (access.mode === "none" || overrideSaving) return;
    setPendingOverride(next);
    setOverrideSaving(true);
    try {
      const res = await setConfigValueViaAccess(
        access,
        "ground_station.display.type",
        next,
      );
      // Both halves of the agent's 200-means-nothing contract: a rejected
      // value, and a value taken in RAM the agent could not write to disk.
      // The display service reads this key at boot, so a RAM-only write is a
      // renderer choice that silently reverts at the next start.
      const failure = configWriteFailure(res);
      if (failure) throw new AgentWriteRefusal(failure);
      toast(t("overrideSaved"), "info");
    } catch (err) {
      toast(describeAgentError(err, t("overrideError")), "error");
      // Clear the pending selection so the picker snaps back to the
      // agent-reported value on the next render.
      setPendingOverride(null);
    } finally {
      setOverrideSaving(false);
    }
  };

  const onOverrideChange = (next: string) => {
    if (access.mode === "none" || overrideSaving) return;
    if (next === overrideValue) return;
    // Fail closed on a renderer the node does not report. The Select already
    // refuses a disabled option; this is the backstop, because the write is
    // boot-critical and a UI-only gate is not a gate.
    if ((next === "hdmi" && !hdmiPresent) || (next === "lcd" && !lcdPresent)) {
      toast(t("override.blockedAbsent"), "error");
      return;
    }
    // Anything that is not the agent's own resolved value changes which
    // renderer the box brings up at boot, so it goes behind an explicit
    // confirmation naming the consequence. Re-selecting the resolved value is
    // a no-op-shaped write and needs no ceremony.
    if (next !== displayType) {
      setConfirmTarget(next);
      return;
    }
    void commitOverride(next);
  };

  // Local helpers below are only meaningful when a peripheral is bound.
  const typeLabel = !hasBoundDisplay
    ? ""
    : display!.type === "spi-lcd"
      ? t("spiLcd")
      : display!.type === "hdmi"
        ? t("hdmi")
        : display!.type;

  const lastTouchStr = hasBoundDisplay
    ? formatLastTouch(display!.lastTouchAt)
    : null;

  const touchChips = hasBoundDisplay && (
    <>
      <LinkChip tone={display!.hasTouch ? "success" : "muted"}>
        {display!.hasTouch ? t("touchEnabled") : t("touchDisabled")}
      </LinkChip>
      {display!.hasTouch && (
        <Tooltip content={display!.touchCalibrated ? t("calibratedTooltip") : t("uncalibratedTooltip")}>
          <LinkChip tone={display!.touchCalibrated ? "success" : "warning"}>
            {display!.touchCalibrated ? t("calibrated") : t("uncalibrated")}
          </LinkChip>
        </Tooltip>
      )}
    </>
  );

  const onCalibrate = async () => {
    if (!nodeClient || calibrating) return;
    setCalibrating(true);
    try {
      await nodeClient.startDisplayCalibration();
      toast(t("calibrateStarted"), "info");
    } catch (err) {
      toast(describeAgentError(err, t("calibrateError")), "error");
    } finally {
      setCalibrating(false);
    }
  };

  return (
    <Card className="@container" title={t("title")} icon={Monitor} help={t("overrideNote")} trailing={touchChips} bodyClassName="gap-3">
      {/* The path picker shows even when no panel is bound, so the operator can
          swap between HDMI, LCD, none and auto-detect. The agent echoes the new
          value in its next heartbeat as `displayType`. */}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="text-2xs text-text-tertiary">{t("effectivePrimary")}</div>
          <div className="text-ui text-text-primary">{effectiveLabel}</div>
        </div>
        <div className="min-w-[180px]">
          <Select
            label={t("override.label")}
            options={overrideOptions}
            value={overrideValue}
            onChange={onOverrideChange}
            disabled={access.mode === "none" || overrideSaving}
          />
        </div>
      </div>

      {hasBoundDisplay && (
        <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
          <StatRow text label={t("typeLabel")} value={typeLabel} />
          {display!.controller && <StatRow label={t("controller")} value={display!.controller} />}
          {display!.resolution && <StatRow label={t("resolution")} value={display!.resolution} />}
          {display!.rotation !== undefined && <StatRow label={t("rotation")} value={`${display!.rotation}°`} />}
          {(uiTheme === "light" || uiTheme === "dark") && (
            <StatRow text label={t("theme")} value={uiTheme === "light" ? t("themeLight") : t("themeDark")} />
          )}
          {lastTouchStr && (
            <StatRow text label={t("lastTouch")} value={t("lastTouchAgo", { value: lastTouchStr })} />
          )}
          {display!.activePage && <StatRow label={t("activePage")} value={display!.activePage} />}
        </div>
      )}

      {hasBoundDisplay && display!.hasTouch && (
        <div className="mt-auto flex justify-end">
          <Button variant="secondary" size="sm" onClick={onCalibrate} disabled={!nodeClient || calibrating}>
            {t("calibrateButton")}
          </Button>
        </div>
      )}

      <ConfirmDialog
        open={confirmTarget !== null}
        variant="danger"
        title={t("override.confirmTitle")}
        message={t("override.confirmBody", {
          renderer: confirmTarget ? rendererLabel(confirmTarget) : "",
        })}
        confirmLabel={t("override.confirmAction")}
        onCancel={() => setConfirmTarget(null)}
        onConfirm={() => {
          const next = confirmTarget;
          setConfirmTarget(null);
          if (next) void commitOverride(next);
        }}
      />
    </Card>
  );
}
