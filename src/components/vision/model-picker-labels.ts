import type { ModelDownloadState } from "@/lib/agent/agent-api.generated";
import type { ModelFitReason } from "@/lib/vision/model-filter";

export const POLL_INTERVAL_MS = 1500;
/** A download with no progress and no answer for this long has failed. */
export const DOWNLOAD_STALL_MS = 180_000;
/** The agent's download states that end a download. */
export const TERMINAL_STATES: ReadonlySet<ModelDownloadState> = new Set(["completed", "failed", "idle"]);

export interface DownloadState {
  state: ModelDownloadState;
  percent: number;
}

export type PickerMode = "full" | "compact";

/** Map a fit reason to a short human badge label. */
export function fitLabel(reason: ModelFitReason): string {
  switch (reason) {
    case "needs_npu":
      return "Needs NPU";
    case "runtime_mismatch":
      return "Runtime mismatch";
    case "insufficient_tops":
      return "Low TOPS";
    case "board_mismatch":
      return "Other board";
    default:
      return "";
  }
}
