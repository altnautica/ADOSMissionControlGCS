"use client";

import { useTranslations } from "next-intl";
import { ConfigPage } from "@/components/config/ConfigPage";
import { OperatorProfileEditor } from "@/components/config/operator/OperatorProfileEditor";
import { AircraftRegistryEditor } from "@/components/config/operator/AircraftRegistryEditor";
import { BatteryRegistryEditor } from "@/components/config/operator/BatteryRegistryEditor";
import { EquipmentRegistryEditor } from "@/components/config/operator/EquipmentRegistryEditor";

export default function OperatorPage() {
  const t = useTranslations("operatorRegistry");
  return (
    <ConfigPage titleKey="operator" help={t("pageBlurb")}>
      <OperatorProfileEditor />
      {/* `shrink-0`: a table keeps its height and the page scrolls. */}
      <div className="flex shrink-0 flex-col gap-3">
        <AircraftRegistryEditor />
        <BatteryRegistryEditor />
        <EquipmentRegistryEditor />
      </div>
    </ConfigPage>
  );
}
