"use client";

/**
 * @module fc/security/signing/SigningDisabledSection
 * @description The vehicle can sign and this browser holds no key: turning
 * signing on, its progress, and taking a key that is already on the flight
 * controller, from another browser or a backup.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ShieldOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Row, ToggleCell } from "@/components/fc/workbench/controls";
import { EnrollmentProgress } from "../EnrollmentProgress";
import { SigningError } from "./SigningError";

export interface SigningDisabledSectionProps {
  busy: boolean;
  enrollStartedAt: number | null;
  enrollFailed: boolean;
  error: string | null;
  onEnable: () => void;
  onImport: () => void;
  onCancelEnroll: () => void;
  /** Whether the enrollment also stores the key on the node. */
  agentHoldsKey: boolean;
  onAgentHoldsKeyChange: (holds: boolean) => void;
}

export function SigningDisabledSection({
  busy, enrollStartedAt, enrollFailed, error, onEnable, onImport, onCancelEnroll, agentHoldsKey, onAgentHoldsKeyChange,
}: SigningDisabledSectionProps) {
  const t = useTranslations("fcSigning");
  const tr = useTranslations("fcPanels.signingDisabledSection");
  const enrolling = enrollStartedAt !== null;
  return (
    <Card title={tr("mavlinkSigningIsOff")} icon={ShieldOff} help={agentHoldsKey ? t("offHelpNode") : t("offHelp")} className="h-auto">
      <Row label={t("nodeSigns")} help={tr("withoutThisTheFlightController")}>
        <ToggleCell label={t("nodeSigns")} checked={agentHoldsKey} disabled={busy || enrolling} onChange={onAgentHoldsKeyChange} />
      </Row>
      {enrolling ? (
        <EnrollmentProgress startedAt={enrollStartedAt} failed={enrollFailed} onRetry={onEnable} onCancel={onCancelEnroll} />
      ) : (
        <div className="mt-2 flex flex-wrap gap-2">
          <Button disabled={busy} onClick={onEnable}>{tr("enableSigning")}</Button>
          <Button variant="secondary" disabled={busy} onClick={onImport}>{tr("importAnExistingKey")}</Button>
        </div>
      )}
      <SigningError message={error} />
    </Card>
  );
}
