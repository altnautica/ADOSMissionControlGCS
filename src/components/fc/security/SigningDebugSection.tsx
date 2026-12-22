"use client";

/**
 * @module fc/security/SigningDebugSection
 * @description The signing state in detail, with a copy for support. Only
 * the key's fingerprint is in it, never the key. Counters of received frames
 * are in InboundSigningSection; the agent's own are not observed, so they are
 * not shown.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardCopy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import { useToast } from "@/components/ui/toast";
import { getOrCreateDeviceId } from "@/lib/protocol/link-id-allocator";
import { useSigningStore, type DroneSigningState } from "@/stores/signing-store";

const COPIED_MS = 2000;

export function SigningDebugSection({ droneId }: { droneId: string }) {
  const t = useTranslations("fcSigning");
  const tr = useTranslations("fcPanels.signingDebugSection");
  const { toast } = useToast();
  const [copied, setCopied] = useState(false);
  const state = useSigningStore((s) => s.drones[droneId]);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(JSON.stringify(buildDiagnostics(droneId, state), null, 2));
      setCopied(true);
      setTimeout(() => setCopied(false), COPIED_MS);
    } catch {
      toast(t("copyFailed"), "error");
    }
  };

  return (
    <Card
      title={tr("debug")}
      className="h-auto"
      bodyClassName="grid grid-cols-[repeat(auto-fit,minmax(min(100%,300px),1fr))] gap-x-8"
      trailing={
        <Button variant="ghost" size="sm" icon={<ClipboardCopy size={13} aria-hidden />} onClick={() => void copy()}>
          {copied ? t("copied") : t("copyDetails")}
        </Button>
      }
    >
      <StatRow text label={tr("hasBrowserKey")} value={state?.hasBrowserKey ? t("yes") : t("no")} />
      <StatRow text label={tr("enrollmentState")} value={state && t(`state.${state.enrollmentState}`)} />
      <StatRow label={tr("previousKeyKept")} value={state?.previousKeyId} />
    </Card>
  );
}

export function buildDiagnostics(droneId: string, state: DroneSigningState | undefined): Record<string, unknown> {
  return {
    droneId,
    deviceFingerprint: shortFingerprint(getOrCreateDeviceId()),
    capturedAt: new Date().toISOString(),
    userAgent: navigator.userAgent,
    signing: {
      keyId: state?.keyId ?? null,
      hasBrowserKey: state?.hasBrowserKey ?? false,
      enrolledAt: state?.enrolledAt ?? null,
      enrollmentState: state?.enrollmentState ?? "unknown",
      previousKeyId: state?.previousKeyId ?? null,
    },
  };
}

function shortFingerprint(id: string): string {
  let h1 = 0;
  let h2 = 0;
  for (let i = 0; i < id.length; i++) {
    const c = id.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761) | 0;
    h2 = Math.imul(h2 ^ c, 1597334677) | 0;
  }
  return (
    (h1 >>> 0).toString(16).padStart(8, "0") +
    (h2 >>> 0).toString(16).padStart(8, "0").slice(0, 4)
  );
}
