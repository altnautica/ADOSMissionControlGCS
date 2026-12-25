"use client";

/**
 * @module command/video-diagnosis/NodeStages
 * @description One node's part of the video path: every stage with its verdict
 * and the agent's own evidence, or why that node gave no answer.
 * @license GPL-3.0-only
 */

import { Loader2 } from "lucide-react";
import { useTranslations } from "next-intl";
import { StatusDot } from "@/components/ui/status-dot";
import type { AgentRead } from "@/hooks/use-video-diagnosis";
import type { ReadFailure, StageVerdict, VideoReport } from "@/lib/agent/video-diagnosis";
import type { StatusLevel } from "@/lib/status-level";
import { useStageText } from "./stage-text";

const VERDICT_LEVEL: Record<StageVerdict, StatusLevel> = {
  flowing: "good",
  stalled: "critical",
  unknown: "warning",
  no_upstream: "idle",
};

/** Why a node was not read: no reach, no answer, refused, or no such check. */
export function ReadProblem({ failure, relayed }: { failure: ReadFailure | null; relayed: boolean }) {
  const t = useTranslations("command.videoDiagnosis");
  const tNotices = useTranslations("nodeNotices.relayRefusal");
  const text = () => {
    switch (failure?.kind) {
      case undefined:
        return t(relayed ? "noRelay" : "noReach");
      case "unreachable":
        return [t(relayed ? "unreachableRelayed" : "unreachable"), failure.reason].filter(Boolean).join(" ");
      case "unauthorized":
        return failure.relay ? tNotices(failure.relay) : t("unauthorized");
      case "unsupported":
        return t("unsupported");
      case "failed":
        return t("failed", { reason: failure.reason });
    }
  };
  return (
    <p role="alert" className="text-xs text-status-warning">
      {text()}
    </p>
  );
}

export function NodeStages({ name, read, relayed }: {
  name: string;
  read: AgentRead<VideoReport>;
  relayed: boolean;
}) {
  const t = useTranslations("command.videoDiagnosis");
  const stageText = useStageText();
  return (
    <section aria-label={name}>
      <h3 className="mb-1.5 text-xs font-medium text-text-primary">{name}</h3>
      {read.state === "loading" && (
        <p role="status" className="flex items-center gap-1.5 text-xs text-text-secondary">
          <Loader2 size={12} className="animate-spin" aria-hidden />
          {t("checking")}
        </p>
      )}
      {read.state === "noReach" && <ReadProblem failure={null} relayed={relayed} />}
      {read.state === "failed" && <ReadProblem failure={read.failure} relayed={relayed} />}
      {read.state === "ready" && read.value.stages.length === 0 && (
        <p className="text-xs text-text-secondary">{t("noStages")}</p>
      )}
      {read.state === "ready" && read.value.stages.length > 0 && (
        <ol className="divide-y divide-border-default rounded-md border border-border-default">
          {read.value.stages.map((stage) => (
            <li key={stage.name} className="px-3 py-2">
              <div className="flex items-center gap-2 text-xs">
                <StatusDot status={VERDICT_LEVEL[stage.verdict]} size="xs" label={t(`verdict.${stage.verdict}`)} />
                <span className="flex-1 text-text-primary">{stageText.label(stage)}</span>
                <span className="text-text-secondary">{t(`verdict.${stage.verdict}`)}</span>
              </div>
              {/* The agent's own words: technical, and not translated. */}
              <div className="mt-1 pl-4 font-mono text-2xs text-text-tertiary" title={stage.method}>
                <p>{stage.metric}</p>
                {stage.detail && <p>{stage.detail}</p>}
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
