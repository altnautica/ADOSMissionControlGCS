"use client";

/**
 * @module fc/security/SigningPage
 * @description MAVLink message signing for the selected drone.
 *
 * Key material lives in this browser's IndexedDB as raw bytes (MAVLink
 * signing hashes the key itself), readable by script running on the page.
 * The agent is a transparent pipe plus a one-shot enrollment helper; it
 * keeps a copy of the key only when the operator lets it sign its own
 * traffic. State and actions are in `signing/use-signing-actions.ts`.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { SigningVisual } from "@/components/fc/visuals/SigningVisual";
import { useAgentConnectionStore } from "@/stores/agent-connection";
import { useDroneManager } from "@/stores/drone-manager";
import { useSigningStore } from "@/stores/signing-store";
import { allocateLocalLinkId } from "@/lib/protocol/link-id-allocator";
import { ExportKeyModal } from "./ExportKeyModal";
import { ImportKeyModal } from "./ImportKeyModal";
import { SigningDebugSection } from "./SigningDebugSection";
import { InboundSigningSection } from "./signing/InboundSigningSection";
import { SigningDisabledSection } from "./signing/SigningDisabledSection";
import { SigningEnabledSection } from "./signing/SigningEnabledSection";
import { SigningUnsupportedNotice } from "./signing/SigningUnsupportedNotice";
import { UnsignedRiskBanner } from "./signing/UnsignedRiskBanner";
import { usePrivateBrowsingDetection } from "./signing/use-private-browsing-detection";
import { useSigningActions } from "./signing/use-signing-actions";

export function SigningPage() {
  const t = useTranslations("fcSigning");
  const tr = useTranslations("fcPanels.signingPanel");
  const client = useAgentConnectionStore((s) => s.client);
  const droneId = useDroneManager((s) => s.selectedDroneId) ?? "";
  const state = useSigningStore((s) => s.drones[droneId]);
  const privateBrowsing = usePrivateBrowsingDetection();
  const actions = useSigningActions(droneId);
  const [asked, setAsked] = useState<"rotate" | "disable" | null>(null);
  const [open, setOpen] = useState<"export" | "import" | null>(null);

  const supported = state?.capability?.supported ?? false;
  const holdsKey = state?.hasBrowserKey ?? false;

  return (
    <FcPage
      id="signing"
      title={tr("mavlinkSigning")}
      help={tr("hmacSHA256AuthenticationOfEvery")}
      visual={<SigningVisual browserSigns={supported && holdsKey} nodeSigns={actions.nodeHoldsKey} fingerprint={state?.keyId ?? null} />}
    >
      {privateBrowsing && (
        <p role="note" className="mb-3 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
          {tr("privateBrowsingDetectedSigningKeys")}
        </p>
      )}
      <UnsignedRiskBanner risk={state?.capability?.agent_commands_unsigned_rejected_risk} />
      <FcGroups count={2}>
        {!supported ? (
          <SigningUnsupportedNotice firmware={state?.capability?.firmware_name} reason={state?.capability?.reason} />
        ) : !state || !holdsKey ? (
          <SigningDisabledSection
            busy={actions.busy}
            enrollStartedAt={actions.enrollStartedAt}
            enrollFailed={actions.enrollFailed}
            error={actions.error}
            onEnable={() => void actions.handleEnable()}
            onImport={() => setOpen("import")}
            onCancelEnroll={actions.cancelEnroll}
            agentHoldsKey={actions.agentHoldsKey}
            onAgentHoldsKeyChange={actions.setAgentHoldsKey}
          />
        ) : (
          <SigningEnabledSection
            droneId={droneId}
            state={state}
            busy={actions.busy}
            error={actions.error}
            onRotate={() => setAsked("rotate")}
            onDisable={() => setAsked("disable")}
            onSettleNewKey={(fcHolds) => void actions.handleSettleNewKey(fcHolds)}
            onSettleDisable={(signingOff) => void actions.handleSettleDisable(signingOff)}
            onExport={() => setOpen("export")}
            nodeHoldsKey={actions.nodeHoldsKey}
          />
        )}
        <InboundSigningSection />
      </FcGroups>
      {supported && holdsKey && (
        <div className="mt-3">
          <SigningDebugSection droneId={droneId} />
        </div>
      )}

      <ConfirmDialog
        open={asked !== null}
        variant={asked === "disable" ? "danger" : "primary"}
        title={asked === "disable" ? t("disableTitle") : t("rotateTitle")}
        message={asked === "disable" ? t("disableBody") : t("rotateBody")}
        confirmLabel={asked === "disable" ? t("disableConfirm") : t("rotateConfirm")}
        onCancel={() => setAsked(null)}
        onConfirm={() => {
          void (asked === "disable" ? actions.handleDisable() : actions.handleRotate());
          setAsked(null);
        }}
      />
      {client && open === "export" && (
        <ExportKeyModal client={client} droneId={droneId} linkId={allocateLocalLinkId()} open onClose={() => setOpen(null)} />
      )}
      {open === "import" && <ImportKeyModal droneId={droneId} open onClose={() => setOpen(null)} />}
    </FcPage>
  );
}
