"use client";

/**
 * @module fc/px4/DdsAgentAddress
 * @description Where the DDS agent runs. PX4 stores the address as one signed
 * number; here it is typed as an address.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { parseAddress } from "@/components/fc/comms/NetworkFields";
import { FIELD_GRID } from "@/components/fc/workbench/FcPage";
import { NumberCell, Row } from "@/components/fc/workbench/controls";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import { Input } from "@/components/ui/input";
import { useSyncedDraft } from "@/hooks/use-synced-draft";

const ADDRESS = "UXRCE_DDS_AG_IP";
const PORT = "UXRCE_DDS_PRT";

/** "192.168.1.2" as the 32-bit signed number PX4 stores, first byte highest. */
export const packAddress = (bytes: readonly number[]): number => bytes.reduce((packed, byte) => (packed << 8) | byte, 0);
export const unpackAddress = (stored: number): string => [24, 16, 8, 0].map((shift) => (stored >>> shift) & 0xff).join(".");

export function DdsAgentAddress({ values, dirty, set }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const stored = values.get(ADDRESS);
  const port = values.get(PORT);
  const address = stored === undefined ? "" : unpackAddress(stored);
  const [draft, setDraft] = useSyncedDraft(address);
  const commit = () => {
    const bytes = parseAddress(draft);
    if (bytes) set(ADDRESS, packAddress(bytes));
    else setDraft(address);
  };
  return (
    <div className={FIELD_GRID}>
      <Row label={t("address")} changed={dirty.has(ADDRESS)}>
        <div className="w-full min-w-32" data-param={ADDRESS}>
          <Input
            aria-label={t("address")}
            inputMode="decimal"
            placeholder="0.0.0.0"
            className="font-mono"
            value={draft}
            disabled={stored === undefined}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commit}
            onKeyDown={(e) => {
              if (e.key === "Enter") commit();
            }}
          />
        </div>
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
