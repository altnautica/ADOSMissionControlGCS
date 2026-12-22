"use client";

/**
 * @module fc/msp/AuxModesPage
 * @description The modes switches turn on, for Betaflight and iNav: each mode with the
 * channel and pulse range that activates it.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { RemoveButton, SelectCell, removeAt, replaceAt } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { AuxTracksVisual } from "@/components/fc/visuals/AuxTracksVisual";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import type { DroneProtocol, MspModeBox, MspModeRange } from "@/lib/protocol/types";
import { AUX_OPTIONS, PwmRangeSlider, pwmToStep, stepToPwm } from "./PwmRangeSlider";


interface Modes {
  boxes: MspModeBox[];
  ranges: MspModeRange[];
}

const EMPTY: Modes = { boxes: [], ranges: [] };
/** MAX_MODE_ACTIVATION_CONDITION_COUNT, the same on both firmwares. */
const SLOTS = 20;

/** A slot is in use when it has a pulse range or follows another mode. */
const inUse = (r: MspModeRange) => r.rangeStart < r.rangeEnd || (r.linkedTo ?? 0) > 0;

const read = async (protocol: DroneProtocol): Promise<Modes> => {
  const msp = mspOf(protocol);
  const [boxes, slots] = await Promise.all([msp.getModeBoxes(), msp.getModeRanges()]);
  return { boxes, ranges: slots.filter(inUse) };
};
const write = async (protocol: DroneProtocol, draft: Modes) => accepted(await mspOf(protocol).setModeRanges(draft.ranges));
const count = (draft: Modes, saved: Modes) => countRows(draft.ranges, saved.ranges);

export function AuxModesPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const rc = useFreshTelemetry("rc");
  const [adding, setAdding] = useState("");
  const { draft, setDraft, hasLoaded, page } = useDraftPage<Modes>({ id: "aux-modes", initial: EMPTY, read, write, count });
  const { boxes, ranges } = draft;
  const locked = page.loading || !hasLoaded;
  const full = ranges.length >= SLOTS;
  const name = (id: number) => boxes.find((b) => b.id === id)?.name ?? t("modeN", { n: id });
  const setRanges = (next: (now: MspModeRange[]) => MspModeRange[]) => setDraft((d) => ({ ...d, ranges: next(d.ranges) }));
  const add = (boxId: number) => setRanges((now) => [...now, { boxId, auxChannel: 0, rangeStart: 1700, rangeEnd: 2100, modeLogic: 0, linkedTo: 0 }]);

  const modes = Map.groupBy(ranges.map((range, index) => ({ range, index })), ({ range }) => range.boxId);
  const free = boxes.filter((b) => !modes.has(b.id)).map((b) => ({ value: String(b.id), label: b.name }));
  const next = free.some((o) => o.value === adding) ? adding : (free[0]?.value ?? "");
  return (
    <FcPage
      id="aux-modes"
      title={tPage("auxModes")}
      help={tPage("auxModesHelp")}
      visual={
        <AuxTracksVisual ranges={ranges.flatMap((r, i) => (r.rangeStart < r.rangeEnd ? [{ id: String(i), aux: r.auxChannel, from: r.rangeStart, to: r.rangeEnd, label: name(r.boxId) }] : []))} />
      }
      {...page}
    >
      <div className="flex flex-col gap-3">
        <Card title={t("addMode")} className="h-auto" trailing={<span className="text-xs text-text-tertiary">{t("used", { used: ranges.length, max: SLOTS })}</span>}>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><Select ariaLabel={t("mode")} options={free} value={next} onChange={setAdding} searchable disabled={locked || free.length === 0} /></div>
            <Button variant="secondary" icon={<Plus size={13} />} disabled={locked || full || !next} onClick={() => add(Number(next))}>{t("add")}</Button>
          </div>
        </Card>
        {!hasLoaded || modes.size === 0 ? (
          <Card state={hasLoaded ? "empty" : "loading"} emptyText={t("noModes")} />
        ) : (
          <FcGroups count={modes.size}>
            {[...modes].map(([boxId, slots]) => (
              <Card
                key={boxId}
                title={name(boxId)}
                className="h-auto"
                trailing={<Button variant="ghost" size="icon" aria-label={t("addRange", { name: name(boxId) })} title={t("addRange", { name: name(boxId) })} disabled={locked || full} onClick={() => add(boxId)}><Plus size={13} /></Button>}
              >
                {slots.map(({ range, index }) => (
                  <div key={index} className="flex items-center gap-3 py-1.5">
                    {(range.linkedTo ?? 0) > 0 ? (
                      <span className="flex-1 text-xs text-text-secondary">{t("follows", { name: name(range.linkedTo ?? 0) })}</span>
                    ) : (
                      <>
                        <SelectCell className="w-24 flex-none" label={t("channelFor", { name: name(boxId) })} value={range.auxChannel} options={AUX_OPTIONS} disabled={locked}
                          onChange={(auxChannel) => setRanges((now) => replaceAt(now, index, { auxChannel }))} />
                        <PwmRangeSlider name={name(boxId)} start={pwmToStep(range.rangeStart)} end={pwmToStep(range.rangeEnd)} disabled={locked}
                          activePwm={rc?.channels[range.auxChannel + 4]}
                          onChange={(start, end) => setRanges((now) => replaceAt(now, index, { rangeStart: stepToPwm(start), rangeEnd: stepToPwm(end) }))} />
                      </>
                    )}
                    <RemoveButton label={t("removeRange", { name: name(boxId) })} disabled={locked} onClick={() => setRanges((now) => removeAt(now, index))} />
                  </div>
                ))}
              </Card>
            ))}
          </FcGroups>
        )}
      </div>
    </FcPage>
  );
}
