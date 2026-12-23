"use client";

/**
 * @module fc/msp/AuxModesPage
 * @description The modes switches turn on, for Betaflight and iNav: each mode with the
 * channel and pulse range that activates it.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Link2, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { RemoveButton, SelectCell, replaceAt } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { AuxTracksVisual } from "@/components/fc/visuals/AuxTracksVisual";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import type { DroneProtocol, MspModeBox, MspModeRange } from "@/lib/protocol/types";
import { changedSlots } from "./changed-slots";
import { PwmRangeSlider, pwmToStep, stepToPwm } from "./PwmRangeSlider";
import { auxChannelCount, auxOptions, clearSlot, inUse, placeSlot } from "./range-slots";

interface Modes {
  boxes: MspModeBox[];
  /** Every slot of the vehicle's table. */
  slots: MspModeRange[];
  auxChannels: number;
}

const EMPTY: Modes = { boxes: [], slots: [], auxChannels: 0 };
const CLEARED: MspModeRange = { boxId: 0, auxChannel: 0, rangeStart: 900, rangeEnd: 900 };
/** The permanent id both firmwares give ARM, and what they report for a range whose mode they do not offer. */
const ARM = 0;

const read = async (protocol: DroneProtocol): Promise<Modes> => {
  const msp = mspOf(protocol);
  const [boxes, slots, auxChannels] = await Promise.all([msp.getModeBoxes(), msp.getModeRanges(), auxChannelCount(protocol)]);
  return { boxes, slots, auxChannels };
};
const write = async (protocol: DroneProtocol, draft: Modes, saved: Modes) =>
  accepted(await mspOf(protocol).setModeRanges(changedSlots(draft.slots, saved.slots)));
const count = (draft: Modes, saved: Modes) => countRows(draft.slots, saved.slots);

export function AuxModesPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const rc = useFreshTelemetry("rc");
  const [adding, setAdding] = useState("");
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Modes>({ id: "aux-modes", initial: EMPTY, read, write, count });
  const { boxes, slots } = draft;
  const rows = slots.flatMap((range, index) => (inUse(range) ? [{ range, index }] : []));
  // Betaflight alone joins ranges with AND and lets a mode follow another.
  const linkable = slots[0]?.modeLogic !== undefined;
  const cleared = linkable ? { ...CLEARED, modeLogic: 0, linkedTo: 0 } : CLEARED;
  const channels = auxOptions(draft.auxChannels);
  const locked = page.loading || !hasLoaded;
  const logic = [{ value: "0", label: t("logicOr") }, { value: "1", label: t("logicAnd") }];
  const full = rows.length >= slots.length;
  const name = (id: number) => boxes.find((b) => b.id === id)?.name ?? t("modeN", { n: id });
  const setSlots = (next: (now: MspModeRange[]) => MspModeRange[]) => setDraft((d) => ({ ...d, slots: next(d.slots) }));
  const change = (index: number, patch: Partial<MspModeRange>) => setSlots((now) => replaceAt(now, index, patch));
  const add = (boxId: number) => setSlots((now) => placeSlot(now, { ...cleared, boxId, rangeStart: 1700, rangeEnd: 2100 }));
  /** ARM cannot be followed: its number stands for "none". */
  const others = (boxId: number) => boxes.filter((b) => b.id !== boxId && b.id !== ARM).map((b) => ({ value: String(b.id), label: b.name }));
  const follow = (boxId: number) => setSlots((now) => placeSlot(now, { ...cleared, boxId, linkedTo: Number(others(boxId)[0].value) }));

  const modes = Map.groupBy(rows, ({ range }) => range.boxId);
  const free = boxes.filter((b) => !modes.has(b.id)).map((b) => ({ value: String(b.id), label: b.name }));
  const next = free.some((o) => o.value === adding) ? adding : (free[0]?.value ?? "");
  return (
    <FcPage
      id="aux-modes"
      title={tPage("auxModes")}
      help={tPage("auxModesHelp")}
      visual={
        <AuxTracksVisual ranges={rows.flatMap(({ range: r, index }) => (r.rangeStart < r.rangeEnd ? [{ id: String(index), aux: r.auxChannel, from: r.rangeStart, to: r.rangeEnd, label: name(r.boxId) }] : []))} />
      }
      {...page}
    >
      <div className="flex flex-col gap-3">
        <Card title={t("addMode")} className="h-auto" trailing={<span className="text-xs text-text-tertiary">{t("used", { used: rows.length, max: slots.length })}</span>}>
          <div className="flex items-center gap-2">
            <div className="min-w-0 flex-1"><Select ariaLabel={t("mode")} options={free} value={next} onChange={setAdding} searchable disabled={locked || free.length === 0} /></div>
            <Button variant="secondary" icon={<Plus size={13} />} disabled={locked || full || !next} onClick={() => add(Number(next))}>{t("add")}</Button>
          </div>
        </Card>
        {!hasLoaded || modes.size === 0 ? (
          <Card state={hasLoaded ? "empty" : "loading"} emptyText={t("noModes")} />
        ) : (
          <FcGroups count={modes.size}>
            {[...modes].map(([boxId, own]) => (
              <Card
                key={boxId}
                title={name(boxId)}
                className="h-auto"
                trailing={
                  <div className="flex items-center">
                    {linkable && others(boxId).length > 0 && <Button variant="ghost" size="icon" aria-label={t("addLink", { name: name(boxId) })} title={t("addLink", { name: name(boxId) })} disabled={locked || full} onClick={() => follow(boxId)}><Link2 size={13} /></Button>}
                    <Button variant="ghost" size="icon" aria-label={t("addRange", { name: name(boxId) })} title={t("addRange", { name: name(boxId) })} disabled={locked || full} onClick={() => add(boxId)}><Plus size={13} /></Button>
                  </div>
                }
              >
                {boxId === ARM && own.length > 1 && <p className="text-xs text-status-warning">{t("armRanges")}</p>}
                {own.map(({ range, index }) => (
                  <div key={index} className="flex items-center gap-3 py-1.5">
                    {(range.linkedTo ?? 0) > 0 ? (
                      <>
                        <span className="text-xs text-text-secondary">{t("follows")}</span>
                        <SelectCell label={t("followedBy", { name: name(boxId) })} value={range.linkedTo ?? 0} options={others(boxId)} disabled={locked} onChange={(linkedTo) => change(index, { linkedTo })} />
                      </>
                    ) : (
                      <>
                        <SelectCell className="w-24 flex-none" label={t("channelFor", { name: name(boxId) })} value={range.auxChannel} options={channels} disabled={locked}
                          onChange={(auxChannel) => change(index, { auxChannel })} />
                        <PwmRangeSlider name={name(boxId)} start={pwmToStep(range.rangeStart)} end={pwmToStep(range.rangeEnd)} disabled={locked}
                          activePwm={rc?.channels[range.auxChannel + 4]}
                          onChange={(start, end) => change(index, { rangeStart: stepToPwm(start), rangeEnd: stepToPwm(end) })} />
                      </>
                    )}
                    {linkable && own.length > 1 && (
                      <SelectCell className="w-20 flex-none" label={t("logicOf", { name: name(boxId) })} value={range.modeLogic ?? 0} options={logic} disabled={locked} onChange={(modeLogic) => change(index, { modeLogic })} />
                    )}
                    <RemoveButton label={t("removeRange", { name: name(boxId) })} disabled={locked} onClick={() => setSlots((now) => clearSlot(now, index, saved.slots, cleared))} />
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
