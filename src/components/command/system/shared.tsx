"use client";

/**
 * @module command/system/shared
 * @description One detected device on the System tab.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { StatRow } from "@/components/ui/stat";
import { StatusDot } from "@/components/ui/status-dot";
import type { PeripheralInfo } from "@/lib/agent/types";

/** Device categories with a `command.shared.category.*` name. */
const KNOWN_CATEGORIES: Record<string, true> = {
  sensor: true,
  camera: true,
  codec: true,
  isp: true,
  decoder: true,
  video: true,
  workstation: true,
  compute: true,
  gimbal: true,
  fc: true,
  radio: true,
  gps: true,
  lora: true,
  sensor_hub: true,
  other: true,
};

/** Names a device category; one this build does not know keeps the agent's word, written as a label. */
export function useCategoryLabel(): (category: string) => string {
  const t = useTranslations("command.shared");
  return (category) => {
    if (Object.hasOwn(KNOWN_CATEGORIES, category)) return t(`category.${category}`);
    const words = category.replaceAll("_", " ").trim();
    return words ? words.charAt(0).toUpperCase() + words.slice(1) : t("category.device");
  };
}

export function DeviceCard({ device }: { device: PeripheralInfo }) {
  const t = useTranslations("command.shared");
  const categoryLabel = useCategoryLabel();
  // Sent by the agent for multi-endpoint devices; not part of the typed shape.
  const endpointCount =
    "endpoint_count" in device && typeof device.endpoint_count === "number" ? device.endpoint_count : 0;
  return (
    <div className="min-w-0 rounded-md bg-bg-tertiary/50 px-2.5 py-2">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-ui text-text-primary" title={device.name}>
          {device.name}
        </p>
        <StatusDot
          size="xs"
          status={device.status === "ok" ? "good" : device.status === "warning" ? "warning" : "critical"}
        />
      </div>
      <p className="truncate text-2xs text-text-tertiary">
        {[
          categoryLabel(device.category),
          device.type,
          endpointCount > 1 && t("endpoints", { count: endpointCount }),
        ]
          .filter(Boolean)
          .join(" · ")}
      </p>
      <div className="mt-1">
        {device.address && device.address !== device.bus && <StatRow label={t("address")} value={device.address} />}
        <StatRow label={t("bus")} value={device.bus} />
        {device.last_reading && <StatRow label={t("capabilities")} value={device.last_reading} />}
      </div>
    </div>
  );
}
