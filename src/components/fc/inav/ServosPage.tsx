"use client";

/**
 * @module fc/inav/ServosPage
 * @description Travel limits, centre and rate of iNav's servo outputs.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { NumberCell, TABLE, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { changedSlots } from "@/components/fc/msp/changed-slots";
import { NO_SETTINGS, heldChanges, readHeld, useHeldFields, type HeldSettings } from "@/components/fc/msp/held-fields";
import { inavServoFields } from "@/components/fc/pages/inav-table-fields";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { OutputBarsDrawing } from "@/components/fc/visuals/OutputsVisual";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavServoConfig } from "@/lib/protocol/types/inav";
import { FeatureOffNotice } from "./FeatureOffNotice";
import { INAV_FEATURE } from "./inav-features";


interface Servos {
  servos: INavServoConfig[];
  held: HeldSettings;
}
const EMPTY: Servos = { servos: [], held: NO_SETTINGS };
/** `SERVO_OUTPUT_MIN` and `SERVO_OUTPUT_MAX`. */
const PULSE = { min: 500, max: 2500 };
const RATE = 125;
/** The drawing has room for this many bars. */
const DRAWN = 16;

const read = async (protocol: DroneProtocol): Promise<Servos> => ({
  servos: await inavOf(protocol).getServoConfigs(), held: await readHeld(protocol, inavServoFields),
});
const count = (draft: Servos, saved: Servos) => countRows(draft.servos, saved.servos) + heldChanges(draft.held, saved.held);

export function ServosPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const fields = useHeldFields(inavServoFields);
  const write = useCallback(async (protocol: DroneProtocol, draft: Servos, saved: Servos) => {
    await fields.write(protocol, draft.held, saved.held);
    const changes = changedSlots(draft.servos, saved.servos);
    if (changes.length > 0) accepted(await inavOf(protocol).setServoConfigs(changes));
  }, [fields]);
  const { draft: { servos, held }, saved, setDraft, hasLoaded, page } = useDraftPage<Servos>({
    id: "inav-servos", initial: EMPTY, read, write, count,
    problem: ({ servos, held }, before) => {
      const wrong = servos.findIndex((s) => !(s.min <= s.middle && s.middle <= s.max));
      return wrong < 0 ? fields.problem(held, before.held) : t("servoOrder", { n: wrong });
    },
  });
  const change = (index: number, patch: Partial<INavServoConfig>) => setDraft((d) => ({ ...d, servos: replaceAt(d.servos, index, patch) }));
  const pulses = [["min", t("minimum")], ["middle", t("centre")], ["max", t("maximum")]] as const;
  return (
    <FcPage
      id="inav-servos"
      title={tPage("servos")}
      help={tPage("servosHelp")}
      visual={<OutputBarsDrawing reported={false} outputs={servos.slice(0, DRAWN).map((s, n) => ({ n, min: s.min, trim: s.middle, max: s.max }))} />}
      {...page}
    >
      <div className="flex flex-col gap-3">
        <div className="empty:hidden"><FeatureOffNotice bit={INAV_FEATURE.OUTPUTS} /></div>
        <Card title={t("servoLimits")} state={!hasLoaded ? "loading" : servos.length === 0 ? "empty" : "ready"} emptyText={t("noServos")} className="h-auto">
          <table className={TABLE}>
            <thead>
              <tr><th className="w-14">{t("servo")}</th>{pulses.map(([key, name]) => <th key={key}>{name} (µs)</th>)}<th>{t("rate")} (%)</th></tr>
            </thead>
            <tbody>
              {servos.map((servo, i) => (
                <tr key={i}>
                  <td className="font-mono text-text-tertiary">{i}</td>
                  {pulses.map(([key, name]) => (
                    <td key={key}>
                      <NumberCell label={`${name} ${i}`} value={servo[key]} min={PULSE.min} max={PULSE.max} step={5} disabled={page.loading}
                        onChange={(v) => change(i, { [key]: v })} />
                    </td>
                  ))}
                  <td>
                    <NumberCell label={`${t("rate")} ${i}`} value={servo.rate} min={-RATE} max={RATE} disabled={page.loading}
                      onChange={(rate) => change(i, { rate })} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
        {fields.cards(held, saved.held, page.loading, (next) => setDraft((d) => ({ ...d, held: next(d.held) })))}
      </div>
    </FcPage>
  );
}
