"use client";

/**
 * @module HdmiKioskCard
 * @description HDMI cockpit / kiosk configuration for the ground-station
 * Display surface. It surfaces the resolved local-display path and the
 * HDMI + touch status, lets the operator edit the reconciled kiosk target
 * URL (`ground_station.kiosk.target_url`, via the agent config write path),
 * and asks the HDMI panel to open its touch-calibration wizard. The
 * crosshairs render on the panel itself — touch calibration is physical — and
 * the agent reports only whether a request is still queued and whether a fit
 * is stored, so the card shows those two facts and no step progress.
 * Renders beside LocalDisplayCard on the ground-station Display tab.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { MonitorPlay } from "lucide-react";
import { selectDeviceCapabilities, useAgentCapabilitiesStore } from "@/stores/agent-capabilities";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import {
  directClientForNode,
  getConfigViaAccess,
  resolveConfigAccess,
  setConfigValueViaAccess,
} from "@/lib/agent/config-access";
import { configWriteFailure } from "@/lib/agent/config-write";
import { formatErrorMessage } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";
import { useDescribeAgentError } from "@/hooks/use-describe-agent-error";
import { AgentWriteRefusal } from "@/lib/agent/agent-client/transport";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { StatRow } from "@/components/ui/stat";
import type { TouchCalibrationStatus } from "@/lib/agent/agent-client/setup";
import type { RelayReach } from "@/lib/nodes/relay-reach";
import { useStableRelayReach } from "@/hooks/use-stable-relay-reach";

/** Dot-path the kiosk target URL lives at in the agent config. The write goes
 * through the standard `PUT /api/config` path (`setConfigValue`), which coerces
 * the string to the underlying field type at the agent's config boundary. */
const KIOSK_URL_CONFIG_KEY = "ground_station.kiosk.target_url";
const CALIBRATE_POLL_MS = 1000;
/** Stop polling a request nobody acts on, so the loop cannot run forever when
 * the panel never opens the wizard or nobody taps it. */
const CALIBRATE_DEADLINE_MS = 180_000;

/** Read `ground_station.kiosk.target_url` out of the raw agent config blob,
 * degrading to "" for any missing / non-string node. */
function readKioskUrl(config: Record<string, unknown> | null): string {
  if (config === null) return "";
  const gs = config["ground_station"];
  if (gs === null || typeof gs !== "object") return "";
  const kiosk = (gs as Record<string, unknown>)["kiosk"];
  if (kiosk === null || typeof kiosk !== "object") return "";
  const url = (kiosk as Record<string, unknown>)["target_url"];
  return typeof url === "string" ? url : "";
}

export interface HdmiKioskCardProps {
  /** The node this card is rendered for. The kiosk-URL read and write resolve
   * their transport from this id, not from the focused-node connection store:
   * that store lags the render, so an ambient write would re-point a different
   * ground station's kiosk. */
  nodeDeviceId: string | null;
  /** The ground station's relay-proxy reach when this node is reached only
   * over another node's radio; null when it has none. */
  relayReach: RelayReach | null;
}

export function HdmiKioskCard({ nodeDeviceId, relayReach }: HdmiKioskCardProps) {
  const caps = useAgentCapabilitiesStore((s) => selectDeviceCapabilities(s, nodeDeviceId));
  const displayType = caps?.displayType;
  const display = caps?.display;
  const storeClient = useAgentConnectionStore((s) => s.client);
  const attachedDeviceId = useAgentConnectionStore((s) => s.nodeDeviceId);
  const localNodes = useLocalNodesStore((s) => s.nodes);
  const t = useTranslations("hardware.hdmiKiosk");
  const { toast } = useToast();
  const describeAgentError = useDescribeAgentError();

  // The direct client only when it is THIS node's. The touch-calibration
  // routes are direct-only (the server-side config proxy forwards a fixed path
  // map that does not include them), so they need the client itself.
  const nodeClient = directClientForNode(
    storeClient,
    attachedDeviceId,
    nodeDeviceId,
  );
  // The config lane for this node: its own client, else the server-side proxy
  // against its stored LAN pairing, else its ground station's relay-proxy —
  // so the kiosk URL stays editable from a cloud session exactly as the
  // settings pages are.
  const reach = useStableRelayReach(relayReach);
  const access = useMemo(
    () =>
      resolveConfigAccess(nodeClient, nodeDeviceId, reach, { localNodes }),
    [nodeClient, nodeDeviceId, reach, localNodes],
  );

  // Kiosk target URL editor state.
  const [urlValue, setUrlValue] = useState("");
  const [savedUrl, setSavedUrl] = useState("");
  const [urlLoaded, setUrlLoaded] = useState(false);
  const [urlReadError, setUrlReadError] = useState<string | null>(null);
  const [savingUrl, setSavingUrl] = useState(false);

  // Touch-calibration flow state. `calibrating` holds from the start request
  // until the panel has taken it (and, on an uncalibrated panel, until the
  // first fit lands). `calibratedAtStart` decides whether `calibrated` flipping
  // can mean anything: on a panel that already had a fit it cannot.
  const [calibStatus, setCalibStatus] = useState<TouchCalibrationStatus | null>(
    null,
  );
  const [calibrating, setCalibrating] = useState(false);
  const [calibratedAtStart, setCalibratedAtStart] = useState(false);

  // Load the persisted kiosk URL once (config changes are infrequent and we
  // re-read after a save to reflect the reconciled value).
  const refreshUrl = useCallback(async () => {
    if (access.mode === "none") return;
    try {
      const config = await getConfigViaAccess(access);
      const url = readKioskUrl(config);
      setSavedUrl(url);
      setUrlValue(url);
      setUrlLoaded(true);
      setUrlReadError(null);
    } catch (err) {
      // A blank field would read as "no page set", so it stays locked until read.
      setUrlReadError(formatErrorMessage(err));
    }
  }, [access]);

  useEffect(() => {
    void refreshUrl();
  }, [refreshUrl]);

  // Seed the calibration pill with the on-disk state so it reads accurately
  // before the operator ever runs the wizard.
  useEffect(() => {
    if (!nodeClient) return;
    let cancelled = false;
    nodeClient
      .getTouchCalibrationStatus()
      .then((s) => {
        if (!cancelled) setCalibStatus(s);
      })
      .catch(() => {
        /* leave the pill on its heartbeat fallback */
      });
    return () => {
      cancelled = true;
    };
  }, [nodeClient]);

  // While a request is out, poll: `requested` is true until the display
  // service picks it up. Once it has, a panel that had no fit is done when
  // `calibrated` flips; a panel that already had one cannot report the new fit,
  // so the card hands off to the panel.
  useEffect(() => {
    if (!calibrating || !nodeClient) return;
    let cancelled = false;
    const startedAt = Date.now();
    let failures = 0;
    let lastRequested = true;

    const tick = async () => {
      if (cancelled) return;
      try {
        const status = await nodeClient.getTouchCalibrationStatus();
        if (cancelled) return;
        failures = 0;
        lastRequested = status.requested;
        setCalibStatus(status);
        if (!status.requested) {
          if (status.calibrated && !calibratedAtStart) {
            setCalibrating(false);
            toast(t("calibrateComplete"), "success");
            return;
          }
          if (calibratedAtStart) {
            setCalibrating(false);
            toast(t("calibrateHandedOff"), "info");
            return;
          }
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
  }, [calibrating, calibratedAtStart, nodeClient, t, toast]);

  if (!caps?.loaded) return null;

  const dirty = urlLoaded && urlValue !== savedUrl;
  // Calibration state: prefer the agent's status, fall back to the heartbeat flag.
  const isCalibrated =
    calibStatus?.calibrated ?? display?.touchCalibrated ?? undefined;

  const onSaveUrl = async () => {
    if (access.mode === "none" || savingUrl) return;
    const next = urlValue.trim();
    setSavingUrl(true);
    try {
      const res = await setConfigValueViaAccess(
        access,
        KIOSK_URL_CONFIG_KEY,
        next,
      );
      // Both halves of the agent's 200-means-nothing contract: a rejected
      // value, and one taken in RAM the agent could not write to disk. The
      // kiosk service reads this key at boot, so a RAM-only write is a target
      // that silently reverts at the next start.
      const failure = configWriteFailure(res);
      if (failure) throw new AgentWriteRefusal(failure);
      toast(t("urlSaved"), "success");
      // Re-read so the field reflects the reconciled value the agent stored.
      await refreshUrl();
    } catch (err) {
      toast(describeAgentError(err, t("urlError")), "error");
    } finally {
      setSavingUrl(false);
    }
  };

  const onStartCalibrate = async () => {
    if (!nodeClient || calibrating) return;
    try {
      await nodeClient.startTouchCalibration();
      setCalibratedAtStart(isCalibrated === true);
      setCalibrating(true);
      toast(t("calibrateStarted"), "info");
    } catch (err) {
      toast(describeAgentError(err, t("calibrateError")), "error");
    }
  };

  // Resolved local-display path pill.
  const pathLabel = (() => {
    switch (displayType) {
      case "hdmi":
        return t("pathHdmi");
      case "lcd":
        return t("pathLcd");
      case "none":
        return t("pathNone");
      case "auto":
        return t("pathAuto");
      default:
        return t("pathUnknown");
    }
  })();
  // Touch-panel presence, sourced from the enumerated display peripheral.
  const touchLabel =
    display?.hasTouch === true
      ? t("touchDetected")
      : display?.hasTouch === false
        ? t("touchNotDetected")
        : t("touchUnknown");

  const calibLabel = calibrating
    ? t("calibrating")
    : isCalibrated === true
      ? t("calibrated")
      : isCalibrated === false
        ? t("notCalibrated")
        : t("calibrationUnknown");

  return (
    <Card
      title={t("title")}
      icon={MonitorPlay}
      help={
        <>
          <p>{t("description")}</p>
          <p className="mt-1.5">{t("urlNote")}</p>
        </>
      }
      bodyClassName="gap-3"
    >
      <div className="flex items-end gap-2">
        <div className="min-w-0 flex-1">
          <Input
            label={t("urlLabel")}
            value={urlValue}
            placeholder={t("urlPlaceholder")}
            disabled={access.mode === "none" || !urlLoaded || savingUrl}
            onChange={(e) => setUrlValue(e.target.value)}
          />
        </div>
        <Button
          variant="secondary"
          onClick={() => void onSaveUrl()}
          disabled={access.mode === "none" || !dirty || savingUrl}
          loading={savingUrl}
        >
          {t("urlSave")}
        </Button>
      </div>
      {urlReadError !== null && (
        <div role="alert" className="flex items-center justify-between gap-2 text-2xs text-status-error">
          <span>{t("urlReadError", { reason: urlReadError })}</span>
          <Button variant="ghost" size="sm" onClick={() => void refreshUrl()}>{t("urlRetry")}</Button>
        </div>
      )}

      <div>
        <StatRow text label={t("displayPath")} value={pathLabel} />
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
          onClick={() => void onStartCalibrate()}
          disabled={!nodeClient || calibrating}
          loading={calibrating}
        >
          {t("calibrateButton")}
        </Button>
      </div>
    </Card>
  );
}
