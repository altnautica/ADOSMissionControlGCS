"use client";

/**
 * @module fc/inav/programming/LogicConditionsPage
 * @description iNav's logic conditions: each slot in use with its operation, operands and
 * live result.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { SelectCell, TABLE, ToggleCell, replaceAt } from "@/components/fc/workbench/controls";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { countRows, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { isFreeLogicCondition } from "@/lib/inav/lc-placement";
import type { INavLogicCondition } from "@/lib/protocol/types/inav";
import { cn } from "@/lib/utils";
import { LOGIC_SLOTS, NO_CONDITIONS, readConditions, writeConditions } from "./logic-table";
import { OperandCell, VariableStrip, useProgramStatus } from "./operands";
import { LOGIC_OPERATION_OPTIONS } from "./programming-constants";


export function LogicConditionsPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  // Slots opened here that hold nothing yet.
  const [opened, setOpened] = useState<readonly number[]>([]);
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<INavLogicCondition[]>({
    id: "inav-logic-conditions", initial: NO_CONDITIONS, read: readConditions, write: writeConditions, count: countRows,
  });
  const status = useProgramStatus();
  const rows = draft.flatMap((condition, slot) =>
    (isFreeLogicCondition(condition) && isFreeLogicCondition(saved[slot] ?? condition) && !opened.includes(slot) ? [] : [{ condition, slot }]));
  const nextFree = draft.findIndex((c, slot) => isFreeLogicCondition(c) && !rows.some((r) => r.slot === slot));
  const locked = page.loading;
  const change = (slot: number, patch: Partial<INavLogicCondition>) => setDraft((d) => replaceAt(d, slot, patch));
  const activators = [
    { value: "-1", label: t("always") },
    ...Array.from({ length: LOGIC_SLOTS }, (_, i) => ({ value: String(i), label: t("whileCondition", { n: i }) })),
  ];
  return (
    <FcPage id="inav-logic-conditions" title={tPage("logicConditions")} help={tPage("logicConditionsHelp")} {...page}>
      <div className="flex flex-col gap-3">
        <VariableStrip values={status.variables} />
        <Card
          title={t("conditions")}
          state={!hasLoaded ? "loading" : rows.length === 0 ? "empty" : "ready"}
          emptyText={t("noConditions")}
          className="h-auto"
          trailing={
            <div className="flex items-center gap-3">
              <span className="text-xs text-text-tertiary">{t("used", { used: rows.length, max: LOGIC_SLOTS })}</span>
              <Button variant="secondary" size="sm" icon={<Plus size={13} />} disabled={locked || !hasLoaded || nextFree < 0}
                onClick={() => {
                  setOpened((o) => [...o, nextFree]);
                  change(nextFree, { enabled: true });
                }}>
                {t("addCondition")}
              </Button>
            </div>
          }
        >
          <div className="overflow-x-auto">
            <table className={TABLE}>
              <thead>
                <tr><th className="w-8">#</th><th className="w-12">{t("enabled")}</th><th>{t("activeWhile")}</th><th>{t("operation")}</th><th>A</th><th>B</th><th className="w-16">{t("result")}</th></tr>
              </thead>
              <tbody>
                {rows.map(({ condition: c, slot }) => {
                  const result = status.conditions?.[slot];
                  return (
                    <tr key={slot} className={cn(!c.enabled && "opacity-60")}>
                      <td className="font-mono text-text-tertiary">{slot}</td>
                      <td><ToggleCell label={t("enableCondition", { n: slot })} checked={c.enabled} disabled={locked} onChange={(enabled) => change(slot, { enabled })} /></td>
                      {/* A condition gated on itself never runs. */}
                      <td><SelectCell className="min-w-24" label={t("activatorOf", { n: slot })} value={c.activatorId} options={activators.filter((o) => o.value !== String(slot))} disabled={locked} onChange={(activatorId) => change(slot, { activatorId })} /></td>
                      <td><SelectCell className="min-w-36" label={t("operationOf", { n: slot })} value={c.operation} options={LOGIC_OPERATION_OPTIONS} disabled={locked} onChange={(operation) => change(slot, { operation })} /></td>
                      <td><OperandCell name={`A ${slot}`} type={c.operandAType} value={c.operandAValue} disabled={locked} onChange={(operandAType, operandAValue) => change(slot, { operandAType, operandAValue })} /></td>
                      <td><OperandCell name={`B ${slot}`} type={c.operandBType} value={c.operandBValue} disabled={locked} onChange={(operandBType, operandBValue) => change(slot, { operandBType, operandBValue })} /></td>
                      <td className="font-mono tabular-nums">
                        <span className={cn("mr-1.5 inline-block size-2 rounded-full", result ? "bg-status-success" : "bg-border-strong")} />
                        {result ?? "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Card>
      </div>
    </FcPage>
  );
}
