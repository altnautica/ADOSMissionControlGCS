"use client";

import { useTranslations } from "next-intl";
import { CheckCircle2 } from "lucide-react";

interface FirmwareBoardInfoProps {
  firmwareVersionString: string;
  vehicleClass: string;
  systemId: number;
}

export function FirmwareBoardInfo({ firmwareVersionString, vehicleClass, systemId }: FirmwareBoardInfoProps) {
  const tr = useTranslations("fcPanels.firmwareBoardInfo");
  const tSetup = useTranslations("fcSetup");
  return (
    <div className="rounded-lg border border-border-default bg-bg-secondary p-3 space-y-2">
      <div className="flex items-center gap-2">
        <CheckCircle2 size={14} className="text-status-success" />
        <span className="text-ui font-medium text-text-primary">{tr("connectedBoard")}</span>
      </div>
      <div className="grid grid-cols-3 gap-3 text-xs">
        <div>
          <p className="text-2xs text-text-tertiary">{tr("firmware")}</p>
          <p className="font-mono text-text-primary">{firmwareVersionString || tSetup("notReported")}</p>
        </div>
        <div>
          <p className="text-2xs text-text-tertiary">{tr("vehicle")}</p>
          <p className="text-text-primary">{tSetup.has(`values.${vehicleClass}`) ? tSetup(`values.${vehicleClass}`) : vehicleClass}</p>
        </div>
        <div>
          <p className="text-2xs text-text-tertiary">{tr("systemID")}</p>
          <p className="font-mono text-text-primary">{systemId}</p>
        </div>
      </div>
    </div>
  );
}
