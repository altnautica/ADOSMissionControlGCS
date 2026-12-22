"use client";

/**
 * @module fc/visuals/MixerVisual
 * @description Where each input goes: the motors placed by the lean their
 * mixer rule answers, and a line per servo rule from its input to its servo,
 * as thick as its weight.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import type { INavServoMixerRule, MotorMixerRule } from "@/lib/protocol/types/inav";
import { Label, VisualFrame } from "./VisualFrame";

const REACH = 74;
const SERVO_ROW = 26;

/** A rule that lifts against a right roll sits on the right; one that lifts the nose sits behind. */
export function motorPlace(rule: MotorMixerRule): { x: number; y: number } {
  const reach = Math.max(1, Math.hypot(rule.roll, rule.pitch));
  return { x: -rule.roll / reach || 0, y: rule.pitch / reach || 0 };
}

export function MixerVisual({ motors, servos, inverted, inputName }: {
  motors: readonly MotorMixerRule[];
  servos: readonly INavServoMixerRule[];
  /** Motors turn the other way around (`motor_direction_inverted`). */
  inverted: boolean;
  inputName: (source: number) => string;
}) {
  const t = useTranslations("fcVisuals.mixer");
  const top = motors.length > 0 ? 200 : 16;
  const inputs = [...new Set(servos.map((s) => s.inputSource))];
  const targets = [...new Set(servos.map((s) => s.targetChannel))].sort((a, b) => a - b);
  const rows = Math.max(inputs.length, targets.length);
  const height = Math.max(240, top + rows * SERVO_ROW + 16);
  const at = (index: number, count: number) => top + 14 + (index + (rows - count) / 2) * SERVO_ROW;
  return (
    <VisualFrame label={t("label", { motors: motors.length, servos: targets.length })} height={height}>
      {motors.length > 0 && (
        <g transform="translate(200 100)">
          <path d="M0 -96l6 10h-12z" className="fill-text-tertiary" />
          {motors.map((rule, i) => {
            const { x, y } = motorPlace(rule);
            return <line key={i} x2={x * REACH} y2={y * REACH} className="stroke-border-strong" strokeWidth={5} />;
          })}
          <rect x={-14} y={-20} width={28} height={40} rx={8} className="fill-bg-tertiary stroke-border-strong" />
          {motors.map((rule, i) => {
            const { x, y } = motorPlace(rule);
            const spin = rule.yaw === 0 ? null : (rule.yaw < 0) !== inverted ? "CW" : "CCW";
            return (
              <g key={i} transform={`translate(${x * REACH} ${y * REACH})`}>
                <circle r={20} className="fill-bg-secondary stroke-accent-primary" strokeWidth={1.5} />
                <Label x={0} y={spin ? -3 : 0} tone="ink" size={14} bold>{i + 1}</Label>
                {spin && <Label x={0} y={11} size={8}>{spin}</Label>}
              </g>
            );
          })}
        </g>
      )}
      {servos.map((rule, i) => {
        const y1 = at(inputs.indexOf(rule.inputSource), inputs.length);
        const y2 = at(targets.indexOf(rule.targetChannel), targets.length);
        return (
          <path
            key={i}
            d={`M150 ${y1}C210 ${y1} 220 ${y2} 280 ${y2}`}
            className={rule.rate < 0 ? "fill-none stroke-status-warning" : "fill-none stroke-accent-primary"}
            strokeWidth={Math.max(1, (Math.abs(rule.rate) / 100) * 4)}
            strokeOpacity={0.75}
            strokeDasharray={rule.conditionId >= 0 ? "5 4" : undefined}
          />
        );
      })}
      {inputs.map((source, i) => (
        <Label key={source} x={142} y={at(i, inputs.length)} anchor="end" tone="ink">{inputName(source)}</Label>
      ))}
      {targets.map((n, i) => (
        <Label key={n} x={288} y={at(i, targets.length)} anchor="start" tone="ink">{t("servo", { n })}</Label>
      ))}
      {motors.length + servos.length === 0 && <Label x={200} y={120} size={12}>{t("none")}</Label>}
    </VisualFrame>
  );
}
