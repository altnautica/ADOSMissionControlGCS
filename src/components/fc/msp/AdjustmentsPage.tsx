"use client";

/**
 * @module fc/msp/AdjustmentsPage
 * @description Settings a switch or dial changes in flight, for Betaflight and iNav.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { RemoveButton, Row, SelectCell, optionsFrom, replaceAt } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { AuxTracksVisual } from "@/components/fc/visuals/AuxTracksVisual";
import { useVehicle } from "@/components/fc/visuals/use-vehicle";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import type { DroneProtocol, MspAdjustmentRange } from "@/lib/protocol/types";
import { BF_ADJUSTMENTS, INAV_ADJUSTERS, INAV_ADJUSTMENTS } from "./adjustment-functions";
import { changedSlots } from "./changed-slots";
import { PwmRangeSlider, pwmToStep, stepToPwm } from "./PwmRangeSlider";
import { auxChannelCount, auxOptions, clearSlot, inUse, placeSlot } from "./range-slots";

interface Adjustments {
  /** Every slot of the vehicle's table. */
  slots: MspAdjustmentRange[];
  auxChannels: number;
}

const EMPTY: Adjustments = { slots: [], auxChannels: 0 };
const CLEARED: MspAdjustmentRange = { slotIndex: 0, auxChannelIndex: 0, rangeStart: 900, rangeEnd: 900, adjustmentFunction: 0, auxSwitchChannelIndex: 0 };
const ADJUSTERS = Array.from({ length: INAV_ADJUSTERS }, (_, i) => ({ value: String(i), label: String(i + 1) }));

const read = async (protocol: DroneProtocol): Promise<Adjustments> => ({
  slots: await mspOf(protocol).getAdjustmentRanges(),
  auxChannels: await auxChannelCount(protocol),
});
const write = async (protocol: DroneProtocol, draft: Adjustments, saved: Adjustments) =>
  accepted(await mspOf(protocol).setAdjustmentRanges(changedSlots(draft.slots, saved.slots)));
const count = (draft: Adjustments, saved: Adjustments) => countRows(draft.slots, saved.slots);

/** The number the fewest adjustments use, the lowest of them first. */
function freeAdjuster(used: readonly MspAdjustmentRange[]): number {
  const users = Array.from({ length: INAV_ADJUSTERS }, (_, n) => used.filter((r) => r.slotIndex === n).length);
  return users.indexOf(Math.min(...users));
}

export function AdjustmentsPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const inav = useVehicle().firmware === "inav";
  const functions: readonly string[] = inav ? INAV_ADJUSTMENTS : BF_ADJUSTMENTS;
  const rc = useFreshTelemetry("rc");
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Adjustments>({ id: "adjustments", initial: EMPTY, read, write, count });
  const rows = draft.slots.flatMap((r, slot) => (inUse(r) ? [{ r, slot, before: saved.slots[slot] }] : []));
  const channels = auxOptions(draft.auxChannels);
  const locked = page.loading || !hasLoaded;
  const setSlots = (next: (now: MspAdjustmentRange[]) => MspAdjustmentRange[]) => setDraft((d) => ({ ...d, slots: next(d.slots) }));
  const change = (slot: number, patch: Partial<MspAdjustmentRange>) => setSlots((now) => replaceAt(now, slot, patch));
  // Where the table carries a centre and a scale, a cleared slot has neither.
  const cleared = draft.slots[0]?.center === undefined ? CLEARED : { ...CLEARED, center: 0, scale: 0 };
  const add = () => setSlots((now) => placeSlot(now, { ...cleared, rangeStart: 1300, rangeEnd: 1700, slotIndex: inav ? freeAdjuster(now.filter(inUse)) : 0 }));
  const name = (r: MspAdjustmentRange) => functions[r.adjustmentFunction] ?? t("functionN", { n: r.adjustmentFunction });
  return (
    <FcPage
      id="adjustments"
      title={tPage("adjustments")}
      help={tPage("adjustmentsHelp")}
      visual={rows.length > 0 && <AuxTracksVisual ranges={rows.map(({ r, slot }) => ({ id: String(slot), aux: r.auxChannelIndex, from: r.rangeStart, to: r.rangeEnd, label: name(r) }))} />}
      {...page}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" icon={<Plus size={13} />} disabled={locked || rows.length >= draft.slots.length} onClick={add}>{t("addAdjustment")}</Button>
          <span className="text-xs text-text-tertiary">{t("used", { used: rows.length, max: draft.slots.length })}</span>
        </div>
        {!hasLoaded || rows.length === 0 ? (
          <Card state={hasLoaded ? "empty" : "loading"} emptyText={t("noAdjustments")} />
        ) : (
          <FcGroups count={rows.length}>
            {rows.map(({ r, slot, before }, i) => (
              <Card key={slot} title={name(r)} className="h-auto" trailing={<RemoveButton label={t("removeAdjustment", { n: i + 1 })} disabled={locked} onClick={() => setSlots((now) => clearSlot(now, slot, saved.slots, cleared))} />}>
                <Row label={t("changes")} changed={r.adjustmentFunction !== before?.adjustmentFunction}>
                  <SelectCell label={t("changesN", { n: i + 1 })} value={r.adjustmentFunction} options={optionsFrom(functions)} disabled={locked} onChange={(adjustmentFunction) => change(slot, { adjustmentFunction })} />
                </Row>
                <Row label={t("adjustWith")} changed={r.auxSwitchChannelIndex !== before?.auxSwitchChannelIndex}>
                  <SelectCell label={t("adjustWithN", { n: i + 1 })} value={r.auxSwitchChannelIndex} options={channels} disabled={locked} onChange={(auxSwitchChannelIndex) => change(slot, { auxSwitchChannelIndex })} />
                </Row>
                <Row label={t("activeWhile")} changed={r.auxChannelIndex !== before?.auxChannelIndex}>
                  <SelectCell label={t("activeWhileN", { n: i + 1 })} value={r.auxChannelIndex} options={channels} disabled={locked} onChange={(auxChannelIndex) => change(slot, { auxChannelIndex })} />
                </Row>
                {inav && (
                  <Row label={t("adjuster")} help={t("adjusterHelp")} changed={r.slotIndex !== before?.slotIndex}>
                    <SelectCell label={t("adjusterN", { n: i + 1 })} value={r.slotIndex} options={ADJUSTERS} disabled={locked} onChange={(slotIndex) => change(slot, { slotIndex })} />
                  </Row>
                )}
                <PwmRangeSlider name={name(r)} start={pwmToStep(r.rangeStart)} end={pwmToStep(r.rangeEnd)} activePwm={rc?.channels[r.auxChannelIndex + 4]} disabled={locked}
                  onChange={(start, end) => change(slot, { rangeStart: stepToPwm(start), rangeEnd: stepToPwm(end) })} />
              </Card>
            ))}
          </FcGroups>
        )}
      </div>
    </FcPage>
  );
}
