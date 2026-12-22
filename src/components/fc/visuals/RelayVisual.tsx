"use client";

/**
 * @module fc/visuals/RelayVisual
 * @description The flight controller with its relays around it, each named for
 * what it switches and the pin it is on.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { PortsDiagram } from "./PortsVisual";
import type { FcVisualProps } from "./types";

const RELAYS = Array.from({ length: 16 }, (_, i) => i + 1);

export function RelayVisual({ values, dirty }: FcVisualProps) {
  const t = useTranslations("fcVisuals.relays");
  const metadata = useParamMetadataMap();
  const named = (param: string, value: number) => metadata.get(param)?.values?.get(value) ?? String(value);
  const relays = RELAYS.flatMap((n) => {
    const param = `RELAY${n}_FUNCTION`;
    const use = values.get(param);
    if (use === undefined) return [];
    const pin = values.get(`RELAY${n}_PIN`);
    return [{
      id: String(n),
      use: use === 0 ? null : named(param, use),
      detail: use === 0 || pin === undefined ? undefined : pin < 0 ? t("noPin") : named(`RELAY${n}_PIN`, pin),
      changed: dirty.has(param) || dirty.has(`RELAY${n}_PIN`),
    }];
  });
  // The first unused ones show there is room; sixteen dim rows would not.
  const last = relays.findLastIndex((relay) => relay.use !== null);
  const shown = relays.slice(0, Math.max(6, last + 1));
  return <PortsDiagram ports={shown} label={t("label", { used: relays.filter((relay) => relay.use !== null).length, count: relays.length })} />;
}
