"use client";

/**
 * @module hardware/radio/AdapterHealthPills
 * @description The badge-row rendering of a radio adapter's self-reported
 * health, shared by every panel that shows a link's badge row.
 *
 * A badge row is exception-driven: it exists to interrupt, so it carries the
 * chipset identity and the states that need acting on, and stays quiet
 * otherwise. Quiet is not a claim of health here — the always-present labelled
 * surfaces (the radio health tiles, the ground-station link card) render the
 * ok and unknown states in full, so nothing has to read silence as good news.
 *
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { LinkChip } from "./LinkChip";
import { resolveAdapterInjection, resolveAdapterUsb } from "./adapter-health";

export interface AdapterHealthPillsProps {
  /** Chipset the node identified for its selected adapter. */
  chipset: string | null | undefined;
  /** The node's injection verdict. Null / undefined means it reported none. */
  injectionOk: boolean | null | undefined;
  /** The node's USB verdict. Null / undefined means it reported none. */
  usbDegraded: boolean | null | undefined;
  /** Enumerated USB link speed in Mbps, when reported. */
  usbSpeedMbps: number | null | undefined;
}

export function AdapterHealthPills({
  chipset,
  injectionOk,
  usbDegraded,
  usbSpeedMbps,
}: AdapterHealthPillsProps) {
  const t = useTranslations("hardware.radio");
  const injection = resolveAdapterInjection({ injectionOk, chipset });
  const usb = resolveAdapterUsb({ degraded: usbDegraded, speedMbps: usbSpeedMbps });

  return (
    <>
      {injection.state === "failed" ? (
        <LinkChip tone="error">{t("adapterNoInjection")}</LinkChip>
      ) : injection.chipset ? (
        <LinkChip>{t("adapterChipset", { chipset: injection.chipset })}</LinkChip>
      ) : null}
      {usb.state === "degraded" && (
        <LinkChip tone="error" title={t("adapterUsbDegradedHint")}>
          {usb.speedMbps != null
            ? t("adapterUsbDegradedSpeed", { speed: usb.speedMbps })
            : t("adapterUsbDegraded")}
        </LinkChip>
      )}
    </>
  );
}
