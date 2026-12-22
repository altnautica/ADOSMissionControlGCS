"use client";

/**
 * @module fc/security/signing/SigningEnabledSection
 * @description This browser holds a key: which one, and rotating, exporting
 * or giving it up. When the flight controller's state is unknown (an
 * interrupted enrollment or an unacknowledged disable) it asks the operator to
 * settle it instead of claiming either outcome.
 * @license GPL-3.0-only
 */

import type { ReactNode } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle, KeyRound, Lock, RotateCw, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import type { DroneSigningState } from "@/stores/signing-store";
import { KeyAgeNudge } from "../KeyAgeNudge";
import { SigningError } from "./SigningError";

export interface SigningEnabledSectionProps {
  droneId: string;
  state: DroneSigningState;
  busy: boolean;
  error: string | null;
  onRotate: () => void;
  onDisable: () => void;
  onSettleNewKey: (fcHolds: "new" | "previous") => void;
  onSettleDisable: (signingOff: boolean) => void;
  onExport: () => void;
  /** What the last enrollment said about the node keeping the key; null when
   * no enrollment ran in this session. */
  nodeHoldsKey: boolean | null;
}

/** A state only the operator can settle. */
function Settle({ title, body, children }: { title: string; body: string; children: ReactNode }) {
  return (
    <div role="alert" className="my-2 flex flex-col gap-2 rounded-md bg-status-warning/10 p-3">
      <p className="flex items-center gap-2 text-ui font-medium text-status-warning">
        <AlertTriangle size={14} className="shrink-0" aria-hidden />
        {title}
      </p>
      <p className="text-xs text-text-secondary">{body}</p>
      <div className="flex flex-wrap gap-2">{children}</div>
    </div>
  );
}

export function SigningEnabledSection({
  droneId, state, busy, error, onRotate, onDisable, onSettleNewKey, onSettleDisable, onExport, nodeHoldsKey,
}: SigningEnabledSectionProps) {
  const t = useTranslations("fcSigning");
  const tr = useTranslations("fcPanels.signingEnabledSection");
  const settling = state.enrollmentState === "unconfirmed" || state.enrollmentState === "disable_unconfirmed";
  return (
    <Card title={tr("signingEnabled")} icon={Lock} help={tr("withAKeyInIts")} className="h-auto">
      <KeyAgeNudge droneId={droneId} enrolledAt={state.enrolledAt} onRotate={onRotate} busy={busy || settling} />
      <StatRow label={tr("keyFingerprint")} value={state.keyId} />
      <StatRow text label={tr("enrolled")} value={state.enrolledAt && new Date(state.enrolledAt).toLocaleString()} />
      {nodeHoldsKey !== null && <StatRow text label={t("nodeSigns")} value={nodeHoldsKey ? t("yes") : t("no")} />}
      {state.enrollmentState === "unconfirmed" && (
        <Settle title={tr("theFlightControllerMayHold")} body={t("settleBody", { current: state.keyId ?? "—", previous: state.previousKeyId ?? "—" })}>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => onSettleNewKey("new")}>{tr("itHasTheNewKey")}</Button>
          <Button variant="secondary" size="sm" disabled={busy || !state.previousKeyId} onClick={() => onSettleNewKey("previous")}>{tr("itKeptThePreviousKey")}</Button>
        </Settle>
      )}
      {state.enrollmentState === "disable_unconfirmed" && (
        <Settle title={tr("disableSentTheFlightController")} body={tr("thisBrowserKeepsTheKey")}>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => onSettleDisable(true)}>{tr("signingIsOffForgetThe")}</Button>
          <Button variant="secondary" size="sm" disabled={busy} onClick={() => onSettleDisable(false)}>{tr("itIsStillSigningKeep")}</Button>
        </Settle>
      )}
      <SigningError message={error} />
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="secondary" icon={<RotateCw size={14} aria-hidden />} disabled={busy || settling} onClick={onRotate}>{tr("rotateKey")}</Button>
        <Button variant="secondary" icon={<KeyRound size={14} aria-hidden />} disabled={busy || settling} onClick={onExport}>{tr("exportKey")}</Button>
        <Button variant="danger" icon={<Trash2 size={14} aria-hidden />} disabled={busy || settling} onClick={onDisable}>{tr("disableSigning")}</Button>
      </div>
    </Card>
  );
}
