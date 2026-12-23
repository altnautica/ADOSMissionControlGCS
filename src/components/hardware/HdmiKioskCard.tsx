"use client";

/**
 * @module HdmiKioskCard
 * @description The HDMI kiosk of a node with a wired panel: the page it loads,
 * which waits for Save with the rest of the page, the touch panel's state, and
 * a request that the panel opens its touch-calibration wizard. The crosshairs
 * render on the panel itself, because touch calibration is physical, and the
 * agent reports only whether a request is still queued and whether a fit is
 * stored, so the card shows those two facts and no step progress. Renders
 * beside LocalDisplayCard inside the Display tab's settings form.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { MonitorPlay } from "lucide-react";
import { ConfigTextField } from "@/components/command/settings/ConfigFields";
import { useNodeDirectAgent } from "@/components/command/settings/use-node-direct-agent";
import { webAddressProblem } from "@/components/command/settings/web-address";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import type { TouchCalibrationStatus } from "@/lib/agent/agent-client/setup";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";

const CALIBRATE_POLL_MS = 1000;
/** Stop polling a request nobody acts on, so the loop cannot run forever when
 * the panel never opens the wizard or nobody taps it. */
const CALIBRATE_DEADLINE_MS = 180_000;

export function HdmiKioskCard({ nodeDeviceId }: {
  /** The panel facts and the calibration request are this node's own. */
  nodeDeviceId: string | null;
}) {
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const display = caps?.display;
  // The touch-calibration routes are served only over a direct connection.
  const client = useNodeDirectAgent(nodeDeviceId)?.client ?? null;
  const t = useTranslations("hardware.hdmiKiosk");
  const tNode = useTranslations("nodeSettings");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();

  // `calibrating` holds from the start request until the panel has taken it
  // (and, on an uncalibrated panel, until the first fit lands).
  // `calibratedAtStart` decides whether `calibrated` flipping can mean
  // anything: on a panel that already had a fit it cannot.
  const [calibStatus, setCalibStatus] = useState<TouchCalibrationStatus | null>(null);
  const [calibrating, setCalibrating] = useState(false);
  const [calibratedAtStart, setCalibratedAtStart] = useState(false);

  // Seed the state with what is on disk, so it reads accurately before the
  // operator ever runs the wizard.
  useEffect(() => {
    if (!client) return;
    let cancelled = false;
    client
      .getTouchCalibrationStatus()
      .then((s) => {
        if (!cancelled) setCalibStatus(s);
      })
      .catch(() => {
        /* the status report's own flag stays in place */
      });
    return () => {
      cancelled = true;
    };
  }, [client]);

  // While a request is out, poll: `requested` is true until the display
  // service picks it up. Once it has, a panel that had no fit is done when
  // `calibrated` flips; a panel that already had one cannot report the new fit,
  // so the card hands off to the panel.
  useEffect(() => {
    if (!calibrating || !client) return;
    let cancelled = false;
    const startedAt = Date.now();
    let failures = 0;
    let lastRequested = true;

    const tick = async () => {
      if (cancelled) return;
      try {
        const status = await client.getTouchCalibrationStatus();
        if (cancelled) return;
        failures = 0;
        lastRequested = status.requested;
        setCalibStatus(status);
        if (!status.requested && (status.calibrated || calibratedAtStart)) {
          setCalibrating(false);
          if (calibratedAtStart) toast(t("calibrateHandedOff"), "info");
          else toast(t("calibrateComplete"), "success");
          return;
        }
      } catch {
        if (cancelled) return;
        failures += 1;
        if (failures >= 3) {
          setCalibrating(false);
          toast(t("calibrateLostContact"), "error");
          return;
        }
      }
      if (!cancelled && Date.now() - startedAt > CALIBRATE_DEADLINE_MS) {
        setCalibrating(false);
        if (lastRequested) toast(t("calibrateNotPickedUp"), "warning");
      }
    };

    void tick();
    const timer = setInterval(() => void tick(), CALIBRATE_POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [calibrating, calibratedAtStart, client, t, toast]);

  // The agent's own status first, else the flag its status report carries.
  const isCalibrated = calibStatus?.calibrated ?? display?.touchCalibrated;

  const startCalibration = async () => {
    if (!client) return;
    try {
      await client.startTouchCalibration();
      setCalibratedAtStart(isCalibrated === true);
      setCalibrating(true);
      toast(t("calibrateStarted"), "info");
    } catch (err) {
      toast(describeAgentError(err, t("calibrateError")), "error");
    }
  };

  const touch = display?.hasTouch;
  const touchLabel = touch === true ? t("touchDetected") : touch === false ? t("touchNotDetected") : t("touchUnknown");
  const calibLabel = calibrating
    ? t("calibrating")
    : isCalibrated === true
      ? t("calibrated")
      : isCalibrated === false
        ? t("notCalibrated")
        : t("calibrationUnknown");

  return (
    <Card title={t("title")} icon={MonitorPlay} help={t("description")} bodyClassName="gap-3">
      <ConfigTextField
        stacked
        configKey="ground_station.kiosk.target_url"
        label={t("urlLabel")}
        help={t("urlNote")}
        placeholder={t("urlPlaceholder")}
        validate={(url) => (webAddressProblem(url) ? tNode("webAddressInvalid") : null)}
      />

      <div>
        <StatRow text label={t("touchPanel")} value={touchLabel} />
        <StatRow text label={t("calibration")} value={calibLabel} />
      </div>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
        <span className="min-w-40 flex-1 text-2xs text-text-tertiary">
          {calibrating ? t("calibrateRequested") : t("calibrateHint")}
        </span>
        <Button
          variant="secondary"
          size="sm"
          onClick={() => void startCalibration()}
          disabled={!client || calibrating}
          loading={calibrating}
        >
          {t("calibrateButton")}
        </Button>
      </div>
    </Card>
  );
}
