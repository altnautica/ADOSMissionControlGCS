"use client";

/**
 * @module fc/shared/use-param-enums
 * @description The options and bits of a parameter for the connected vehicle:
 * from its firmware's metadata, else from the tables in `param-enum-fallbacks`.
 * @license GPL-3.0-only
 */

import { useCallback } from "react";
import { useParamLabel } from "@/hooks/use-param-label";
import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { resolveParamBitmask, resolveParamEnum } from "./param-enum-fallbacks";

export interface ParamEnums {
  enumValues: (param: string) => ReadonlyMap<number, string>;
  bitmaskBits: (param: string) => ReadonlyMap<number, string>;
}

export function useParamEnums(metadata: ReadonlyMap<string, ParamMetadata>): ParamEnums {
  const { paramName, firmwareType } = useParamLabel();
  const enumValues = useCallback(
    (param: string) => resolveParamEnum(paramName(param), metadata, firmwareType),
    [paramName, metadata, firmwareType],
  );
  const bitmaskBits = useCallback(
    (param: string) => resolveParamBitmask(paramName(param), metadata, firmwareType),
    [paramName, metadata, firmwareType],
  );
  return { enumValues, bitmaskBits };
}
