"use client";

/**
 * @module fc/sensors/RangefinderInstance
 * @description The fields of one ArduPilot rangefinder: type, analog pin,
 * range limits and orientation. The limits are metres on current releases and
 * centimetres before; both are shown in metres.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { ParamFields } from "../shared/use-param-fields";

interface RangefinderFieldsProps {
  /** Instance suffix: "1".."9" or "A". */
  instance: string;
  /** Selected driver; 0 is none. Undefined until read. */
  type: number | undefined;
  fields: ParamFields;
}

export function RangefinderFields({ instance, type, fields }: RangefinderFieldsProps) {
  const tr = useTranslations("fcPanels.sensorsPanel");
  const { number, choice } = fields;
  const limit = { min: 0, step: 0.01, unit: "m" };
  return (
    <>
      {choice(`RNGFND${instance}_TYPE`, tr("sensorType"))}
      {type !== undefined && type !== 0 && (
        <>
          {number(`RNGFND${instance}_PIN`, tr("analogPin"), { step: 1, min: -1, integer: true })}
          {number(`RNGFND${instance}_MIN`, tr("minDistance"), limit)}
          {number(`RNGFND${instance}_MAX`, tr("maxDistance"), limit)}
          {choice(`RNGFND${instance}_ORIENT`, tr("orientation"))}
        </>
      )}
    </>
  );
}
