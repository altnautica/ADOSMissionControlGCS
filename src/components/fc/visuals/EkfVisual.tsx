"use client";

/**
 * @module fc/visuals/EkfVisual
 * @description Where the estimator takes each axis from, per source set, and
 * how far each measurement disagrees with it now.
 * @license GPL-3.0-only
 */

import { useRef } from "react";
import { useTranslations } from "next-intl";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { cn } from "@/lib/utils";
import { clamp01, live, useLive, write } from "./live";
import type { FcVisualProps } from "./types";

const AXES = ["POSXY", "VELXY", "POSZ", "VELZ", "YAW"] as const;
const HEALTH = ["velocityVariance", "posHorizVariance", "posVertVariance", "compassVariance"] as const;
const AIDING = ["EKF2_GPS_CTRL", "EKF2_BARO_CTRL", "EKF2_MAG_TYPE", "EKF2_RNG_CTRL", "EKF2_OF_CTRL", "EKF2_EV_CTRL"] as const;
/** EKF2_MAG_TYPE for flying without a compass. */
const MAG_NONE = 5;
/** At 1 the filter rejects the measurement; ArduPilot's failsafe trips at 0.8. */
const WARN = 0.5;
const BAD = 0.8;

export function EkfVisual({ values, dirty }: FcVisualProps) {
  const t = useTranslations("fcVisuals.ekf");
  const metadata = useParamMetadataMap();
  const bars = useRef<(HTMLSpanElement | null)[]>([]);
  const numbers = useRef<(HTMLSpanElement | null)[]>([]);
  useLive(() => {
    const e = live("ekf");
    HEALTH.forEach((key, i) => {
      const v = e?.[key];
      const bar = bars.current[i];
      if (bar) {
        bar.style.transform = `scaleX(${v === undefined ? 0 : clamp01(v)})`;
        bar.dataset.level = v === undefined ? "none" : v >= BAD ? "bad" : v >= WARN ? "warn" : "ok";
      }
      write(numbers.current[i], v === undefined ? "—" : v.toFixed(2));
    });
  });
  // PX4 has one set of sources, each switched on by itself.
  const reference = values.get("EKF2_HGT_REF");
  const switched = AIDING.flatMap((param) => {
    const v = values.get(param);
    return v === undefined ? [] : [{ param, on: param === "EKF2_MAG_TYPE" ? v !== MAG_NONE : v !== 0 }];
  });
  const sets = [1, 2, 3].filter((n) => values.get(`EK3_SRC${n}_POSXY`) !== undefined);
  return (
    <div className="my-auto flex w-full flex-col gap-3">
      {sets.length > 0 && (
        <table className="w-full table-fixed border-separate border-spacing-x-1 border-spacing-y-0.5 text-2xs">
          <thead>
            <tr>
              <th className="w-1/4" />
              {sets.map((n) => <th key={n} className="font-medium text-text-tertiary">{t("set", { n })}</th>)}
            </tr>
          </thead>
          <tbody>
            {AXES.map((axis) => (
              <tr key={axis}>
                <th scope="row" className="pr-1 text-right font-normal text-text-tertiary">{t(`axis.${axis}`)}</th>
                {sets.map((n) => {
                  const param = `EK3_SRC${n}_${axis}`;
                  const v = values.get(param);
                  const name = v === undefined ? "—" : (metadata.get(param)?.values?.get(v) ?? String(v));
                  return (
                    <td
                      key={n}
                      title={name}
                      className={cn(
                        "truncate rounded-md px-1 py-1 text-center",
                        v ? "bg-accent-primary/15 text-text-primary" : "bg-bg-tertiary/60 text-text-tertiary",
                        dirty.has(param) && "ring-1 ring-accent-primary",
                      )}
                    >
                      {name}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {switched.length > 0 && (
        <div className="flex flex-wrap justify-center gap-1.5 text-2xs">
          {switched.map(({ param, on }) => (
            <span
              key={param}
              className={cn(
                "rounded-md px-2 py-1",
                on ? "bg-accent-primary/15 text-text-primary" : "bg-bg-tertiary/60 text-text-tertiary",
                dirty.has(param) && "ring-1 ring-accent-primary",
              )}
            >
              {t(`aiding.${param}`)} · {on ? t("used") : t("unused")}
            </span>
          ))}
          {reference !== undefined && (
            <span className="w-full text-center text-text-tertiary">
              {t("heightFrom", { source: metadata.get("EKF2_HGT_REF")?.values?.get(reference) ?? reference })}
            </span>
          )}
        </div>
      )}
      <div role="group" aria-label={t("health")} className="flex flex-col gap-1">
        {HEALTH.map((key, i) => (
          <div key={key} className="flex items-center gap-2 text-2xs">
            <span className="w-1/4 text-right text-text-tertiary">{t(`check.${key}`)}</span>
            <span className="relative h-2 flex-1 overflow-hidden rounded-full bg-bg-tertiary">
              <span
                ref={(el) => { bars.current[i] = el; }}
                className="absolute inset-0 origin-left rounded-full bg-status-success data-[level=bad]:bg-status-error data-[level=warn]:bg-status-warning"
                style={{ transform: "scaleX(0)" }}
              />
            </span>
            <span ref={(el) => { numbers.current[i] = el; }} className="w-9 text-right font-mono tabular-nums text-text-secondary" />
          </div>
        ))}
      </div>
    </div>
  );
}
