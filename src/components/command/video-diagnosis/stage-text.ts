"use client";

/**
 * @module command/video-diagnosis/stage-text
 * @description The operator's words for one stage of the video path. A stage
 * this build does not know keeps the agent's own label.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { VideoStage } from "@/lib/agent/video-diagnosis";

export interface StageText {
  label: (stage: VideoStage) => string;
  /** What is wrong at a stage that does not pass video, and what to check. */
  explain: (stage: VideoStage) => string;
}

export function useStageText(): StageText {
  const t = useTranslations("command.videoDiagnosis");
  const tDiag = useTranslations("command.radioHealthReading.diag");
  return {
    label: (stage) => {
      const key = `stages.${stage.name}.label`;
      return t.has(key) ? t(key) : stage.label;
    },
    explain: (stage) => {
      const problem = stage.verdict === "unknown" ? "unknown" : "stalled";
      const key = `stages.${stage.name}.${problem}`;
      const sentence = t(t.has(key) ? key : `stages.other.${problem}`);
      // The receiver names its own cause (`link_diag=mis_keyed`).
      const cause = /^link_diag=(\w+)$/.exec(stage.detail ?? "")?.[1];
      return cause && tDiag.has(cause) ? `${sentence} ${t("radioReports", { cause: tDiag(cause) })}` : sentence;
    },
  };
}
