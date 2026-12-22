"use client";

/**
 * @module fc/inav/programming/GlobalVariablesPage
 * @description iNav's global variables live, with a value to set now. A set value lasts
 * until a condition writes the variable or the vehicle restarts.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { NumericField } from "@/components/ui/numeric-field";
import { useToast } from "@/components/ui/toast";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { FcPage } from "@/components/fc/workbench/FcPage";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { GVAR_COUNT, useProgramStatus } from "./operands";


export function GlobalVariablesPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const { toast } = useToast();
  const protocol = useDroneManager(selectSelectedProtocol);
  const { isArmed, lockMessage } = useArmedLock();
  const { variables } = useProgramStatus();
  const [drafts, setDrafts] = useState<Partial<Record<number, number>>>({});

  const apply = async (index: number, value: number) => {
    try {
      const result = await protocol?.facets.inav?.setGvar(index, value);
      if (!result?.success) return toast(result?.message ?? t("variableFailed"), "error");
      setDrafts((d) => ({ ...d, [index]: undefined }));
      toast(t("variableSet", { n: index, value }), "success");
    } catch (err) {
      toast(err instanceof Error ? err.message : t("variableFailed"), "error");
    }
  };
  return (
    <FcPage id="inav-global-variables" title={tPage("globalVariables")} help={tPage("globalVariablesHelp")}>
      <div className="grid gap-3 @min-[560px]:grid-cols-2 @min-[1000px]:grid-cols-4">
        {Array.from({ length: GVAR_COUNT }, (_, i) => {
          const value = variables?.[i];
          const draft = drafts[i] ?? value ?? 0;
          return (
            <Card key={i} title={`GVAR ${i}`}>
              <p className="mb-3 font-mono text-2xl font-semibold tabular-nums text-text-primary">{value ?? "—"}</p>
              <div className="flex items-center gap-2">
                <NumericField aria-label={t("newValue", { n: i })} value={draft} onCommit={(v) => setDrafts((d) => ({ ...d, [i]: Math.round(v) }))} disabled={isArmed || variables === null} />
                <Button variant="secondary" disabled={isArmed || variables === null} title={isArmed ? lockMessage : undefined} onClick={() => void apply(i, draft)}>{t("setNow")}</Button>
              </div>
            </Card>
          );
        })}
      </div>
    </FcPage>
  );
}
