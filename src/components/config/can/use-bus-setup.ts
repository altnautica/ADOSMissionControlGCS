"use client";

/**
 * @module config/can/use-bus-setup
 * @description ArduPilot's CAN parameters as the page's groups: the two
 * ports with the protocol on each, and the bridge that lets a computer on USB
 * talk to the bus. What the vehicle does not have is left out.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import type { PageModel } from "@/components/fc/workbench/page-model";
import type { FcFieldSpec } from "@/components/fc/workbench/page-spec";
import { usePageFields, type PageField } from "@/components/fc/workbench/use-page-fields";
import { useParamPage } from "@/components/fc/workbench/use-param-page";
import { useVehicleParams } from "@/components/fc/workbench/use-vehicle-params";

const port = (n: number): FcFieldSpec[] => [
  { param: `CAN_P${n}_DRIVER`, label: "canDriver" },
  { param: `CAN_D${n}_PROTOCOL`, label: "protocol" },
  { param: `CAN_P${n}_BITRATE`, label: "canSpeed", unit: "kbit/s", scale: 0.001 },
  { param: `CAN_P${n}_FDBITRATE`, label: "canFdSpeed" },
  { param: `CAN_D${n}_UC_NODE`, label: "canOwnNode" },
  { param: `CAN_D${n}_UC_ESC_BM`, label: "canMotors" },
  { param: `CAN_D${n}_UC_SRV_BM`, label: "canServos" },
  { param: `CAN_D${n}_UC_OPTION`, label: "options" },
  { param: `CAN_P${n}_OPTIONS`, label: "canPortOptions" },
];

const GROUPS = {
  can1: port(1),
  can2: port(2),
  bridge: [
    { param: "CAN_SLCAN_CPORT", label: "canBridged" },
    { param: "CAN_SLCAN_SERNUM", label: "canBridgePort" },
    { param: "CAN_SLCAN_TIMOUT", label: "passTimeout", unit: "s" },
    { param: "CAN_SLCAN_SDELAY", label: "startDelay", unit: "s" },
  ],
} satisfies Record<string, FcFieldSpec[]>;

export type BusGroup = keyof typeof GROUPS;

const PARAMS = Object.values(GROUPS).flat().map((f) => f.param);

export interface BusSetup {
  model: PageModel;
  fields: Record<BusGroup, PageField[]>;
}

/** `enabled` is false for firmware that sets its bus up elsewhere; nothing is read then. */
export function useBusSetup(enabled: boolean): BusSetup {
  const metadata = useParamMetadataMap();
  const { values: known } = useVehicleParams();
  // ArduPilot lists a port's settings only once the port is on. Which names
  // exist does not change with a value, so the list is keyed by the names.
  const names = PARAMS.filter((p) => enabled && (!known || known.has(p))).join();
  const params = useMemo(() => (names ? names.split(",") : []), [names]);
  const model = useParamPage({ pageId: "can", params, known, metadata });
  const describe = usePageFields(metadata);
  const shown = (group: BusGroup) =>
    GROUPS[group]
      .filter(({ param }) => params.includes(param) && (model.values.has(param) || model.isUnread(param)))
      .map((spec) => describe(spec, model.values.get(spec.param)));
  return { model, fields: { can1: shown("can1"), can2: shown("can2"), bridge: shown("bridge") } };
}
