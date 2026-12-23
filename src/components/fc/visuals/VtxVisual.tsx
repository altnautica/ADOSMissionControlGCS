"use client";

/**
 * @module fc/visuals/VtxVisual
 * @description The 5.8 GHz channel grid: every band and channel by its
 * frequency, the one in use marked, and a press to pick another. Betaflight
 * keeps the bands in a table of its own, whose order and frequencies differ.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import type { MspVtxTablePowerLevel } from "@/lib/protocol/types/betaflight";
import { cn } from "@/lib/utils";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import type { FcVisualProps } from "./types";
import { firstOf } from "./VisualFrame";

/** One band: its letter and its channels' frequencies, 0 for one that cannot be used. */
interface Band {
  name: string;
  mhz: readonly number[];
}

/** The bands iNav has built in, in the order it numbers them, from 1. */
const BUILT_IN: readonly Band[] = [
  { name: "A", mhz: [5865, 5845, 5825, 5805, 5785, 5765, 5745, 5725] },
  { name: "B", mhz: [5733, 5752, 5771, 5790, 5809, 5828, 5847, 5866] },
  { name: "E", mhz: [5705, 5685, 5665, 5645, 5885, 5905, 5925, 5945] },
  { name: "F", mhz: [5740, 5760, 5780, 5800, 5820, 5840, 5860, 5880] },
  { name: "R", mhz: [5658, 5695, 5732, 5769, 5806, 5843, 5880, 5917] },
];

/** iNav `vtx_frequency_group`: 0 is 5.8 GHz; the other groups have other channels. */
const GROUP_5G8 = 0;

interface VtxTable {
  /** Null while they are not known. */
  bands: readonly Band[] | null;
  /** The transmitter's own name for each power level; empty when it reports none. */
  levels: readonly MspVtxTablePowerLevel[];
}
const UNREAD: VtxTable = { bands: null, levels: [] };

function useVtxTable(): VtxTable {
  const protocol = useDroneManager(selectSelectedProtocol);
  const [table, setTable] = useState<{ from: object } & VtxTable | null>(null);
  useEffect(() => {
    const msp = protocol?.facets.msp;
    if (!msp) return;
    let current = true;
    const put = (patch: Partial<VtxTable>) => {
      if (current) setTable((now) => ({ ...UNREAD, ...(now?.from === protocol && now), ...patch, from: protocol }));
    };
    // A table that could not be read leaves the channel and the level as numbers.
    msp.getVtxTable().then((table) => put({ bands: table?.bands.map((b) => ({ name: b.bandLetter, mhz: b.frequencies })) ?? BUILT_IN }), () => undefined);
    msp.getVtxPowerLevels().then((levels) => put({ levels }), () => undefined);
    return () => { current = false; };
  }, [protocol]);
  return table?.from === protocol ? table : UNREAD;
}

export function VtxVisual({ values, set }: FcVisualProps) {
  const t = useTranslations("fcVisuals.vtx");
  const { bands, levels } = useVtxTable();
  const band = firstOf(values, "BF_VTX_BAND", "vtx_band");
  const channel = firstOf(values, "BF_VTX_CHANNEL", "vtx_channel");
  const power = firstOf(values, "BF_VTX_POWER", "vtx_power")?.value;
  const group = values.get("vtx_frequency_group");
  if (!band || !channel) return <p className="m-auto text-xs text-text-tertiary">{t("none")}</p>;
  if (group !== undefined && group !== GROUP_5G8) return <p className="m-auto text-xs text-text-tertiary">{t("otherGroup")}</p>;

  const picked = bands?.[band.value - 1];
  const direct = band.value === 0 ? values.get("BF_VTX_FREQUENCY") : undefined;
  const mhz = picked ? picked.mhz[channel.value - 1] || undefined : direct || undefined;
  const powerName = levels.find((l) => l.powerNumber === power)?.powerLabel.trim();
  return (
    <div className="flex h-full flex-col justify-center gap-3" role="group" aria-label={t("label", { mhz: mhz ?? "—" })}>
      <p className="flex items-baseline gap-2">
        <span className="font-mono text-2xl font-semibold text-text-primary">{mhz ?? "—"}</span>
        <span className="text-xs text-text-tertiary">MHz</span>
        <span className="ml-auto text-xs text-text-secondary">
          {picked ? t("channel", { name: `${picked.name}${channel.value}` }) : band.value === 0 ? t("direct") : t("bandChannel", { band: band.value, channel: channel.value })}
          {power !== undefined && ` · ${powerName ? t("power", { name: powerName }) : t("powerLevel", { n: power })}`}
        </span>
      </p>
      {bands?.length === 0 && <p className="text-xs text-text-tertiary">{t("noTable")}</p>}
      {bands && bands.length > 0 && <div className="grid gap-1" style={{ gridTemplateColumns: `1.75rem repeat(${bands[0].mhz.length}, minmax(0, 1fr))` }}>
        <span />
        {bands[0].mhz.map((_, i) => <span key={i} className="text-center text-2xs text-text-tertiary">{i + 1}</span>)}
        {bands.map((b, bi) => (
          <div key={bi} className="contents">
            <span className="self-center text-xs font-medium text-text-secondary"><span className="mr-1 font-mono text-2xs font-normal text-text-tertiary">{bi + 1}</span>{b.name}</span>
            {b.mhz.map((f, ci) => {
              if (f === 0) return <span key={ci} className="self-center text-center text-2xs text-text-tertiary">—</span>;
              const on = band.value === bi + 1 && channel.value === ci + 1;
              return (
                <button
                  key={ci}
                  type="button"
                  aria-pressed={on}
                  aria-label={t("pick", { name: `${b.name}${ci + 1}`, mhz: f })}
                  onClick={() => {
                    set(band.name, bi + 1);
                    set(channel.name, ci + 1);
                  }}
                  className={cn(
                    "h-8 cursor-pointer rounded-md font-mono text-2xs tabular-nums transition-colors duration-press focus-ring",
                    on ? "bg-accent-primary text-accent-foreground" : "bg-bg-tertiary text-text-secondary hover:bg-border-strong hover:text-text-primary",
                  )}
                >
                  {f}
                </button>
              );
            })}
          </div>
        ))}
      </div>}
      {levels.length > 0 && (
        <p className="flex flex-wrap gap-x-4 text-2xs text-text-tertiary">
          {levels.map((l) => <span key={l.powerNumber}>{t("powerIs", { n: l.powerNumber, name: l.powerLabel.trim() || l.powerValue })}</span>)}
        </p>
      )}
    </div>
  );
}
