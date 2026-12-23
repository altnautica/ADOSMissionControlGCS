"use client";

/**
 * @module fc/inav/ServosPage
 * @description Travel limits, centre and rate of iNav's servo outputs.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { NumberCell, TABLE, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { changedSlots } from "@/components/fc/msp/changed-slots";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { OutputBarsDrawing } from "@/components/fc/visuals/OutputsVisual";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavServoConfig } from "@/lib/protocol/types/inav";
import { FeatureOffNotice } from "./FeatureOffNotice";
import { INAV_FEATURE } from "./inav-features";


const EMPTY: INavServoConfig[] = [];
/** `SERVO_OUTPUT_MIN` and `SERVO_OUTPUT_MAX`. */
const PULSE = { min: 500, max: 2500 };
const RATE = 125;
/** The drawing has room for this many bars. */
const DRAWN = 16;

const read = (protocol: DroneProtocol) => inavOf(protocol).getServoConfigs();
const write = async (protocol: DroneProtocol, draft: INavServoConfig[], saved: INavServoConfig[]) =>
  accepted(await inavOf(protocol).setServoConfigs(changedSlots(draft, saved)));

export function ServosPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { draft, setDraft, hasLoaded, page } = useDraftPage<INavServoConfig[]>({
    id: "inav-servos", initial: EMPTY, read, write, count: countRows,
    problem: (servos) => {
      const wrong = servos.findIndex((s) => !(s.min <= s.middle && s.middle <= s.max));
      return wrong < 0 ? null : t("servoOrder", { n: wrong });
    },
  });
  const pulses = [["min", t("minimum")], ["middle", t("centre")], ["max", t("maximum")]] as const;
  return (
    <FcPage
      id="inav-servos"
      title={tPage("servos")}
      help={tPage("servosHelp")}
      visual={<OutputBarsDrawing reported={false} outputs={draft.slice(0, DRAWN).map((s, n) => ({ n, min: s.min, trim: s.middle, max: s.max }))} />}
      {...page}
    >
      <div className="mb-3 empty:hidden"><FeatureOffNotice bit={INAV_FEATURE.OUTPUTS} /></div>
      <Card title={t("servoLimits")} state={!hasLoaded ? "loading" : draft.length === 0 ? "empty" : "ready"} emptyText={t("noServos")} className="h-auto">
        <table className={TABLE}>
          <thead>
            <tr><th className="w-14">{t("servo")}</th>{pulses.map(([key, name]) => <th key={key}>{name} (µs)</th>)}<th>{t("rate")} (%)</th></tr>
          </thead>
          <tbody>
            {draft.map((servo, i) => (
              <tr key={i}>
                <td className="font-mono text-text-tertiary">{i}</td>
                {pulses.map(([key, name]) => (
                  <td key={key}>
                    <NumberCell label={`${name} ${i}`} value={servo[key]} min={PULSE.min} max={PULSE.max} step={5} disabled={page.loading}
                      onChange={(v) => setDraft((d) => replaceAt(d, i, { [key]: v }))} />
                  </td>
                ))}
                <td>
                  <NumberCell label={`${t("rate")} ${i}`} value={servo.rate} min={-RATE} max={RATE} disabled={page.loading}
                    onChange={(rate) => setDraft((d) => replaceAt(d, i, { rate }))} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </FcPage>
  );
}
