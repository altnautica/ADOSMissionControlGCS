"use client";

/**
 * @module fc/visuals/StatusLightsVisual
 * @description The string of status lights at the length and brightness set,
 * with what drives it and where its colours come from.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useParamEnums } from "../shared/use-param-enums";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame } from "./VisualFrame";

const PER_ROW = 8;
const MOST = 32;
/** Share of full light at NTF_LED_BRIGHT 0 to 3. */
const LIGHT = [0, 0.35, 0.65, 1];

export function StatusLightsVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.lights");
  const { bitmaskBits } = useParamEnums(useParamMetadataMap());
  const types = values.get("NTF_LED_TYPES");
  const drivers = types === undefined
    ? []
    : [...bitmaskBits("NTF_LED_TYPES")].filter(([bit]) => (types & (1 << bit)) !== 0).map(([, name]) => name);
  const level = values.get("NTF_LED_BRIGHT");
  const light = level === undefined ? 0 : (LIGHT[level] ?? 1);
  const count = Math.min(Math.max(values.get("NTF_LED_LEN") ?? 1, 1), MOST);
  const rows = Math.ceil(count / PER_ROW);
  const cols = Math.min(count, PER_ROW);
  const top = 125 - ((rows - 1) * 44) / 2;
  return (
    <VisualFrame label={drivers.length === 0 ? t("none") : t("label", { count })}>
      {drivers.length === 0 ? (
        <Label x={200} y={150} size={13}>{t("none")}</Label>
      ) : (
        <>
          {Array.from({ length: count }, (_, i) => {
            const row = Math.floor(i / PER_ROW);
            const x = 200 + ((i % PER_ROW) - (cols - 1) / 2) * 44;
            return (
              <g key={i} transform={`translate(${x} ${top + row * 44})`}>
                <circle r={19} className="fill-accent-primary" opacity={light * 0.25} />
                <circle r={11} className="fill-bg-tertiary stroke-border-strong" />
                <circle r={11} className="fill-accent-primary" opacity={light} />
              </g>
            );
          })}
          <Label x={200} y={232} size={13} tone="ink">{drivers.length > 2 ? t("andMore", { names: drivers.slice(0, 2).join(", "), count: drivers.length - 2 }) : drivers.join(", ")}</Label>
          <Label x={200} y={254}>{level === undefined ? "—" : t(`level.${Math.min(Math.max(level, 0), 3)}`)}</Label>
        </>
      )}
    </VisualFrame>
  );
}
