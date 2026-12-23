"use client";

/**
 * The skill picker's Tweak panel: the selected skill's manifest `params`,
 * then GO / Stop. Each control is picked from the parameter's manifest
 * schema, never from the cached value's type: an enum is a segmented
 * choice, a number a stepper that steps by the schema `step` and stays
 * inside `minimum`/`maximum`, a boolean a switch, anything else a text box.
 * A value is validated before it is sent and recorded only once the agent
 * accepts it; a refused write leaves the shown value and says so. Labels,
 * option words and units are the ones the extension's settings panel shows.
 *
 * @module cockpit/v2/SkillTweakPanel
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";

import { deviceIdFromNodeId } from "@/lib/agent/node-id";
import { usePluginConfigCache, pluginConfigKey } from "@/lib/plugins/config-cache";
import type { PluginLocaleBundle } from "@/lib/plugins/plugin-locale";
import { clampValue, defaultFor, inferWidget, validateValue } from "@/lib/plugins/parameters/schema";
import type { PluginParameter } from "@/lib/plugins/parameters/schema";
import { unitView, withUnit } from "@/lib/plugins/parameters/units";
import { parameterLabel, parameterOptions, readableKey } from "@/lib/plugins/parameters/words";
import { usePluginStrings } from "@/lib/plugins/use-plugin-strings";
import { writePluginConfigValue } from "@/lib/skills/plugin-config-writer";
import type { Skill } from "@/lib/skills";
import { specString } from "@/lib/cockpit/spec-strings";
import { useDronePluginParameters } from "@/hooks/use-drone-plugin-contributions";
import { useSettingsStore } from "@/stores/settings-store";

/** The Tweak row label: the manifest parameter's words, else its key made readable. */
export function paramLabel(
  params: readonly Pick<PluginParameter, "key" | "ui">[] | undefined,
  key: string,
  strings: PluginLocaleBundle = {},
): string {
  const param = params?.find((p) => p.key === key);
  return param ? parameterLabel(param, strings) : readableKey(key);
}

/** The next value of a stepper press: one schema step (1 when none), inside
 *  the schema's bounds. */
export function stepValue(param: PluginParameter, current: number, dir: 1 | -1): number {
  const step = typeof param.schema.step === "number" && param.schema.step > 0 ? param.schema.step : 1;
  const next = clampValue(param.schema, current + dir * step);
  return typeof next === "number" ? next : current;
}

export function SkillTweakPanel({
  droneId,
  skill,
  active,
  starting,
  onGo,
  onStop,
  notify,
}: {
  droneId: string;
  skill: Skill;
  active: boolean;
  starting: boolean;
  onGo: () => void;
  onStop: () => void;
  notify?: (msg: string) => void;
}) {
  const t = useTranslations("plugins.parameters");
  const deviceId = deviceIdFromNodeId(droneId) ?? droneId;
  const pluginId = skill.pluginId ?? "";
  const values = usePluginConfigCache((s) => s.values[pluginConfigKey(deviceId, pluginId)]);
  const manifestParams = useDronePluginParameters(deviceId).find((p) => p.pluginId === pluginId)?.parameters;
  const strings = usePluginStrings(deviceId, pluginId);
  const units = useSettingsStore((s) => s.units);

  // Validated first; recorded only once the agent took it.
  const write = async (param: PluginParameter | undefined, key: string, raw: unknown) => {
    const value = param ? clampValue(param.schema, raw) : raw;
    if (param && !validateValue(param.schema, value).ok) {
      notify?.(t("invalidValue"));
      return;
    }
    const ok = await writePluginConfigValue({ droneId: deviceId, pluginId, key, value }).catch(() => false);
    if (ok) usePluginConfigCache.getState().record(deviceId, pluginId, key, value);
    else notify?.(t("agentUnreachable"));
  };

  return (
    <div className="flex flex-col gap-2 border-t border-border-default pt-2" data-testid="tweak-panel">
      <h4 className="text-2xs font-semibold text-text-secondary">{specString("skill.tweak")}</h4>
      {(skill.params ?? []).map((key) => {
        const param = manifestParams?.find((p) => p.key === key);
        const cached = values?.[key];
        const label = paramLabel(manifestParams, key, strings);
        const widget = param ? inferWidget(param.schema, param.ui) : "string";
        const options = param ? parameterOptions(param, strings) : [];
        const numeric = param?.schema.type === "number" || param?.schema.type === "integer";
        const shown = cached ?? (param ? defaultFor(param.schema) : undefined);
        // A setting nobody stored steps from its lowest value.
        const from = typeof shown === "number" ? shown : (param?.schema.minimum ?? 0);
        return (
          <div key={key} className="flex items-center justify-between gap-2 text-xs" data-param={key} data-widget={widget}>
            <span className="text-text-secondary">{label}</span>
            {param && options.length > 0 ? (
              <span className="flex flex-wrap justify-end gap-1" role="group" aria-label={label}>
                {options.map((option) => (
                  <button
                    key={String(option.value)}
                    type="button"
                    aria-pressed={shown === option.value}
                    className="min-h-12 rounded-[var(--fs-radius-sm)] border px-2 aria-pressed:border-accent-primary"
                    onClick={() => void write(param, key, option.value)}
                  >
                    {option.label}
                  </button>
                ))}
              </span>
            ) : param && numeric ? (
              <span className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label={`${label} −`}
                  className="min-h-12 min-w-12 rounded-[var(--fs-radius-sm)] border"
                  onClick={() => void write(param, key, stepValue(param, from, -1))}
                >
                  −
                </button>
                <span className="min-w-10 text-center tabular-nums">
                  {typeof shown === "number" ? withUnit(unitView(param.ui?.unit, units), shown) : "—"}
                </span>
                <button
                  type="button"
                  aria-label={`${label} +`}
                  className="min-h-12 min-w-12 rounded-[var(--fs-radius-sm)] border"
                  onClick={() => void write(param, key, stepValue(param, from, 1))}
                >
                  +
                </button>
              </span>
            ) : param && widget === "boolean" ? (
              <button
                type="button"
                role="switch"
                aria-checked={shown === true}
                aria-label={label}
                className="min-h-12 min-w-12 rounded-[var(--fs-radius-sm)] border px-2"
                onClick={() => void write(param, key, shown !== true)}
              >
                {shown === true ? specString("skill.param.on") : "—"}
              </button>
            ) : (
              <input
                aria-label={label}
                className="min-h-12 w-28 rounded-[var(--fs-radius-sm)] border bg-transparent px-2 py-1"
                defaultValue={shown === undefined ? "" : String(shown)}
                onBlur={(e) => {
                  if (e.target.value !== (shown === undefined ? "" : String(shown))) void write(param, key, e.target.value);
                }}
              />
            )}
          </div>
        );
      })}
      <div className="flex gap-2">
        <button
          type="button"
          onClick={onGo}
          disabled={active || starting}
          className="min-h-12 flex-1 rounded-[var(--fs-radius-sm)] bg-accent-primary text-sm font-bold text-white disabled:opacity-40"
        >
          {specString(starting ? "skill.starting" : "skill.go")}
        </button>
        <button
          type="button"
          onClick={onStop}
          disabled={!active}
          className="min-h-12 flex-1 rounded-[var(--fs-radius-sm)] border text-sm font-bold disabled:opacity-40"
        >
          {specString("skill.stop")}
        </button>
      </div>
    </div>
  );
}
