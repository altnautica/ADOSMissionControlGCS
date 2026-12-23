"use client";

/**
 * @module fc/workbench/page-checks
 * @description What a page's spec says about its values as a whole: what is
 * wrong with them, and what to ask before saving. The page shows it, and the
 * code that saves goes by the same answer.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { useSaveQuestionStore } from "@/stores/param-save-question-store";
import type { ParamWords } from "@/lib/fc/param-judgement";
import type { FcPageSpec, FcProblem, FcValues, FcVehicle } from "./page-spec";

export interface PageChecks {
  /** Why these values cannot be saved with these edits, or null. */
  problem: (values: FcValues, dirty: ReadonlySet<string>) => string | null;
  /** Asks the page's question, when it has one; false keeps the edits unsaved. */
  confirm: (values: FcValues, dirty: ReadonlySet<string>) => Promise<boolean>;
  /** A parameter's label and its values as the page writes them. */
  words: (param: string, values: FcValues) => ParamWords;
}

export function pageProblems(spec: FcPageSpec, values: FcValues, vehicle: FcVehicle): readonly FcProblem[] {
  const found = spec.problem?.(values, vehicle) ?? [];
  return "key" in found ? [found] : found;
}

/**
 * The problem that refuses a save of these edits. One the vehicle already had,
 * among parameters nobody touched, does not stand in the way of another edit.
 */
export function blockingProblem(problems: readonly FcProblem[], dirty: ReadonlySet<string>): FcProblem | undefined {
  if (dirty.size === 0) return undefined;
  return problems.find(({ params }) => !params || params.some((param) => dirty.has(param)));
}

export function usePageChecks(spec: FcPageSpec, vehicle: FcVehicle, words: PageChecks["words"]): PageChecks {
  const t = useTranslations("fcPages");
  return useMemo(() => ({
    problem: (values, dirty) => {
      const found = blockingProblem(pageProblems(spec, values, vehicle), dirty);
      return found ? t(found.key, found.values) : null;
    },
    confirm: async (values, dirty) => {
      const question = spec.confirm?.(values, dirty, vehicle);
      return !question || useSaveQuestionStore.getState().ask(t(question.key, question.values));
    },
    words,
  }), [spec, vehicle, words, t]);
}
