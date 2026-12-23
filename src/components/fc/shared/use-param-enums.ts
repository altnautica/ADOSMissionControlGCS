"use client";

/**
 * @module fc/shared/use-param-enums
 * @description The options and bits of a parameter for the connected vehicle:
 * from its firmware's metadata, else from the tables in `param-enum-fallbacks`,
 * without the options its release would ignore, in words an operator reads.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useParamLabel } from "@/hooks/use-param-label";
import { useReportedFirmware } from "@/hooks/use-param-metadata";
import { offeredOptions } from "@/lib/fc/option-versions";
import { readableOptions } from "@/lib/fc/option-words";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { resolveParamBitmask, resolveParamEnum } from "./param-enum-fallbacks";

export interface ParamEnums {
  enumValues: (param: string) => ReadonlyMap<number, string>;
  bitmaskBits: (param: string) => ReadonlyMap<number, string>;
}

export function useParamEnums(metadata: ReadonlyMap<string, ParamMetadata>): ParamEnums {
  const { paramName, firmwareType } = useParamLabel();
  const firmware = useReportedFirmware();
  const enumValues = useCallback(
    (param: string) => readableOptions(offeredOptions(paramName(param), resolveParamEnum(paramName(param), metadata, firmwareType), firmware)),
    [paramName, metadata, firmwareType, firmware],
  );
  const bitmaskBits = useCallback(
    (param: string) => readableOptions(offeredOptions(paramName(param), resolveParamBitmask(paramName(param), metadata, firmwareType), firmware)),
    [paramName, metadata, firmwareType, firmware],
  );
  return { enumValues, bitmaskBits };
}
