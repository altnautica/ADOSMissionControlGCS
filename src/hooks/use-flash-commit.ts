"use client";

/**
 * @module hooks/use-flash-commit
 * @description Stores every parameter written to the vehicle's memory in its
 * flash, and says what came of it.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useFlashCommitToast } from "@/hooks/use-flash-commit-toast";
import { useDroneManager } from "@/stores/drone-manager";
import { useParamSafetyStore } from "@/stores/param-safety-store";

export function useFlashCommit(): { committing: boolean; commit: () => Promise<void> } {
  const commitFlash = useParamSafetyStore((s) => s.commitFlash);
  const { showFlashResult } = useFlashCommitToast();
  const [committing, setCommitting] = useState(false);

  // The command is fire-and-forget: `success` means it reached the wire and
  // `acknowledged` says whether the vehicle confirmed the store.
  const commit = async () => {
    const { getSelectedProtocol, selectedDroneId } = useDroneManager.getState();
    const protocol = getSelectedProtocol();
    if (!protocol || !selectedDroneId) {
      showFlashResult({ sent: false, acknowledged: false });
      return;
    }
    setCommitting(true);
    try {
      const result = await protocol.commitParamsToFlash();
      if (result.success) commitFlash(selectedDroneId);
      showFlashResult({ sent: result.success, acknowledged: result.success && result.acknowledged !== false });
    } catch {
      showFlashResult({ sent: false, acknowledged: false });
    } finally {
      setCommitting(false);
    }
  };

  return { committing, commit };
}
