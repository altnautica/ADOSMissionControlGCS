"use client";

/**
 * @module node-detail/NodeHeaderActions
 * @description The right side of the node-detail header: the link readings,
 * Fly, close, and one menu for what is used rarely (copy the node id, reboot
 * the flight controller, remove the node), with their confirmation dialogs.
 *
 * Remove reports the node removed only once the forget has finished, and a
 * cloud pairing that could not be deleted keeps the node (the forget hook
 * reports why). Reboot always shows the FC's answer: a reboot the FC refuses
 * (armed, busy, unsupported) must not read as one that happened.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, MoreHorizontal, Plane, RotateCcw, Trash2, X } from "lucide-react";
import { openFlightScreen } from "@/components/cockpit/flight/open-flight-screen";
import { Button } from "@/components/ui/button";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { DropdownMenu } from "@/components/ui/dropdown-menu";
import { useToast } from "@/components/ui/toast";
import { useUnpairNode } from "@/hooks/use-unpair-node";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { rebootVehicle } from "@/lib/fc/vehicle-restart";
import { useDroneManager } from "@/stores/drone-manager";
import { usePairingStore } from "@/stores/pairing-store";
import { nodeIdForDevice } from "@/lib/agent/node-id";
import { ConnectionQualityMeter } from "@/components/indicators/ConnectionQualityMeter";
import { NavStatePill } from "@/components/indicators/NavStatePill";
import { TrafficPill } from "@/components/indicators/TrafficPill";

export function NodeHeaderActions({
  droneId,
  displayName,
  isConnected,
  isDroneProfile,
  onClose,
}: {
  droneId: string;
  displayName: string;
  /** Whether the GCS holds a managed FC session for this node. */
  isConnected: boolean;
  isDroneProfile: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("dronePanel");
  const tHeader = useTranslations("nodeHeader");
  const tRoot = useTranslations();
  const { toast } = useToast();
  // The lock and the reboot both target this panel's drone, never whichever
  // drone another surface has selected meanwhile.
  const { isHardBlocked, hardBlockMessage } = useArmedLock(droneId);
  const { unpair, fallbackDialog } = useUnpairNode();
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [rebootOpen, setRebootOpen] = useState(false);

  const handleReboot = async () => {
    setRebootOpen(false);
    const protocol = useDroneManager.getState().drones.get(droneId)?.protocol;
    if (!protocol || !protocol.isConnected) {
      toast(t("rebootNoFc"), "error");
      return;
    }
    try {
      const result = await rebootVehicle(protocol);
      toast(
        result.message || (result.success ? t("rebootSent") : t("rebootRefused")),
        result.success ? "success" : "error",
      );
    } catch {
      toast(t("rebootFailed"), "error");
    }
  };

  // One atomic forget across every source (agent connection, managed FC, LAN
  // credential and registry presence).
  const handleDelete = async () => {
    setDeleteOpen(false);
    await unpair(droneId, {
      name: displayName,
      onDone: () => {
        toast(t("nodeRemoved", { name: displayName }), "warning");
        onClose();
      },
    });
  };

  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(droneId);
      toast(tHeader("idCopied"), "success");
    } catch {
      toast(tHeader("idCopyFailed", { id: droneId }), "error");
    }
  };

  const menuItems = [
    { id: "copy-id", label: tHeader("copyId"), icon: <Copy size={14} aria-hidden /> },
    ...(isConnected
      ? [{
          id: "reboot",
          label: t("rebootFc"),
          icon: <RotateCcw size={14} aria-hidden />,
          disabled: isHardBlocked,
          title: hardBlockMessage || undefined,
        }]
      : []),
    { id: "divider", label: "", divider: true },
    { id: "delete", label: tHeader("removeNode"), icon: <Trash2 size={14} aria-hidden />, danger: true },
  ];

  const onMenu = (id: string) => {
    if (id === "copy-id") void copyId();
    else if (id === "reboot") setRebootOpen(true);
    else if (id === "delete") setDeleteOpen(true);
  };

  return (
    <>
      <div className="ml-auto flex shrink-0 items-center gap-2">
        {isConnected && <NavStatePill />}
        {isConnected && <TrafficPill />}
        {isConnected && <ConnectionQualityMeter />}
        {isDroneProfile && (
          // Opens this node's flight screen over the whole viewport; its Menu
          // has the way back.
          <Button
            icon={<Plane size={14} aria-hidden />}
            onClick={() => openFlightScreen(droneId)}
            title={tRoot("flightScreen.flyTitle")}
            data-testid="fly-button-header"
            className="px-4 font-semibold"
          >
            {tRoot("flightScreen.fly")}
          </Button>
        )}
        <DropdownMenu
          align="right"
          items={menuItems}
          onSelect={onMenu}
          trigger={
            <Button
              variant="ghost"
              size="icon"
              icon={<MoreHorizontal size={16} aria-hidden />}
              aria-label={tHeader("moreActions")}
              title={tHeader("moreActions")}
            />
          }
        />
        <Button
          variant="ghost"
          size="icon"
          icon={<X size={16} aria-hidden />}
          aria-label={t("backToDashboard")}
          title={t("backToDashboard")}
          onClick={onClose}
        />
      </div>
      <ConfirmDialog
        open={deleteOpen}
        onConfirm={() => void handleDelete()}
        onCancel={() => setDeleteOpen(false)}
        title={t("deleteDrone")}
        message={t("deleteConfirm", { name: displayName })}
        confirmLabel={t("delete")}
        variant="danger"
      />
      {fallbackDialog}
      <ConfirmDialog
        open={rebootOpen}
        onConfirm={() => void handleReboot()}
        onCancel={() => setRebootOpen(false)}
        title={t("rebootFc")}
        message={t("rebootConfirm")}
        confirmLabel={t("reboot")}
        variant="danger"
        confirmDisabled={isHardBlocked}
      />
    </>
  );
}
