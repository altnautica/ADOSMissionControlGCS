"use client";

/**
 * @module NetworkPageModals
 * @description The set of modals/dialogs the network page renders at the
 * bottom of the tree. Pulled out of `page.tsx` so the page reads as a
 * composition of named sections instead of a wall of modals.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { PairModal } from "@/components/hardware/PairModal";
import { WifiScanModal } from "@/components/hardware/WifiScanModal";
import { EthernetConfigModal } from "@/components/hardware/EthernetConfigModal";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import type { EthernetConfig } from "@/lib/api/ground-station/types";

interface Props {
  /** The node the page is for; each modal writes to its own connection. */
  nodeDeviceId: string | null;
  pairOpen: boolean;
  setPairOpen: (v: boolean) => void;
  scanOpen: boolean;
  setScanOpen: (v: boolean) => void;
  ethernetOpen: boolean;
  setEthernetOpen: (v: boolean) => void;
  ethernetConfig: EthernetConfig | null;
  leaveWifiConfirmOpen: boolean;
  setLeaveWifiConfirmOpen: (v: boolean) => void;
  onConfirmLeaveWifi: () => void;
  shareUplinkConfirmOpen: boolean;
  setShareUplinkConfirmOpen: (v: boolean) => void;
  onConfirmShareUplink: () => void;
}

export function NetworkPageModals(p: Props) {
  const tq = useTranslations("hardware.networkPageModals");
  const t = useTranslations("hardware.connectionRisk");
  return (
    <>
      <PairModal nodeDeviceId={p.nodeDeviceId} open={p.pairOpen} onClose={() => p.setPairOpen(false)} />
      <WifiScanModal nodeDeviceId={p.nodeDeviceId} open={p.scanOpen} onClose={() => p.setScanOpen(false)} />
      <EthernetConfigModal
        nodeDeviceId={p.nodeDeviceId}
        open={p.ethernetOpen}
        onClose={() => p.setEthernetOpen(false)}
        initial={p.ethernetConfig}
      />

      <ConfirmDialog
        open={p.leaveWifiConfirmOpen}
        title={tq("leaveWiFiNetwork")}
        message={tq("theGroundNodeWillFall")}
        confirmLabel={tq("leave")}
        variant="danger"
        onCancel={() => p.setLeaveWifiConfirmOpen(false)}
        onConfirm={p.onConfirmLeaveWifi}
      />

      <ConfirmDialog
        open={p.shareUplinkConfirmOpen}
        title={t("shareTitle")}
        message={t("shareMessage")}
        confirmLabel={t("shareConfirm")}
        variant="danger"
        onCancel={() => p.setShareUplinkConfirmOpen(false)}
        onConfirm={p.onConfirmShareUplink}
      />
    </>
  );
}
