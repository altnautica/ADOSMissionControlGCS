"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { FcPage } from "../workbench/FcPage";
import { useFirmwareState } from "./useFirmwareState";
import { FirmwareFcWizard } from "./FirmwareFcWizard";
import { FirmwareFlashProgress } from "./FirmwareFlashProgress";
import { AdosAgentSection } from "./AdosAgentSection";
import { FirmwareApPeriphSection } from "./FirmwareApPeriphSection";
import { flashApPeriph } from "./flashApPeriph";
import { ApPeriphManifest } from "@/lib/protocol/firmware/ap-periph-manifest";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useToast } from "@/components/ui/toast";
import { FirmwareStackSelector, PreFlashChecklist } from "./FirmwareCommonSections";
import { isAdosStack, isPeripheralStack, isFcStack, FIRMWARE_STACKS } from "./firmware-constants";
import type { AdosAgentStack } from "@/lib/protocol/firmware/ados-agent-manifest";

export function FirmwarePanel() {
  const tr = useTranslations("fcPanels.firmwarePanel");
  const fw = useFirmwareState();
  const isFc = isFcStack(fw.firmwareStack);
  const isAdos = isAdosStack(fw.firmwareStack);
  const isPeripheral = isPeripheralStack(fw.firmwareStack);
  const t = useTranslations("flashTool.ados");
  const tToast = useTranslations("fcToasts.firmware");
  const tRefused = useTranslations("flashTool.apPeriph.refused");
  const tBridge = useTranslations("canConfig.bridgeError");
  const { toast } = useToast();
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const apPeriphManifestRef = useRef(new ApPeriphManifest());
  const flashDisposerRef = useRef<null | (() => Promise<void>)>(null);
  // CAN node to preselect when opened from a node's "Update firmware" link.
  const [linkedNodeId, setLinkedNodeId] = useState<number | null>(null);

  // Deep link `?stack=<id>&target=<node id>`: preselect the stack (overriding
  // auto-detection from the connected drone) and, for AP_Periph, the node.
  const { preselectStack } = fw;
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const stack = FIRMWARE_STACKS.find((s) => s.id === params.get("stack"))?.id;
    if (!stack) return;
    const target = Number(params.get("target"));
    if (Number.isInteger(target) && target >= 1 && target <= 127) setLinkedNodeId(target);
    preselectStack(stack);
    // Read once on mount: the link is a starting point, not a binding.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleApPeriphFlash = useCallback(
    async ({
      targetNodeId,
      board,
      channel,
      transport,
    }: {
      targetNodeId: number;
      board: string;
      channel: string;
      transport: "slcan" | "can-forward";
    }) => {
      const protocol = selectedProtocol;
      if (!protocol) {
        toast(tToast("connectBeforeFlash"), "warning");
        return;
      }
      // Ground truth, not self-attestation. The only disarm guard was an
      // operator checkbox ("Drone disarmed"); `flashApPeriph` never read
      // `armState`, and this panel deliberately opts out of `useArmedLock`.
      // Flashing a CAN peripheral in flight takes out whatever it drives.
      if (isHardBlocked) {
        toast(hardBlockMessage, "error");
        return;
      }
      if (flashDisposerRef.current) {
        await flashDisposerRef.current().catch(() => undefined);
        flashDisposerRef.current = null;
      }
      try {
        const handle = await flashApPeriph({
          protocol,
          targetNodeId,
          board,
          channel,
          manifest: apPeriphManifestRef.current,
          transport,
          words: tRefused,
          bridgeWords: tBridge,
        });
        flashDisposerRef.current = handle.dispose;
      } catch (err) {
        toast(
          err instanceof Error ? tToast("flashFailedWithReason", { reason: err.message }) : tToast("flashFailed"),
          "error",
        );
      }
    },
    [selectedProtocol, toast, tToast, tRefused, tBridge, isHardBlocked, hardBlockMessage],
  );

  return (
    <FcPage id="firmware" title={tr("flashTool")} help={isAdos ? t("subtitle") : tr("subtitle")}>
      <div className="grid items-start gap-3 @min-[980px]:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
        <FirmwareStackSelector
          firmwareStack={fw.firmwareStack} setFirmwareStack={fw.setFirmwareStack}
          isFlashing={fw.isFlashing} setUseCustom={fw.setUseCustom}
          firmwareType={fw.drone?.vehicleInfo.firmwareType}
        />

        <div className="flex min-w-0 flex-col gap-3">
          {/* Flight-controller stacks: stepped Connect -> Select -> Confirm -> Flash wizard */}
          {isFc && <FirmwareFcWizard fw={fw} />}

          {/* ADOS companion-computer stacks */}
          {isAdos && (
            <>
              <details className="rounded-lg border border-border-default bg-bg-secondary">
                <summary className="px-4 py-2.5 text-xs text-text-secondary cursor-pointer hover:text-text-primary">
                  {t("disclosure.pathChoice.summary")}
                </summary>
                <div className="px-4 pb-3 space-y-2 text-xs text-text-tertiary">
                  <p>{t("disclosure.pathChoice.browserFlash")}</p>
                  <p>{t("disclosure.pathChoice.installCommand")}</p>
                  <p>{t("disclosure.pathChoice.pickerHint")}</p>
                </div>
              </details>

              <details className="rounded-lg border border-border-default bg-bg-secondary">
                <summary className="px-4 py-2.5 text-xs text-text-secondary cursor-pointer hover:text-text-primary">
                  {t("disclosure.bootrom.summary")}
                </summary>
                <div className="px-4 pb-3 space-y-2 text-xs text-text-tertiary">
                  <ol className="list-decimal list-inside space-y-1 ml-1">
                    <li>{t("disclosure.bootrom.step1")}</li>
                    <li>{t("disclosure.bootrom.step2")}</li>
                    <li>{t("disclosure.bootrom.step3")}</li>
                    <li>{t("disclosure.bootrom.step4")}</li>
                    <li>{t("disclosure.bootrom.step5")}</li>
                  </ol>
                  <p className="mt-2">{t("disclosure.bootrom.hint")}</p>
                </div>
              </details>

              {fw.adosInstallMethod === "web-flash" && !fw.usbSupported && (
                <div className="rounded-md bg-status-error/10 px-3 py-2">
                  <p className="text-xs text-status-error font-semibold">{t("webusbWarning.title")}</p>
                  <p className="text-xs text-text-tertiary mt-1">{t("webusbWarning.body")}</p>
                </div>
              )}

              <AdosAgentSection
                stack={fw.firmwareStack as AdosAgentStack}
                boards={fw.adosBoards}
                loading={fw.adosLoading}
                error={fw.adosError}
                selectedBoardId={fw.selectedAdosBoardId}
                setSelectedBoardId={fw.setSelectedAdosBoardId}
                onRetry={fw.loadAdosManifestRetry}
                allChecked={fw.allChecked}
                usbSupported={fw.usbSupported}
              />

              <PreFlashChecklist
                items={fw.checklistItems}
                checked={fw.checked}
                setChecked={fw.setChecked}
                intro={t("checklist.intro")}
              />

              {fw.progress && (
                <FirmwareFlashProgress progress={fw.progress} isFlashing={fw.isFlashing} onAbort={fw.handleAbort} />
              )}
              {fw.flashMessage && !fw.progress && (
                <div className="rounded-md bg-bg-tertiary/50 px-3 py-2">
                  <p className="text-xs text-text-tertiary font-mono">{fw.flashMessage}</p>
                </div>
              )}
              {fw.currentError && (
                <div className="rounded-md bg-status-error/10 px-3 py-2">
                  <p className="text-xs text-status-error">{fw.currentError}</p>
                </div>
              )}
            </>
          )}

          {/* AP_Periph (CAN node) stack */}
          {isPeripheral && (
            <>
              <PreFlashChecklist items={fw.checklistItems} checked={fw.checked} setChecked={fw.setChecked} />
              <FirmwareApPeriphSection
                checklistAllChecked={fw.allChecked}
                initialTargetNodeId={linkedNodeId}
                isFlashing={fw.isFlashing}
                onFlash={handleApPeriphFlash}
              />
            </>
          )}
        </div>
      </div>
      <ConfirmDialog
        open={fw.leaving}
        variant="danger"
        title={tr("leaveTitle")}
        message={tr("leaveBody")}
        confirmLabel={tr("leaveConfirm")}
        cancelLabel={tr("stay")}
        onConfirm={fw.leave}
        onCancel={fw.stay}
      />
    </FcPage>
  );
}
