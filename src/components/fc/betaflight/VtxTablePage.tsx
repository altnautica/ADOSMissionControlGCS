"use client";

/**
 * @module fc/betaflight/VtxTablePage
 * @description Betaflight's VTX table: the bands and power steps the video
 * transmitter in the craft can be set to. It has to match the transmitter, so
 * makers publish one for each model.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { TextCell } from "@/components/fc/msp/TextCell";
import { NumberCell, RemoveButton, TABLE, ToggleCell, removeAt, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { cn } from "@/lib/utils";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { BfVtxTable, MspVtxTableBand, MspVtxTablePowerLevel } from "@/lib/protocol/types/betaflight";

const EMPTY: BfVtxTable = { channels: 0, bands: [], powerLevels: [] };
/** VTX_TABLE_MAX_BANDS, _CHANNELS and _POWER_LEVELS. */
const MOST = 8;
const NAME_LENGTH = 8;
const LABEL_LENGTH = 3;
/** VTX_SETTINGS_MAX_FREQUENCY_MHZ. */
const HIGHEST_MHZ = 5999;

/** The board fills names up with spaces; they are not part of the name. */
const trimmed = (table: BfVtxTable): BfVtxTable => ({
  ...table,
  bands: table.bands.map((band) => ({ ...band, bandName: band.bandName.trimEnd() })),
  powerLevels: table.powerLevels.map((level) => ({ ...level, powerLabel: level.powerLabel.trimEnd() })),
});
const write = async (protocol: DroneProtocol, draft: BfVtxTable, saved: BfVtxTable) => accepted(await mspOf(protocol).setVtxTable(draft, saved));
const count = (draft: BfVtxTable, saved: BfVtxTable) =>
  countRows(draft.bands, saved.bands) + countRows(draft.powerLevels, saved.powerLevels) + (draft.channels === saved.channels ? 0 : 1);

export function VtxTablePage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const read = useCallback(async (protocol: DroneProtocol) => {
    const table = await mspOf(protocol).getVtxTable();
    if (!table) throw new Error(t("noVtxTable"));
    return trimmed(table);
  }, [t]);
  const { draft, setDraft, hasLoaded, page } = useDraftPage<BfVtxTable>({
    id: "bf-vtx-table", initial: EMPTY, read, write, count,
    problem: ({ bands, powerLevels }) => {
      const band = bands.findIndex((b) => !b.bandName || !b.bandLetter.trim());
      if (band >= 0) return t("bandUnnamed", { n: band + 1 });
      const level = powerLevels.findIndex((l) => !l.powerLabel);
      return level >= 0 ? t("levelUnnamed", { n: level + 1 }) : null;
    },
  });
  const { bands, powerLevels, channels } = draft;
  const locked = page.loading;
  const setBand = (i: number, patch: Partial<MspVtxTableBand>) => setDraft((d) => ({ ...d, bands: replaceAt(d.bands, i, patch) }));
  const setLevel = (i: number, patch: Partial<MspVtxTablePowerLevel>) => setDraft((d) => ({ ...d, powerLevels: replaceAt(d.powerLevels, i, patch) }));
  const resize = (next: number) => setDraft((d) => ({
    ...d, channels: next,
    bands: d.bands.map((b) => ({ ...b, frequencies: Array.from({ length: next }, (_, i) => b.frequencies[i] ?? 0) })),
  }));
  const state = hasLoaded ? "ready" : "loading";
  return (
    <FcPage id="bf-vtx-table" title={tPage("vtxTable")} help={tPage("vtxTableHelp")} {...page}>
      <div className="flex flex-col gap-3">
        <Card title={t("bands")} help={t("bandsHelp")} state={state} className="h-auto"
          trailing={<label className="flex w-32 items-center gap-2 text-xs text-text-tertiary">{t("channelsPerBand")}<NumberCell label={t("channelsPerBand")} value={channels} min={1} max={MOST} disabled={locked} onChange={resize} /></label>}>
          {bands.length > 0 && (
            <div className="overflow-x-auto">
              <table className={cn(TABLE, "border-spacing-x-1")}>
                <thead>
                  <tr>
                    <td colSpan={4} /><th colSpan={channels} scope="colgroup">{t("channelFrequencies")}</th>
                  </tr>
                  <tr>
                    <th className="w-6">#</th><th className="min-w-20">{t("bandName")}</th><th className="w-12">{t("bandLetter")}</th><th className="w-14">{t("factoryBand")}</th>
                    {Array.from({ length: channels }, (_, i) => <th key={i} className="min-w-10">{i + 1}</th>)}
                    <th className="w-8" />
                  </tr>
                </thead>
                <tbody>
                  {bands.map((band, i) => (
                    <tr key={i}>
                      <td className="font-mono text-text-tertiary">{i + 1}</td>
                      <td><TextCell upper label={`${t("bandName")} ${i + 1}`} value={band.bandName} length={NAME_LENGTH} disabled={locked} onChange={(bandName) => setBand(i, { bandName })} /></td>
                      <td><TextCell upper label={`${t("bandLetter")} ${i + 1}`} value={band.bandLetter.trim()} length={1} disabled={locked} onChange={(bandLetter) => setBand(i, { bandLetter })} /></td>
                      <td><ToggleCell label={`${t("factoryBand")} ${i + 1}`} checked={band.isFactoryBand} disabled={locked} onChange={(isFactoryBand) => setBand(i, { isFactoryBand })} /></td>
                      {band.frequencies.map((mhz, ch) => (
                        <td key={ch}>
                          <NumberCell label={t("frequencyOf", { band: band.bandName || i + 1, n: ch + 1 })} value={mhz} min={0} max={HIGHEST_MHZ} disabled={locked} className="px-1! text-2xs!"
                            onChange={(v) => setBand(i, { frequencies: band.frequencies.map((f, k) => (k === ch ? v : f)) })} />
                        </td>
                      ))}
                      <td><RemoveButton label={t("removeBand", { n: i + 1 })} disabled={locked} onClick={() => setDraft((d) => ({ ...d, bands: removeAt(d.bands, i) }))} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <Button variant="secondary" size="sm" className="mt-2 self-start" icon={<Plus size={13} />} disabled={locked || bands.length >= MOST}
            onClick={() => setDraft((d) => {
              const size = d.channels || MOST;
              return { ...d, channels: size, bands: [...d.bands, { bandNumber: d.bands.length + 1, bandName: "", bandLetter: "", isFactoryBand: false, frequencies: Array<number>(size).fill(0) }] };
            })}>
            {t("addBand")}
          </Button>
        </Card>
        <Card title={t("powerSteps")} help={t("powerStepsHelp")} state={state} className="h-auto">
          {powerLevels.length > 0 && (
            <table className={TABLE}>
              <thead><tr><th className="w-6">#</th><th>{t("stepLabel")}</th><th>{t("stepValue")}</th><th className="w-8" /></tr></thead>
              <tbody>
                {powerLevels.map((level, i) => (
                  <tr key={i}>
                    <td className="font-mono text-text-tertiary">{i + 1}</td>
                    <td><TextCell upper label={`${t("stepLabel")} ${i + 1}`} value={level.powerLabel} length={LABEL_LENGTH} disabled={locked} onChange={(powerLabel) => setLevel(i, { powerLabel })} /></td>
                    <td><NumberCell label={`${t("stepValue")} ${i + 1}`} value={level.powerValue} min={0} max={0xffff} disabled={locked} onChange={(powerValue) => setLevel(i, { powerValue })} /></td>
                    <td><RemoveButton label={t("removeStep", { n: i + 1 })} disabled={locked} onClick={() => setDraft((d) => ({ ...d, powerLevels: removeAt(d.powerLevels, i) }))} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <Button variant="secondary" size="sm" className="mt-2 self-start" icon={<Plus size={13} />} disabled={locked || powerLevels.length >= MOST}
            onClick={() => setDraft((d) => ({ ...d, powerLevels: [...d.powerLevels, { powerNumber: d.powerLevels.length + 1, powerValue: 0, powerLabel: "" }] }))}>
            {t("addStep")}
          </Button>
        </Card>
      </div>
    </FcPage>
  );
}
