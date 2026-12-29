"use client";

/**
 * @module hardware/radio/PairingCard
 * @description Local-bind pairing surface for the WFB-ng radio. Renders
 * the paired/unpaired status, the bind progress label, the failover
 * banner, and the pair / repair / unpair action buttons.
 * @license GPL-3.0-only
 */

import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { Button } from "@/components/ui/button";
import { LinkChip } from "./LinkChip";
import { formatDate, formatTime } from "@/lib/utils";
import type {
  LocalBindSession,
  PairStatusResponse,
} from "@/lib/api/ground-station/types";

export interface PairingCardProps {
  /** Last pair-status answer; null while unknown (none yet, or the last
   *  check failed). Unknown never offers a bind. */
  pairStatus: PairStatusResponse | null;
  onRetryPairStatus: () => void;
  bindSession: LocalBindSession | null;
  bindBusy: boolean;
  unpairBusy: boolean;
  onOpenLocalBind: () => void;
  onUnpair: () => void;
}

export function PairingCard({
  pairStatus,
  onRetryPairStatus,
  bindSession,
  bindBusy,
  unpairBusy,
  onOpenLocalBind,
  onUnpair,
}: PairingCardProps) {
  const t = useTranslations("hardware.radio");
  const unknown = pairStatus == null;
  const paired = pairStatus?.paired === true;
  const awaitingDrone = !paired && pairStatus?.awaiting_drone === true;
  const autoArmed =
    !paired && pairStatus?.auto_pair_enabled === true;
  const peer = pairStatus?.paired_with_device_id ?? null;
  const fingerprint = pairStatus?.fingerprint ?? null;
  const pairedAt = pairStatus?.paired_at ?? null;

  // Render the live bind progress when a session is in flight.
  const showProgress =
    bindBusy ||
    (bindSession != null &&
      bindSession.state !== "paired" &&
      bindSession.state !== "failed" &&
      bindSession.state !== "aborted" &&
      bindSession.state !== "idle");

  const progressLabel = (() => {
    if (!bindSession) return t("pairing.progressOpening");
    switch (bindSession.state) {
      case "opening_tunnel":
        return t("pairing.progressOpening");
      case "waiting_peer":
        return t("pairing.progressWaiting");
      case "transferring_keys":
        return t("pairing.progressTransferring");
      case "applying_keys":
        return t("pairing.progressApplying");
      case "restarting_services":
        return t("pairing.progressRestarting");
      default:
        return t("pairing.progressOpening");
    }
  })();

  // Chip-style label that pairs the live bind phase with the elapsed
  // time the agent reports via `phase_age_s`. Only shown for in-flight,
  // non-terminal states; terminal states (paired/failed/aborted/idle)
  // suppress the chip entirely.
  const phaseChipLabel = (() => {
    if (!bindSession) return null;
    const inFlight =
      bindSession.state !== "paired" &&
      bindSession.state !== "failed" &&
      bindSession.state !== "aborted" &&
      bindSession.state !== "idle";
    if (!inFlight) return null;
    const phaseKey: Record<string, string> = {
      opening_tunnel: "pairing.phase.opening_tunnel",
      waiting_peer: "pairing.phase.waiting_peer",
      transferring_keys: "pairing.phase.transferring_keys",
      applying_keys: "pairing.phase.applying_keys",
      restarting_services: "pairing.phase.restarting_services",
    };
    const key = phaseKey[bindSession.state];
    if (!key) return null;
    const label = t(key);
    const ageRaw = bindSession.phase_age_s;
    if (ageRaw == null || !Number.isFinite(ageRaw) || ageRaw < 0) {
      return label;
    }
    const s = Math.floor(ageRaw);
    const elapsed =
      s < 60 ? `(${s}s)` : `(${Math.floor(s / 60)}m ${s % 60}s)`;
    return `${label} ${elapsed}`;
  })();

  // Peer-presence diagnostic line shown beneath the phase chip during
  // the WAITING_PEER window. Tells the operator whether the agent's
  // bind tunnel has heard ANY frame from the peer yet, and how stale
  // the last hit is. Sourced from agent fields backed by the kernel
  // rx_packets counter on the bind TUN device — a stable signal that
  // survives wfb-ng release churn. Hidden when not in waiting_peer.
  const peerDiagnosticsLabel = (() => {
    if (!bindSession) return null;
    if (bindSession.state !== "waiting_peer") return null;
    const ageRaw = bindSession.last_frame_age_s;
    const rssi = bindSession.last_rssi_dbm;
    const haveAge = ageRaw != null && Number.isFinite(ageRaw) && ageRaw >= 0;
    const haveRssi =
      rssi != null && Number.isFinite(rssi);
    if (!haveAge && !haveRssi) {
      // Agent is on the kernel-counter path but has not heard a peer
      // frame yet. Surface "no frames received" so the operator knows
      // diagnostics are wired and the radio is genuinely silent.
      return t("pairing.peerDiagnostics.noFrames");
    }
    const parts: string[] = [];
    if (haveAge) {
      const s = Math.floor(ageRaw as number);
      const elapsed =
        s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`;
      parts.push(t("pairing.peerDiagnostics.lastFrame", { age: elapsed }));
    }
    if (haveRssi) {
      parts.push(t("pairing.peerDiagnostics.rssi", { value: rssi }));
    }
    return parts.join(" · ");
  })();

  // Injection-iface prep warning. The agent stamps `bind_precheck_ok = false`
  // when the WFB injection adapter did not reach verified monitor mode, which
  // means it radiates nothing and the bind will time out. Surfacing the real
  // cause here turns a bare 90s timeout into an actionable message. Suppressed
  // once paired (a stale precheck from a prior attempt must not nag).
  const precheckWarning = (() => {
    if (!bindSession) return null;
    if (bindSession.bind_precheck_ok !== false) return null;
    if (bindSession.state === "paired") return null;
    if (bindSession.bind_precheck_reason === "iface_not_found") {
      return t("pairing.precheck.noAdapter");
    }
    return t("pairing.precheck.notReady", {
      mode: bindSession.injection_mode ?? "unknown",
    });
  })();

  return (
    <Card title={t("pairing.title")}>
      {unknown ? (
        <div className="flex flex-col gap-3">
          <div>
            <LinkChip tone="muted">{t("pairing.statusUnknown")}</LinkChip>
          </div>
          <div className="flex flex-wrap gap-2 pt-1">
            <Button variant="secondary" size="sm" onClick={onRetryPairStatus}>
              {t("pairing.actionRetryStatus")}
            </Button>
          </div>
        </div>
      ) : paired ? (
        <div className="flex flex-col gap-3">
          <div>
            <LinkChip tone="success">{t("pairing.statusPaired", { peer: peer ?? t("pairing.selfDevice") })}</LinkChip>
          </div>
          {(fingerprint || pairedAt) && (
            <div>
              {fingerprint && <StatRow label={t("pairing.fingerprintLabel")} value={fingerprint} />}
              {pairedAt && (
                <StatRow label={t("pairing.pairedAtLabel")} value={`${formatDate(pairedAt)} ${formatTime(pairedAt)}`} />
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="secondary"
              size="sm"
              onClick={onOpenLocalBind}
              disabled={bindBusy || unpairBusy}
            >
              {t("pairing.actionRepair")}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={onUnpair}
              disabled={bindBusy || unpairBusy}
            >
              {t("pairing.actionUnpair")}
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <div>
            <LinkChip tone={awaitingDrone ? "success" : autoArmed ? "muted" : "warning"}>{awaitingDrone
                ? t("pairing.statusAwaitingDrone")
                : autoArmed
                  ? t("pairing.statusAutoArmed")
                  : t("pairing.statusUnpaired")}</LinkChip>
          </div>
          {autoArmed ? (
            <p className="text-xs text-text-secondary">
              {t("pairing.armedDescription")}
            </p>
          ) : null}
          {showProgress ? (
            <p className="font-mono text-xs text-text-secondary">
              {progressLabel}
            </p>
          ) : null}
          {phaseChipLabel ? (
            <div aria-live="polite">
              <LinkChip>{phaseChipLabel}</LinkChip>
            </div>
          ) : null}
          {peerDiagnosticsLabel ? (
            <p
              className="font-mono text-2xs text-text-secondary"
              aria-live="polite"
            >
              {peerDiagnosticsLabel}
            </p>
          ) : null}
          {precheckWarning ? (
            <div
              role="alert"
              aria-live="polite"
              className="flex items-start gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs"
            >
              <AlertTriangle className="size-4 shrink-0 mt-0.5 text-status-warning" />
              <span className="flex-1 text-text-secondary">{precheckWarning}</span>
            </div>
          ) : null}
          <div className="flex flex-wrap gap-2 pt-1">
            <Button
              variant="primary"
              size="sm"
              onClick={onOpenLocalBind}
              disabled={bindBusy || unpairBusy}
            >
              {bindBusy ? progressLabel : t("pairing.actionPairLocal")}
            </Button>
          </div>
          {bindSession?.state === "failed" && bindSession.error ? (
            <p className="text-xs text-status-error">
              {t("pairing.errorAgentError", { message: bindSession.error })}
            </p>
          ) : null}
        </div>
      )}
    </Card>
  );
}
