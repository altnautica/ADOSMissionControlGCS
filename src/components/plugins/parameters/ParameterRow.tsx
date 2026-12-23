"use client";

/**
 * @module plugins/parameters/ParameterRow
 * @description One setting: its name and help on the left, its control on the
 * right, and under them whatever the operator has to know about the value. A
 * narrow panel puts a wide control below the name.
 * @license GPL-3.0-only
 */

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";

import { HelpTip } from "@/components/ui/help-tip";
import { defaultFor, resolveBinding, type PluginParameter } from "@/lib/plugins/parameters/schema";
import { cn } from "@/lib/utils";

import { DetectorControl } from "./controls/other-controls";
import { ParameterControl, controlSize, controlWidget } from "./ParameterControl";
import type { PanelModel } from "./panel-model";

export interface RowState {
  /** The value differs from the saved one. */
  changed: boolean;
  /** The vehicle answered and holds nothing for this setting. */
  notStored: boolean;
  /** Why the value cannot be saved. */
  problem?: string;
}

export function ParameterRow({ panel, param, state }: { panel: PanelModel; param: PluginParameter; state: RowState }) {
  const t = useTranslations("plugins.parameters");
  const id = useId();
  const [message, setMessage] = useState<string | null>(null);
  const label = panel.label(param.key);
  const widget = controlWidget({ param });
  const isDetector = widget === "model" || widget === "model_upload";
  const value = panel.values[param.key];
  const fallback = defaultFor(param.schema);
  const unsetText = panel.sentence(param.ui?.unset) ?? t("notSet");
  const help = panel.sentence(param.ui?.help);
  const editable = panel.editable(param.key);

  const canReset = editable && !isDetector && value !== undefined && value !== fallback;
  const resetTo = fallback === undefined ? unsetText : panel.text(param.key, fallback);

  // Only the text and number fields are elements a label can point at.
  const hasField = !["boolean", "enum", "segmented", "cards", "palette", "bitmask", "camera"].includes(widget) && !isDetector;
  const nameClass = cn("min-w-0 text-ui leading-tight", state.changed ? "text-text-primary" : "text-text-secondary");
  const name = (
    <div className="flex min-w-0 flex-1 items-center gap-1.5">
      {state.changed && <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-accent-primary" />}
      {hasField ? <label htmlFor={id} className={nameClass}>{label}</label> : <span className={nameClass}>{label}</span>}
      {help && <HelpTip subject={label}>{help}</HelpTip>}
      {state.notStored && value !== undefined && !isDetector && (
        <span className="shrink-0 text-2xs text-text-tertiary">{t("isDefault")}</span>
      )}
      {canReset && (
        <button
          type="button"
          aria-label={t("reset", { label, value: resetTo })}
          title={t("resetHint", { value: resetTo })}
          onClick={() => {
            setMessage(null);
            panel.set(param.key, fallback ?? null);
          }}
          className="focus-ring inline-flex size-6 shrink-0 cursor-pointer items-center justify-center rounded text-text-tertiary hover:text-text-primary"
        >
          <RotateCcw size={12} aria-hidden />
        </button>
      )}
    </div>
  );

  if (isDetector) {
    return (
      <div data-param={param.key} className="break-inside-avoid py-1">
        {panel.droneId ? (
          <DetectorControl droneId={panel.droneId} name={name} />
        ) : (
          <div className="flex min-h-8 items-center gap-3">
            {name}
            <span className="truncate text-xs text-text-tertiary">{value === undefined ? t("notSet") : String(value)}</span>
          </div>
        )}
      </div>
    );
  }

  const size = controlSize(widget);
  const disabledReason = resolveBinding(param) === "agent.config"
    ? t("agentManaged")
    : !editable && param.ui?.enabled_if
      ? panel.sentence(param.ui.disabled_reason)
      : null;
  const problem = state.problem ?? null;
  return (
    <div data-param={param.key} className="break-inside-avoid py-1">
      <div
        className={cn(
          "flex min-h-8 gap-x-4 gap-y-1.5",
          size === "small" && "items-center",
          size === "wide" && "flex-col @min-[400px]/section:flex-row @min-[400px]/section:items-center",
          size === "full" && "flex-col",
        )}
      >
        {name}
        <div
          className={cn(
            "flex min-w-0 justify-end",
            size === "small" && "shrink-0",
            size === "wide" && "w-full shrink-0 @min-[400px]/section:w-[54%] @min-[400px]/section:max-w-80",
          )}
        >
          <ParameterControl
            panel={panel}
            param={param}
            id={id}
            label={label}
            disabled={!editable}
            onMessage={setMessage}
          />
        </div>
      </div>
      {value === undefined && <p className="mt-0.5 text-2xs text-text-tertiary">{unsetText}</p>}
      {disabledReason && <p className="mt-0.5 text-2xs text-text-tertiary">{disabledReason}</p>}
      {(problem ?? message) && (
        <p role="alert" className={cn("mt-0.5 text-2xs", problem ? "text-status-error" : "text-status-warning")}>
          {problem ?? message}
        </p>
      )}
    </div>
  );
}
