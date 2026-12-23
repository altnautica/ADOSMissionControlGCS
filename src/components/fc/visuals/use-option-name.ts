"use client";

/**
 * @module fc/visuals/use-option-name
 * @description An option's name for a drawing, in the words the field beside it uses.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { optionLabel } from "@/lib/protocol/param-display";
import { useParamEnums } from "../shared/use-param-enums";

/** The name of a parameter's value; the bare number where the firmware does not name it. */
export function useOptionName(): (param: string, value: number) => string {
  const { enumValues } = useParamEnums(useParamMetadataMap());
  return useCallback((param, value) => optionLabel(enumValues(param), value) ?? String(value), [enumValues]);
}
