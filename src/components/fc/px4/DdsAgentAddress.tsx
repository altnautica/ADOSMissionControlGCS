"use client";

/**
 * @module fc/px4/DdsAgentAddress
 * @description Where the DDS agent runs. PX4 stores the address as one signed
 * number; here it is typed as an address.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { AddressBox } from "@/components/fc/comms/NetworkFields";
import { FIELD_GRID } from "@/components/fc/workbench/FcPage";
import { NumberCell, Row } from "@/components/fc/workbench/controls";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";

const ADDRESS = "UXRCE_DDS_AG_IP";
const PORT = "UXRCE_DDS_PRT";

/** "192.168.1.2" as the 32-bit signed number PX4 stores, first byte highest. */
export const packAddress = (bytes: readonly number[]): number => bytes.reduce((packed, byte) => (packed << 8) | byte, 0);
export const unpackAddress = (stored: number): string => [24, 16, 8, 0].map((shift) => (stored >>> shift) & 0xff).join(".");

export function DdsAgentAddress({ values, dirty, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const stored = values.get(ADDRESS);
  const port = values.get(PORT);
  return (
    <div className={FIELD_GRID}>
      <Row label={t("address")} changed={dirty.has(ADDRESS)}>
        <AddressBox label={t("address")} address={stored === undefined ? null : unpackAddress(stored)} param={ADDRESS} onAddress={(bytes) => set(ADDRESS, packAddress(bytes))} />
      </Row>
      {port !== undefined && (
        <Row label={t("portNumber")} changed={dirty.has(PORT)}>
          <div className="w-full" data-param={PORT}>
            <NumberCell label={t("portNumber")} min={0} max={65535} value={port} onChange={(v) => set(PORT, v)} />
          </div>
        </Row>
      )}
    </div>
  );
}
