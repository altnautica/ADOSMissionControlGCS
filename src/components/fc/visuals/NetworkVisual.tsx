"use client";

/**
 * @module fc/visuals/NetworkVisual
 * @description The flight controller with its network ports around it: what
 * each one carries, and where to.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { PortsDiagram, type PortUse } from "./PortsVisual";
import type { FcVisualProps } from "./types";

export function NetworkVisual({ values, dirty }: FcVisualProps) {
  const t = useTranslations("fcVisuals.network");
  const metadata = useParamMetadataMap();
  const ports = [1, 2, 3, 4].flatMap((n): PortUse[] => {
    const at = (key: string) => `NET_P${n}_${key}`;
    const type = values.get(at("TYPE"));
    if (type === undefined) return [];
    const protocol = values.get(at("PROTOCOL"));
    const ip = [0, 1, 2, 3].map((i) => values.get(at(`IP${i}`)));
    // Without the port number, which the table has: a line that long would shrink the whole drawing.
    const target = ip.includes(undefined) ? undefined : ip.join(".");
    return [{
      id: `NET${n}`,
      use: type === 0 ? null : protocol === undefined ? t("on") : (metadata.get(at("PROTOCOL"))?.values?.get(protocol) ?? String(protocol)),
      detail: type === 0 ? undefined : target,
      changed: dirty.has(at("TYPE")) || dirty.has(at("PROTOCOL")),
    }];
  });
  return <PortsDiagram ports={ports} label={t("label", { used: ports.filter((port) => port.use !== null).length, count: ports.length })} />;
}
