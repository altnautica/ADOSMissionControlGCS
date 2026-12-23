"use client";

/**
 * @module fc/inav/OutputMappingPage
 * @description What each of iNav's timer outputs drives, and the mode each timer is held
 * to. The assignment follows from the mixer and these modes.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { SelectCell, Row, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage, FcGroups } from "@/components/fc/workbench/FcPage";
import { changedSlots } from "@/components/fc/msp/changed-slots";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { PortsDiagram } from "@/components/fc/visuals/PortsVisual";
import { useOptionLabels } from "@/lib/i18n/option-labels";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavOutputMappingExt2Entry, INavTimerOutputModeEntry } from "@/lib/protocol/types/inav";
import { FeatureOffNotice } from "./FeatureOffNotice";
import { INAV_FEATURE } from "./inav-features";
import { TIMER_OUTPUT_MODE_OPTIONS, timerUsageLabel } from "./inav-output-mapping";


interface Outputs {
  mapping: INavOutputMappingExt2Entry[];
  modes: INavTimerOutputModeEntry[];
}

const EMPTY: Outputs = { mapping: [], modes: [] };

const read = async (protocol: DroneProtocol): Promise<Outputs> => {
  const inav = inavOf(protocol);
  const [mapping, modes] = await Promise.all([inav.getOutputMapping(), inav.getTimerOutputModes()]);
  return { mapping, modes };
};
const count = (draft: Outputs, saved: Outputs) => countRows(draft.modes, saved.modes);

export function OutputMappingPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const optionLabels = useOptionLabels();
  const write = useCallback(async (protocol: DroneProtocol, draft: Outputs, saved: Outputs) => {
    accepted(await inavOf(protocol).setTimerOutputMode(changedSlots(draft.modes, saved.modes).map(({ rule }) => rule)));
    noteRestartNeeded(protocol, t("timerModes"));
  }, [t]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Outputs>({ id: "inav-output-mapping", initial: EMPTY, read, write, count });
  const outputs = draft.mapping.map((entry, i) => {
    const timer = draft.modes.findIndex((m) => m.timerId === entry.timerId);
    return {
      id: `S${i + 1}`,
      use: entry.usageFlags === 0 ? null : timerUsageLabel(entry.usageFlags),
      detail: t("timer", { n: entry.timerId }),
      changed: timer >= 0 && draft.modes[timer].mode !== saved.modes[timer]?.mode,
    };
  });
  return (
    <FcPage id="inav-output-mapping" title={tPage("outputMapping")} help={tPage("outputMappingHelp")} visual={<PortsDiagram ports={outputs} />} {...page}>
      <div className="mb-3 empty:hidden"><FeatureOffNotice bit={INAV_FEATURE.OUTPUTS} /></div>
      <FcGroups count={2}>
        <Card title={t("timerModes")} help={t("timerModesHelp")} state={!hasLoaded ? "loading" : draft.modes.length === 0 ? "empty" : "ready"} emptyText={t("noTimers")} className="h-auto">
          {draft.modes.map((entry, i) => {
            const label = t("timer", { n: entry.timerId });
            return (
              <Row key={entry.timerId} label={label} changed={entry.mode !== saved.modes[i]?.mode}>
                <SelectCell label={label} value={entry.mode} options={optionLabels(TIMER_OUTPUT_MODE_OPTIONS)} disabled={page.loading}
                  onChange={(mode) => setDraft((d) => ({ ...d, modes: replaceAt(d.modes, i, { mode }) }))} />
              </Row>
            );
          })}
        </Card>
        <Card title={t("outputs")} state={!hasLoaded ? "loading" : outputs.length === 0 ? "empty" : "ready"} emptyText={t("noOutputs")} className="h-auto">
          {outputs.map((o) => (
            <div key={o.id} className="flex min-h-7 items-center gap-3 text-xs">
              <span className="w-8 font-mono text-text-tertiary">{o.id}</span>
              <span className={o.use ? "text-text-primary" : "text-text-tertiary"}>{o.use ?? t("unused")}</span>
              <span className="ml-auto text-text-tertiary">{o.detail}</span>
            </div>
          ))}
        </Card>
      </FcGroups>
    </FcPage>
  );
}
