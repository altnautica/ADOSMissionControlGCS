"use client";

/**
 * @module shared/rth-all-confirm-dialog
 * @description The one confirmation every "Return to Home — All Drones" entry
 * point goes through. Recalling the whole fleet is a single press with a large
 * blast radius, so the dashboard button and the command palette share this
 * dialog and its fan-out rather than each deciding how much to ask first. It
 * names each drone's return height and the pairs that would meet at one.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { useToast } from "@/components/ui/toast";
import { describeFleetOutcome, recallTargets, returnFleetToLaunch } from "@/lib/fleet-commands";
import { useRecallPreview } from "./use-recall-preview";

interface RthAllConfirmDialogProps {
  open: boolean;
  onClose: () => void;
}

export function RthAllConfirmDialog({ open, onClose }: RthAllConfirmDialogProps) {
  const tk = useTranslations("shared.rthallconfirmdialog");
  const { toast } = useToast();
  // Read while the dialog is open; the recall can be confirmed before it ends.
  const preview = useRecallPreview(open ? recallTargets() : null);
  const message = [tk("thisWillCommandALLActive"), ...preview].join("\n");

  return (
    <ConfirmDialog
      open={open}
      onConfirm={() => {
        onClose();
        void (async () => {
          const outcome = await returnFleetToLaunch();
          const summary = describeFleetOutcome(outcome, "RTH");
          toast(summary.message, summary.variant);
        })();
      }}
      onCancel={onClose}
      title={tk("returnToHomeAllDrones")}
      message={message}
      confirmLabel={tk("rthAll")}
      variant="danger"
    />
  );
}
