"use client";

/**
 * @module fc/inav/programming/ProgrammingPidPage
 * @description iNav's four programmable PID controllers with their live output.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { NumberCell, Row, ToggleCell, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { changedSlots } from "@/components/fc/msp/changed-slots";
import { accepted, countRows, inavOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { useLiveRead } from "@/components/fc/workbench/use-live-read";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavProgrammingPid } from "@/lib/protocol/types/inav";
import { OperandCell, VariableStrip, useProgramStatus } from "./operands";


const EMPTY: INavProgrammingPid[] = [];
/** The gains are 16-bit on the wire. */
const MAX_GAIN = 32_767;

const read = (protocol: DroneProtocol) => inavOf(protocol).downloadProgrammingPids();
const write = async (protocol: DroneProtocol, draft: INavProgrammingPid[], saved: INavProgrammingPid[]) =>
  accepted(await inavOf(protocol).uploadProgrammingPids(changedSlots(draft, saved)));

export function ProgrammingPidPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { draft, setDraft, hasLoaded, page } = useDraftPage<INavProgrammingPid[]>({ id: "inav-programming-pid", initial: EMPTY, read, write, count: countRows });
  const { variables } = useProgramStatus();
  const outputs = useLiveRead((protocol) => inavOf(protocol).downloadProgrammingPidStatus());
  const locked = page.loading;
  const change = (i: number, patch: Partial<INavProgrammingPid>) => setDraft((d) => replaceAt(d, i, patch));
  return (
    <FcPage id="inav-programming-pid" title={tPage("programmingPid")} help={tPage("programmingPidHelp")} {...page}>
      <div className="flex flex-col gap-3">
        <VariableStrip values={variables} />
        {!hasLoaded ? <Card state="loading" /> : (
          <div className="grid gap-3 @min-[760px]:grid-cols-2">
            {draft.map((pid, i) => (
              <Card key={i} title={`PID ${i}`} trailing={<ToggleCell label={t("enablePid", { n: i })} checked={pid.enabled} disabled={locked} onChange={(enabled) => change(i, { enabled })} />}>
                <p className="mb-2 flex items-baseline gap-2">
                  <span className="font-mono text-xl font-semibold tabular-nums text-text-primary">{outputs?.find((o) => o.id === i)?.output ?? "—"}</span>
                  <span className="text-xs text-text-tertiary">{t("output")}</span>
                </p>
                <Row label={t("setpoint")}><OperandCell name={`${t("setpoint")} ${i}`} type={pid.setpointType} value={pid.setpointValue} disabled={locked} onChange={(setpointType, setpointValue) => change(i, { setpointType, setpointValue })} /></Row>
                <Row label={t("measurement")}><OperandCell name={`${t("measurement")} ${i}`} type={pid.measurementType} value={pid.measurementValue} disabled={locked} onChange={(measurementType, measurementValue) => change(i, { measurementType, measurementValue })} /></Row>
                <div className="mt-1 grid grid-cols-4 gap-2">
                  {(["P", "I", "D", "FF"] as const).map((term) => (
                    <label key={term} className="text-2xs text-text-tertiary">
                      {term}
                      <NumberCell label={`${term} ${i}`} value={pid.gains[term]} min={0} max={MAX_GAIN} disabled={locked} onChange={(v) => change(i, { gains: { ...pid.gains, [term]: v } })} />
                    </label>
                  ))}
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </FcPage>
  );
}
