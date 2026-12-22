/**
 * @module history/detail/charts/use-field-names
 * @description The translated names of recorded telemetry channels and their
 * fields, for every chart and table that offers them.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";

/** Fields one channel spells differently from the others. */
const SAME_AS: Record<string, string> = { groundspeed: "groundSpeed", climb: "climbRate" };

export interface FieldNames {
  channel: (channel: string) => string;
  field: (channel: string, key: string) => string;
}

export function useFieldNames(): FieldNames {
  const t = useTranslations("history.telemetryFields");
  return useMemo(
    () => ({
      channel: (channel) => t(`channels.${channel}`),
      field: (channel, key) => {
        // Numbered outputs and inputs: `ch3` is number 3.
        if (channel === "rc") return t("rcField", { n: key.slice(2) });
        if (channel === "servoOutput") return t("servoField", { n: key.slice(2) });
        return t(`fields.${SAME_AS[key] ?? key}`);
      },
    }),
    [t],
  );
}

/** A name with its unit in brackets, when it has one. */
export function withUnit(name: string, unit: string | undefined): string {
  return unit ? `${name} (${unit})` : name;
}
