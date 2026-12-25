"use client";

/**
 * @module command/video-diagnosis/VideoDiagnosisDialog
 * @description Answers "why is there no picture": names the first stage of the
 * video path that stops it, in plain words, with the agent's own measurement
 * for every stage, then the radio's last five minutes.
 * @license GPL-3.0-only
 */

import { AlertTriangle, CheckCircle2, Loader2, RefreshCw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/modal";
import { useVideoDiagnosis, type VideoDiagnosis } from "@/hooks/use-video-diagnosis";
import { firstFailingStage } from "@/lib/agent/video-diagnosis";
import { cn } from "@/lib/utils";
import { LinkHistoryChart } from "./LinkHistoryChart";
import { NodeStages } from "./NodeStages";
import { useStageText } from "./stage-text";

/** The answer, above the evidence. Silent until some node reported stages. */
function Verdict({ diagnosis }: { diagnosis: VideoDiagnosis }) {
  const t = useTranslations("command.videoDiagnosis");
  const stageText = useStageText();
  const reads = [diagnosis.node.video, diagnosis.ground?.video];
  // A later report can prove or clear an earlier stage, so wait for both.
  if (reads.some((r) => r?.state === "loading")) return null;
  const path = reads.map((r) => (r?.state === "ready" ? r.value : null));
  if (!path.some((report) => report?.stages.length)) return null;

  const failing = firstFailingStage(path);
  if (!failing) {
    // This computer is next only when the node that serves the picture reported.
    const endToEnd = !diagnosis.node.relayed || diagnosis.ground?.video.state === "ready";
    return (
      <div role="status" className="flex items-start gap-2 rounded-md bg-status-success/10 p-3">
        <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-status-success" aria-hidden />
        <div>
          <p className="text-sm font-medium text-text-primary">{t("allFlowing")}</p>
          {endToEnd && <p className="mt-0.5 text-xs text-text-secondary">{t("allFlowingHint")}</p>}
        </div>
      </div>
    );
  }

  const { stage, reportIndex } = failing;
  const unproven = stage.verdict === "unknown";
  // The radio feeds only a ground station: it cannot blank a direct picture.
  const radioOnly = reportIndex === 0 && !diagnosis.node.relayed && stage.name === "mediamtx_to_radio_tx";
  return (
    <div
      role="status"
      className={cn("flex items-start gap-2 rounded-md p-3", unproven ? "bg-status-warning/10" : "bg-status-error/10")}
    >
      <AlertTriangle
        size={16}
        className={cn("mt-0.5 shrink-0", unproven ? "text-status-warning" : "text-status-error")}
        aria-hidden
      />
      <div>
        <p className="text-sm font-medium text-text-primary">
          {t(unproven ? "unconfirmedAt" : "stopsAt", { stage: stageText.label(stage) })}
        </p>
        <p className="mt-0.5 text-xs text-text-secondary">{stageText.explain(stage)}</p>
        {radioOnly && <p className="mt-1 text-xs text-text-tertiary">{t("directRadioNote")}</p>}
      </div>
    </div>
  );
}

export function VideoDiagnosisDialog({ deviceId, onClose }: {
  /** The agent device id of the node whose picture is checked. */
  deviceId: string;
  onClose: () => void;
}) {
  const t = useTranslations("command.videoDiagnosis");
  const tFeed = useTranslations("command.videoFeedCard");
  const diagnosis = useVideoDiagnosis(deviceId);
  const { node, ground, history } = diagnosis;
  // A node that answered neither read has said why once already.
  const historyFrom = ground && diagnosis.historyIsDownlink ? ground : node;
  const historyRepeatsFailure =
    (history.state === "noReach" || history.state === "failed") && historyFrom.video.state === history.state;

  return (
    <Modal
      open
      onClose={onClose}
      title={tFeed("diagnose")}
      footer={
        <Button
          size="sm"
          variant="secondary"
          icon={diagnosis.running ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}
          disabled={diagnosis.running}
          onClick={diagnosis.runAgain}
        >
          {t("runAgain")}
        </Button>
      }
    >
      <div className="flex max-h-[70vh] flex-col gap-4 overflow-y-auto">
        <Verdict diagnosis={diagnosis} />
        <NodeStages name={node.name} read={node.video} relayed={node.relayed} />
        {ground && <NodeStages name={ground.name} read={ground.video} relayed={false} />}
        {diagnosis.groundServesOther && <p className="text-xs text-text-secondary">{t("otherDrone")}</p>}
        {!historyRepeatsFailure && <LinkHistoryChart read={history} downlink={diagnosis.historyIsDownlink} />}
      </div>
    </Modal>
  );
}
