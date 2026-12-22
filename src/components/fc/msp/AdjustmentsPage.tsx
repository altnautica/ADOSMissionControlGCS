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
import { RemoveButton, Row, SelectCell, optionsFrom, removeAt, replaceAt } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { AuxTracksVisual } from "@/components/fc/visuals/AuxTracksVisual";
import { useVehicle } from "@/components/fc/visuals/use-vehicle";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import type { DroneProtocol, MspAdjustmentRange } from "@/lib/protocol/types";
import { ADJUSTMENT_SLOTS, BF_ADJUSTMENTS, INAV_ADJUSTMENTS } from "./adjustment-functions";
import { AUX_OPTIONS, PwmRangeSlider, pwmToStep, stepToPwm } from "./PwmRangeSlider";


const EMPTY: MspAdjustmentRange[] = [];
const NEW: MspAdjustmentRange = { slotIndex: 0, auxChannelIndex: 0, rangeStart: 1300, rangeEnd: 1700, adjustmentFunction: 0, auxSwitchChannelIndex: 0 };

const read = async (protocol: DroneProtocol) => (await mspOf(protocol).getAdjustmentRanges()).filter((r) => r.rangeStart < r.rangeEnd);
const write = async (protocol: DroneProtocol, draft: MspAdjustmentRange[]) => accepted(await mspOf(protocol).setAdjustmentRanges(draft));

export function AdjustmentsPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const inav = useVehicle().firmware === "inav";
  const functions: readonly string[] = inav ? INAV_ADJUSTMENTS : BF_ADJUSTMENTS;
  const slots = ADJUSTMENT_SLOTS[inav ? "inav" : "betaflight"];
  const rc = useFreshTelemetry("rc");
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<MspAdjustmentRange[]>({ id: "adjustments", initial: EMPTY, read, write, count: countRows });
  const locked = page.loading || !hasLoaded;
  const change = (i: number, patch: Partial<MspAdjustmentRange>) => setDraft((d) => replaceAt(d, i, patch));
  const name = (r: MspAdjustmentRange) => functions[r.adjustmentFunction] ?? t("functionN", { n: r.adjustmentFunction });
  return (
    <FcPage
      id="adjustments"
      title={tPage("adjustments")}
      help={tPage("adjustmentsHelp")}
      visual={<AuxTracksVisual ranges={draft.map((r, i) => ({ id: String(i), aux: r.auxChannelIndex, from: r.rangeStart, to: r.rangeEnd, label: name(r) }))} />}
      {...page}
    >
      <div className="flex flex-col gap-3">
        <div className="flex items-center gap-3">
          <Button variant="secondary" size="sm" icon={<Plus size={13} />} disabled={locked || draft.length >= slots} onClick={() => setDraft((d) => [...d, NEW])}>{t("addAdjustment")}</Button>
          <span className="text-xs text-text-tertiary">{t("used", { used: draft.length, max: slots })}</span>
        </div>
        {!hasLoaded || draft.length === 0 ? (
          <Card state={hasLoaded ? "empty" : "loading"} emptyText={t("noAdjustments")} />
        ) : (
          <FcGroups count={draft.length}>
            {draft.map((r, i) => (
              <Card key={i} title={name(r)} className="h-auto" trailing={<RemoveButton label={t("removeAdjustment", { n: i + 1 })} disabled={locked} onClick={() => setDraft((d) => removeAt(d, i))} />}>
                <Row label={t("changes")} changed={r.adjustmentFunction !== saved[i]?.adjustmentFunction}>
                  <SelectCell label={t("changesN", { n: i + 1 })} value={r.adjustmentFunction} options={optionsFrom(functions)} disabled={locked} onChange={(adjustmentFunction) => change(i, { adjustmentFunction })} />
                </Row>
                <Row label={t("adjustWith")} changed={r.auxSwitchChannelIndex !== saved[i]?.auxSwitchChannelIndex}>
                  <SelectCell label={t("adjustWithN", { n: i + 1 })} value={r.auxSwitchChannelIndex} options={AUX_OPTIONS} disabled={locked} onChange={(auxSwitchChannelIndex) => change(i, { auxSwitchChannelIndex })} />
                </Row>
                <Row label={t("activeWhile")} changed={r.auxChannelIndex !== saved[i]?.auxChannelIndex}>
                  <SelectCell label={t("activeWhileN", { n: i + 1 })} value={r.auxChannelIndex} options={AUX_OPTIONS} disabled={locked} onChange={(auxChannelIndex) => change(i, { auxChannelIndex })} />
                </Row>
                <PwmRangeSlider name={name(r)} start={pwmToStep(r.rangeStart)} end={pwmToStep(r.rangeEnd)} activePwm={rc?.channels[r.auxChannelIndex + 4]} disabled={locked}
                  onChange={(start, end) => change(i, { rangeStart: stepToPwm(start), rangeEnd: stepToPwm(end) })} />
              </Card>
            ))}
          </FcGroups>
        )}
      </div>
    </FcPage>
  );
}
