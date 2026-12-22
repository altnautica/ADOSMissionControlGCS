"use client";

/**
 * @module command/settings/CellularSection
 * @description The ground station's cellular uplink: the modem it found, the
 * connection and data use, and the APN, data cap and on/off. Every write
 * answers with the modem view over the saved config, so showing that answer is
 * the read-back. The manager's "no modem" sentinels and usage the tracker has
 * not reported read as unknown, never as facts.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { groundStationApiFromAgent } from "@/lib/api/ground-station-api";
import type { ModemDetailStatus, ModemView } from "@/lib/api/ground-station/types";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Meter } from "@/components/ui/meter";
import { SettingSwitch } from "@/components/ui/setting-row";
import { StatRow } from "@/components/ui/stat";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { DraftInput } from "./ConfigFields";
import { InfoNote, PollFailureNote } from "./Section";
import { useSettingsForm } from "./SettingsForm";
import { useNodeDirectAgent } from "./use-node-direct-agent";

const POLL_MS = 10000;

/** Format the configured data cap (MB) as a GB input string. */
export function capMbToGbString(capMb: number | null | undefined): string {
  if (typeof capMb !== "number" || !Number.isFinite(capMb) || capMb <= 0)
    return "";
  return String(Math.round((capMb / 1024) * 100) / 100);
}

/** Parse an operator-typed data-cap value in GB. Returns the number (0 clears
 * the cap) or null when the input is not a non-negative finite number. */
export function parseCapGb(raw: string): number | null {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return null;
  const n = Number(trimmed);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export function CellularSection({ nodeDeviceId }: {
  /** The node this page is rendered for; live reads and writes go only to a
   * connection attached to it. */
  nodeDeviceId: string | null;
}) {
  const t = useTranslations("nodeSettings");
  const tRisk = useTranslations("hardware.connectionRisk");
  const { readOnly, apply } = useSettingsForm();
  const [confirmDisableOpen, setConfirmDisableOpen] = useState(false);
  const agent = useNodeDirectAgent(nodeDeviceId);

  const api = useMemo(
    () => (agent ? groundStationApiFromAgent(agent.agentUrl, agent.apiKey) : null),
    [agent],
  );
  // Answers belong to the client they were requested on; a poll or write
  // reply from the previously attached node that lands after a switch is
  // dropped.
  const apiRef = useRef(api);
  useEffect(() => {
    apiRef.current = api;
  }, [api]);

  const [modem, setModem] = useState<ModemView | null>(null);
  /** Wall-clock ms of the last modem view that landed (poll or write). */
  const [fetchedAt, setFetchedAt] = useState<number | null>(null);
  const [detail, setDetail] = useState<ModemDetailStatus | null>(null);
  const [loadFailed, setLoadFailed] = useState(false);
  const [togglePending, setTogglePending] = useState(false);

  const refresh = useCallback(async () => {
    if (!api) return;
    try {
      const view = await api.getModem();
      if (apiRef.current !== api) return;
      setModem(view);
      setFetchedAt(Date.now());
      setLoadFailed(false);
    } catch {
      if (apiRef.current !== api) return;
      setLoadFailed(true);
    }
    try {
      const next = await api.getModemDetail();
      if (apiRef.current !== api) return;
      setDetail(next);
    } catch {
      if (apiRef.current !== api) return;
      setDetail(null);
    }
  }, [api]);

  useEffect(() => {
    // A new client (or none) starts from nothing: the previous node's modem
    // view never renders under this node's name while the first poll runs.
    setModem(null);
    setFetchedAt(null);
    setDetail(null);
    setLoadFailed(false);
    if (!api) return;
    let cancelled = false;
    const tick = () => {
      if (!cancelled) void refresh();
    };
    tick();
    const timer = setInterval(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [api, refresh]);

  /** Write a modem-config change; the agent's response is the modem view
   * over the freshly-persisted config, so rendering it IS the read-back. */
  const writeModem = useCallback(
    async (update: { apn?: string; cap_gb?: number; enabled?: boolean }) => {
      if (!api) throw new Error(t("network.liveRequiresLan"));
      const view = await api.setModem(update);
      if (apiRef.current !== api) return;
      setModem(view);
      setFetchedAt(Date.now());
    },
    [api, t],
  );

  const setEnabled = async (enabled: boolean) => {
    setTogglePending(true);
    await apply(() => writeModem({ enabled }));
    setTogglePending(false);
  };

  // ---- presence + facts (unknown renders unknown, sentinels excluded) -----

  const presence = (() => {
    if (!detail) return t("cellular.presenceUnknown");
    if (detail.present === true) return t("cellular.presenceDetected");
    switch (detail.reason) {
      case "no_modem":
        return t("cellular.presenceNone");
      case "modemmanager_not_installed":
        return t("cellular.presenceNoManager");
      default:
        // `not_probed` and any reason this build does not know: the agent
        // did not look, so nothing is claimed either way.
        return t("cellular.presenceUnknown");
    }
  })();

  const stateText =
    typeof modem?.state === "string" && modem.state.length > 0 ? modem.state : null;
  const operator =
    typeof modem?.operator === "string" && modem.operator.length > 0
      ? modem.operator
      : null;
  const technology =
    typeof modem?.technology === "string" &&
    modem.technology.length > 0 &&
    modem.technology !== "unknown"
      ? modem.technology
      : null;
  const signalQuality =
    typeof modem?.signal_quality === "number" && modem.signal_quality >= 0
      ? modem.signal_quality
      : null;
  const capMb = typeof modem?.cap_mb === "number" ? modem.cap_mb : null;
  const usedMb =
    typeof modem?.data_used_mb === "number" ? modem.data_used_mb : null;
  const percent = typeof modem?.percent === "number" ? modem.percent : null;

  const hasCap = capMb !== null && capMb > 0;

  if (!api) return <InfoNote>{t("network.liveRequiresLan")}</InfoNote>;

  return (
    <>
      <PollFailureNote failed={loadFailed} fetchedAt={modem ? fetchedAt : null} message={t("cellular.loadFailed")} />
      <CardPairs>
        <Card title={t("cellular.connectionTitle")} state={modem || loadFailed ? "ready" : "loading"} bodyClassName="gap-2">
          <div>
            <StatRow text label={t("cellular.presenceLabel")} value={presence} />
            <StatRow text label={t("cellular.stateLabel")} value={stateText} />
            <StatRow text label={t("cellular.operatorLabel")} value={operator} />
            <StatRow text label={t("cellular.technologyLabel")} value={technology} />
            <StatRow label={t("cellular.signalLabel")} value={signalQuality} unit="%" />
            <StatRow label={t("cellular.ipLabel")} value={modem?.ip} />
          </div>
          {/* Usage the tracker has not published is unknown: a modem near its
              cap would otherwise read empty. */}
          {hasCap ? (
            <Meter
              label={t("cellular.usageTitle")}
              value={usedMb === null ? null : (percent ?? (usedMb / capMb) * 100)}
              detail={usedMb === null ? t("cellular.usageNotReported") : t("cellular.usedMbOfCap", { used: usedMb, cap: capMb })}
            />
          ) : modem && (
            <p className="text-2xs text-text-tertiary">{t("cellular.noCap")}</p>
          )}
        </Card>
        {modem && (
          <Card title={t("cellular.settingsTitle")}>
            <SettingSwitch
              label={t("cellular.enabledLabel")}
              help={t("cellular.enabledHint")}
              checked={modem.enabled === true}
              onChange={(on) => (on ? void setEnabled(true) : setConfirmDisableOpen(true))}
              disabled={readOnly || togglePending}
            />
            <DraftInput
              id="modem.apn"
              label={t("cellular.apnLabel")}
              help={t("cellular.apnHint")}
              placeholder={t("cellular.apnPlaceholder")}
              current={typeof modem.apn === "string" ? modem.apn : ""}
              write={(apn) => writeModem({ apn })}
            />
            <DraftInput
              numeric
              id="modem.cap"
              label={t("cellular.capLabel")}
              help={t("cellular.capHint")}
              placeholder="0"
              current={capMbToGbString(capMb)}
              validate={(v) => (parseCapGb(v) === null ? t("cellular.capInvalid") : null)}
              write={(v) => writeModem({ cap_gb: parseCapGb(v) ?? 0 })}
            />
          </Card>
        )}
      </CardPairs>
      <ConfirmDialog
        open={confirmDisableOpen}
        variant="danger"
        title={tRisk("modemDisableTitle")}
        message={tRisk("modemDisableMessage")}
        confirmLabel={tRisk("modemDisableConfirm")}
        onCancel={() => setConfirmDisableOpen(false)}
        onConfirm={() => {
          setConfirmDisableOpen(false);
          void setEnabled(false);
        }}
      />
    </>
  );
}
