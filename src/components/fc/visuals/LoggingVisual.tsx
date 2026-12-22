"use client";

/**
 * @module fc/visuals/LoggingVisual
 * @description One flight from power on to power off, with the part the
 * vehicle records, and where the recording goes.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame } from "./VisualFrame";

/** Moments of a flight: where each stands on the line. */
const MOMENTS = { powerOn: 40, arm: 130, disarm: 270, powerOff: 360 } as const;
type Moment = keyof typeof MOMENTS;

interface Recording {
  /** Null when nothing is recorded; undefined when the vehicle did not say, or a stick decides. */
  span: readonly [Moment, Moment] | null | undefined;
  /** An `fcVisuals.logging.rule` key; without one the vehicle did not say. */
  rule?: string;
}

function LoggingDrawing({ recording: { span, rule }, places }: {
  recording: Recording;
  places: readonly { name: string; on: boolean; detail?: string }[];
}) {
  const t = useTranslations("fcVisuals.logging");
  const says = rule ? t(`rule.${rule}`) : t("unknown");
  const wide = 360 / Math.max(places.length, 1);
  return (
    <VisualFrame label={`${t("label")}: ${says}`}>
      <Label x={200} y={36} size={14} tone="ink">{says}</Label>
      <path d="M40 104H360" className="stroke-border-strong" strokeWidth={4} strokeLinecap="round" />
      {span && <path d={`M${MOMENTS[span[0]]} 104H${MOMENTS[span[1]]}`} className="stroke-accent-primary" strokeWidth={14} strokeLinecap="round" />}
      {(Object.keys(MOMENTS) as Moment[]).map((moment) => (
        <g key={moment}>
          <circle cx={MOMENTS[moment]} cy={104} r={5} className="fill-text-primary" />
          <Label x={MOMENTS[moment]} y={134}>{t(moment)}</Label>
        </g>
      ))}
      {places.map(({ name, on, detail }, i) => {
        const x = 20 + wide * (i + 0.5);
        return (
          <g key={name} className={on ? undefined : "opacity-50"}>
            <rect x={x - wide / 2 + 5} y={184} width={wide - 10} height={72} rx={8} className={on ? "fill-accent-primary/15 stroke-accent-primary" : "fill-bg-tertiary/60 stroke-border-strong"} />
            <Label x={x} y={210} size={12} tone="ink">{name}</Label>
            <Label x={x} y={232}>{on ? (detail ?? t("on")) : t("off")}</Label>
          </g>
        );
      })}
    </VisualFrame>
  );
}

/** LOG_BACKEND_TYPE bits, with the rate limit of each. */
const BACKENDS = [
  { bit: 0, key: "card", rate: "LOG_FILE_RATEMAX" },
  { bit: 2, key: "chip", rate: "LOG_BLK_RATEMAX" },
  { bit: 1, key: "link", rate: "LOG_MAV_RATEMAX" },
] as const;

/** By LOG_DISARMED. */
const WHILE_DISARMED: readonly Recording[] = [
  { span: ["arm", "disarm"], rule: "armed" },
  { span: ["powerOn", "powerOff"], rule: "always" },
  { span: ["powerOn", "powerOff"], rule: "exceptUsb" },
  { span: ["powerOn", "powerOff"], rule: "keptIfArmed" },
];

export function ApLoggingVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.logging");
  const backends = values.get("LOG_BACKEND_TYPE");
  const disarmed = values.get("LOG_DISARMED");
  const recording: Recording = backends === 0
    ? { span: null, rule: "never" }
    : (disarmed === undefined ? undefined : WHILE_DISARMED[disarmed]) ?? { span: undefined };
  return (
    <LoggingDrawing
      recording={recording}
      places={BACKENDS.map(({ bit, key, rate }) => {
        const limit = values.get(rate);
        return {
          name: t(key),
          on: ((backends ?? 0) & (1 << bit)) !== 0,
          detail: limit === undefined ? undefined : limit > 0 ? t("upTo", { hz: limit }) : t("noLimit"),
        };
      })}
    />
  );
}

/** By SDLOG_MODE. */
const PX4_RULES = new Map<number, Recording>([
  [-1, { span: null, rule: "never" }],
  [0, { span: ["arm", "disarm"], rule: "armed" }],
  [1, { span: ["powerOn", "disarm"], rule: "untilDisarm" }],
  [2, { span: ["powerOn", "powerOff"], rule: "always" }],
  [3, { span: undefined, rule: "stick" }],
  [4, { span: ["arm", "powerOff"], rule: "fromArm" }],
]);

export function Px4LoggingVisual({ values }: FcVisualProps) {
  const t = useTranslations("fcVisuals.logging");
  const mode = values.get("SDLOG_MODE");
  const recording = (mode === undefined ? undefined : PX4_RULES.get(mode)) ?? { span: undefined };
  const mission = values.get("SDLOG_MISSION");
  return (
    <LoggingDrawing
      recording={recording}
      places={[
        { name: t("card"), on: mode !== undefined && mode !== -1 },
        { name: t("missionLog"), on: mission !== undefined && mission !== 0 },
      ]}
    />
  );
}
