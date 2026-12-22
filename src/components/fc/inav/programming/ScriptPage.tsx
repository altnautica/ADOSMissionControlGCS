"use client";

/**
 * @module fc/inav/programming/ScriptPage
 * @description A small expression language compiled into iNav's logic conditions. The
 * result goes into free slots of the vehicle's table, and is saved from here.
 * @license GPL-3.0-only
 */

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { TABLE } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { countRows, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { isFreeLogicCondition, placeLogicProgram } from "@/lib/inav/lc-placement";
import { compileToLogicConditions } from "@/lib/inav/lc-transpiler";
import type { INavLogicCondition } from "@/lib/protocol/types/inav";
import { NO_CONDITIONS, readConditions, writeConditions } from "./logic-table";
import { VariableStrip, useProgramStatus } from "./operands";
import { LOGIC_OPERATIONS } from "./programming-constants";


const EXAMPLE = [
  "// One statement a line: assign a variable, or write a condition.",
  "// gvar[N], rc[N], numbers,  + - * / %  > < >= <= ==  && || !",
  "gvar[0] = rc[6] > 1600",
  "gvar[1] = (gvar[0] * 10) + 5",
].join("\n");

const NAMES: Partial<Record<number, string>> = { 1: "rc", 4: "LC", 5: "gvar" };
const operand = (type: number, value: number) => (type === 0 ? String(value) : `${NAMES[type] ?? `T${type}`}[${value}]`);

export function ScriptPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { toast } = useToast();
  const [source, setSource] = useState(EXAMPLE);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<INavLogicCondition[]>({
    id: "inav-js-programming", initial: NO_CONDITIONS, read: readConditions, write: writeConditions, count: countRows,
  });
  const { variables } = useProgramStatus();
  const program = useMemo(() => compileToLogicConditions(source), [source]);
  const compiled = program.error ? [] : program.conditions.filter((c) => c.enabled);

  const place = () => {
    // Placed over what the vehicle holds, so pressing twice does not fill the table twice.
    const placed = placeLogicProgram(saved, compiled);
    if ("error" in placed) return toast(placed.error, "error");
    setDraft(placed.conditions);
    toast(t("scriptPlaced", { slots: placed.slots.join(", ") }), "success");
  };
  return (
    <FcPage id="inav-js-programming" title={tPage("script")} help={tPage("scriptHelp")} {...page}>
      <div className="flex flex-col gap-3">
        <VariableStrip values={variables} />
        <div className="grid gap-3 @min-[860px]:grid-cols-2">
          <Card title={t("script")} bodyClassName="flex flex-col gap-2">
            <textarea value={source} onChange={(e) => setSource(e.target.value)} spellCheck={false} rows={14} aria-label={t("script")}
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
