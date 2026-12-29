"use client";

/**
 * @module AccessPointRadio
 * @description One radio of the ground station's access point: whether it is on
 * the air, who is on it, and its channel, width, standard and client limit.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { DraftInput, DraftSelect, useNumberError, type DraftProps } from "@/components/command/settings/DraftFields";
import type { ApRadio, ApUpdate } from "@/lib/api/ground-station/types";
import { cn } from "@/lib/utils";

/** What the node accepts: 2.4 GHz, and the 5 GHz channels free of radar. */
const CHANNELS = [...Array.from({ length: 13 }, (_, i) => i + 1), 36, 40, 44, 48, 149, 153, 157, 161, 165];
const WIDTHS = [20, 40, 80];
const STANDARDS = [
  { value: "n", label: "Wi-Fi 4 (802.11n)" },
  { value: "ac", label: "Wi-Fi 5 (802.11ac)" },
  { value: "ax", label: "Wi-Fi 6 (802.11ax)" },
];
const STATIONS = { type: "number", integer: true, min: 1, max: 128 } as const;

const fieldId = (radio: ApRadio, setting: string) => `ap.radio.${radio.id}.${setting}`;

/** The whole list with the edits in `values` applied, or null when no radio was
 * edited. */
export function editedRadios(radios: ApRadio[], values: Record<string, string>): ApUpdate["radios"] | null {
  let edited = false;
  const rows = radios.map((radio) => {
    const pick = (setting: string, current: string | number) => {
      const value = values[fieldId(radio, setting)];
      if (value === undefined) return String(current);
      edited = true;
      return value;
    };
    return {
      id: radio.id,
      match: radio.match,
      channel: Number(pick("channel", radio.channel)),
      width_mhz: Number(pick("width_mhz", radio.width_mhz)),
      standard: pick("standard", radio.standard) as "n" | "ac" | "ax",
      max_stations: Number(pick("max_stations", radio.max_stations)),
    };
  });
  return edited ? rows : null;
}

export function AccessPointRadio({
  radio,
  live,
  field,
}: {
  radio: ApRadio;
  /** The access point is switched on, so a radio that is down is a fault. */
  live: boolean;
  field: Pick<DraftProps, "group" | "confirm">;
}) {
  const t = useTranslations("hardware.wifiSection");
  const numberError = useNumberError();
  const down = live && !radio.up;
  return (
    <section className="mt-3 border-t border-border-default pt-2">
      <header className="flex items-baseline justify-between gap-2 text-xs">
        <h4 className="font-medium text-text-primary">{t("radio", { id: radio.id.toUpperCase() })}</h4>
        <span className={cn("text-2xs", down ? "text-status-warning" : "text-text-tertiary")}>
          {radio.up
            ? [radio.iface, radio.clients && t("clients", { count: radio.clients.length })].filter(Boolean).join(" · ")
            : t("radioDown")}
        </span>
      </header>
      {radio.error && <p className="mt-1 text-2xs text-status-warning">{radio.error}</p>}
      <DraftSelect
        {...field}
        id={fieldId(radio, "channel")}
        label={t("channel")}
        current={String(radio.channel)}
        options={CHANNELS.map((c) => ({ value: String(c), label: `CH ${c}` }))}
      />
      <DraftSelect
        {...field}
        id={fieldId(radio, "width_mhz")}
        label={t("width")}
        current={String(radio.width_mhz)}
        options={WIDTHS.map((w) => ({ value: String(w), label: `${w} MHz` }))}
      />
      <DraftSelect
        {...field}
        id={fieldId(radio, "standard")}
        label={t("standard")}
        current={radio.standard}
        options={STANDARDS}
      />
      <DraftInput
        {...field}
        numeric
        id={fieldId(radio, "max_stations")}
        label={t("maxClients")}
        current={String(radio.max_stations)}
        validate={(text) => numberError(text, STATIONS)}
      />
    </section>
  );
}
