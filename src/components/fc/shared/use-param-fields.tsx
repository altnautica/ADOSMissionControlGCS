"use client";

/**
 * @module fc/shared/use-param-fields
 * @description Builds the labelled fields of a page that lays its own sections
 * out. Every field takes the parameter's current name, binds to the spelling
 * the vehicle has, and shows a parameter the vehicle did not report as not
 * present instead of as an editable stand-in.
 * @license GPL-3.0-only
 */

import type { ComponentProps, ReactNode } from "react";
import type { Input } from "@/components/ui/input";
import { useParamLabel } from "@/hooks/use-param-label";
import { resolveParamName } from "@/lib/fc/param-renames";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { ParamFieldLabel } from "../parameters/ParamFieldLabel";
import { StarredParam } from "../parameters/ParamStar";
import { ParamEnumSelect, useParamEnums, type ParamEnums } from "./ParamEnumSelect";
import { ParamNumberField } from "./ParamNumberInput";

interface FieldPage {
  params: ReadonlyMap<string, number>;
  hasLoaded: boolean;
  setLocalValue: (name: string, value: number) => void;
}

interface FieldOptions {
  /** Offer the favourite star. */
  star?: boolean;
  disabled?: boolean;
}

type NumberOptions = FieldOptions &
  Pick<ComponentProps<typeof Input>, "min" | "max" | "step" | "unit" | "className"> & {
    /** Displayed units per stored unit. */
    scale?: number;
    integer?: boolean;
  };

export interface ParamFields {
  /** Label for a "NAME — text" pair, with the native name and its metadata. */
  lbl: (raw: string) => ReactNode;
  number: (current: string, text: string, options?: NumberOptions) => ReactNode;
  choice: (current: string, text: string, options?: FieldOptions) => ReactNode;
  enumValues: ParamEnums["enumValues"];
  bitmaskBits: ParamEnums["bitmaskBits"];
}

export function useParamFields({ params, hasLoaded, setLocalValue }: FieldPage, metadata: Map<string, ParamMetadata>): ParamFields {
  const { label: nativeLabel } = useParamLabel();
  const { enumValues, bitmaskBits } = useParamEnums(metadata);

  const lbl = (raw: string) => <ParamFieldLabel raw={nativeLabel(raw)} metadata={metadata} />;
  const starred = (name: string, star: boolean | undefined, field: ReactNode) =>
    star ? <StarredParam key={name} param={name}>{field}</StarredParam> : field;

  const number: ParamFields["number"] = (current, text, { star, scale = 1, ...input } = {}) => {
    const { name, perCurrent } = resolveParamName(current, params);
    return starred(name, star, (
      <ParamNumberField
        key={name}
        {...input}
        label={lbl(`${name} — ${text}`)}
        value={params.get(name)}
        loaded={hasLoaded}
        scale={scale / perCurrent}
        onStage={(v) => setLocalValue(name, v)}
      />
    ));
  };

  const choice: ParamFields["choice"] = (current, text, { star, disabled } = {}) => {
    const { name } = resolveParamName(current, params);
    return starred(name, star, (
      <ParamEnumSelect
        key={name}
        label={lbl(`${name} — ${text}`)}
        values={enumValues(name)}
        value={params.get(name)}
        loaded={hasLoaded}
        disabled={disabled}
        onChange={(v) => setLocalValue(name, v)}
      />
    ));
  };

  return { lbl, number, choice, enumValues, bitmaskBits };
}
