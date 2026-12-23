"use client";

/**
 * @module fc/inav/programming/ScriptPage
 * @description A small expression language compiled into iNav's logic conditions. The
 * result goes into free slots of the vehicle's table, and is saved from here.
 * A program placed before gives up its slots first: two versions of it would
 * write the same variables.
 * @license GPL-3.0-only
 */

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { TABLE } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { countRows, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { isFreeLogicCondition, placeLogicProgram, withoutProgram, type PlacedCondition } from "@/lib/inav/lc-placement";
import { compileToLogicConditions } from "@/lib/inav/lc-transpiler";
import { loadScript, saveScript } from "@/lib/inav/script-store";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { INavLogicCondition } from "@/lib/protocol/types/inav";
import { useDroneManager } from "@/stores/drone-manager";
import { NO_CONDITIONS, readConditions, writeConditions } from "./logic-table";
import { VariableStrip, useProgramStatus } from "./operands";
import { LOGIC_OPERATIONS } from "./programming-constants";


const EXAMPLE = [
  "// One statement a line: assign a variable, or write a condition.",
  "// gvar[N], rc[N], whole numbers,  + - * / %  > < >= <= ==  && || !",
  "gvar[0] = rc[6] > 1600",
  "gvar[1] = (gvar[0] * 10) + 5",
].join("\n");

const NAMES: Partial<Record<number, string>> = { 1: "rc", 4: "LC", 5: "gvar" };
const operand = (type: number, value: number) => (type === 0 ? String(value) : `${NAMES[type] ?? `T${type}`}[${value}]`);

/** One aircraft's program is never shown for another. */
export function ScriptPage() {
  const droneId = useDroneManager((s) => s.selectedDroneId);
  return <AircraftScript key={droneId} droneId={droneId} />;
}

function AircraftScript({ droneId }: { droneId: string | null }) {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { toast } = useToast();
  const [source, setSource] = useState(EXAMPLE);
  /** The conditions the aircraft holds from this page, and the ones a save would give it. */
  const placed = useRef<readonly PlacedCondition[]>([]);
  const pending = useRef<readonly PlacedCondition[] | null>(null);
  const typed = useRef(false);
  const keep = useCallback((text: string) => {
    // Without storage the program lasts as long as the page.
    if (droneId) void saveScript(droneId, { source: text, placed: placed.current }).catch(() => undefined);
  }, [droneId]);
  useEffect(() => {
    let current = true;
    if (droneId) {
      void loadScript(droneId).then((stored) => {
        if (!current || !stored) return;
        placed.current = stored.placed;
        if (!typed.current) setSource(stored.source);
      }).catch(() => undefined);
    }
    return () => { current = false; };
  }, [droneId]);
  const sourceRef = useRef(source);
  useEffect(() => { sourceRef.current = source; });
  const write = useCallback(async (protocol: DroneProtocol, next: INavLogicCondition[], before: INavLogicCondition[]) => {
    await writeConditions(protocol, next, before);
    if (pending.current === null) return;
    placed.current = pending.current;
    pending.current = null;
    keep(sourceRef.current);
  }, [keep]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<INavLogicCondition[]>({
    id: "inav-js-programming", initial: NO_CONDITIONS, read: readConditions, write, count: countRows,
  });
  const { variables } = useProgramStatus();
  const program = useMemo(() => compileToLogicConditions(source), [source]);
  const compiled = program.error ? [] : program.conditions.filter((c) => c.enabled);

  const place = () => {
    // Placed over what the vehicle holds, so pressing twice does not fill the table twice.
    const result = placeLogicProgram(withoutProgram(saved, placed.current), compiled);
    if ("error" in result) return toast(result.error, "error");
    pending.current = result.slots.map((index) => ({ index, rule: result.conditions[index] }));
    setDraft(result.conditions);
    toast(t("scriptPlaced", { slots: result.slots.join(", ") }), "success");
  };
  return (
    <FcPage id="inav-js-programming" title={tPage("script")} help={tPage("scriptHelp")} {...page}>
      <div className="flex flex-col gap-3">
        <VariableStrip values={variables} />
        <div className="grid gap-3 @min-[860px]:grid-cols-2">
          <Card title={t("script")} bodyClassName="flex flex-col gap-2">
            <textarea value={source} onChange={(e) => {
              typed.current = true;
              setSource(e.target.value);
              keep(e.target.value);
            }} spellCheck={false} rows={14} aria-label={t("script")}
              className="w-full flex-1 resize-y rounded-md border border-border-default bg-bg-tertiary p-3 font-mono text-xs text-text-primary focus-ring" />
            {program.error && <p role="alert" className="font-mono text-xs text-status-error">{program.error}</p>}
          </Card>
          <Card
            title={t("compiled")}
            state={compiled.length === 0 ? "empty" : "ready"}
            emptyText={t("nothingCompiled")}
            trailing={<Button variant="primary" size="sm" disabled={!hasLoaded || page.loading || compiled.length === 0} onClick={place}>{t("placeScript")}</Button>}
          >
            <table className={TABLE}>
              <thead><tr><th className="w-8">#</th><th>{t("operation")}</th><th>A</th><th>B</th></tr></thead>
              <tbody className="font-mono">
                {compiled.map((c, i) => (
                  <tr key={i}>
                    <td className="text-text-tertiary">{i}</td>
                    <td className="text-text-primary">{LOGIC_OPERATIONS[c.operation] ?? c.operation}</td>
                    <td>{operand(c.operandAType, c.operandAValue)}</td>
                    <td>{operand(c.operandBType, c.operandBValue)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {hasLoaded && <p className="mt-2 text-xs text-text-tertiary">{t("freeSlots", { count: draft.filter(isFreeLogicCondition).length })}</p>}
          </Card>
        </div>
      </div>
    </FcPage>
  );
}
