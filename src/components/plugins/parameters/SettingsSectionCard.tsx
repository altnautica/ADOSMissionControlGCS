"use client";

/**
 * @module plugins/parameters/SettingsSectionCard
 * @description One section of a settings panel: its title and line of help,
 * preset values to stage, its drawing beside the rows where there is room, and
 * the rows. A section the plugin starts folded says how many of its settings
 * differ from their default.
 * @license GPL-3.0-only
 */

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronDown } from "lucide-react";

import { hasNamedIcon, resolveNamedIcon } from "@/lib/icons/icon-registry";
import type { PanelSection } from "@/lib/plugins/parameters/plugin-settings";
import { defaultFor, type PluginParameter } from "@/lib/plugins/parameters/schema";
import { cn } from "@/lib/utils";

import { hasDrawing, SectionDrawing } from "./drawings/SectionDrawing";
import { ParameterRow, type RowState } from "./ParameterRow";
import type { PanelModel } from "./panel-model";

interface SettingsSectionCardProps {
  panel: PanelModel;
  section: PanelSection;
  /** The settings of the section that are on screen. */
  rows: readonly PluginParameter[];
  rowState: (param: PluginParameter) => RowState;
  /** Without a frame of its own, inside a surface that has one. */
  plain: boolean;
  /** The section has the whole width: its rows may stand in two columns. */
  wide: boolean;
}

export function SettingsSectionCard({ panel, section, rows, rowState, plain, wide }: SettingsSectionCardProps) {
  const t = useTranslations("plugins.parameters");
  const bodyId = useId();
  const [open, setOpen] = useState(!section.collapsed);
  const Icon = hasNamedIcon(section.icon) ? resolveNamedIcon(section.icon) : null;
  const title = section.title ? panel.words(section.title) : null;
  const description = panel.sentence(section.description);
  const drawing = hasDrawing(section.visual, panel) ? section.visual : undefined;
  const custom = section.parameters.filter((p) => {
    const value = panel.values[p.key];
    return value !== undefined && value !== defaultFor(p.schema);
  }).length;

  const heading = title && (
    <span className="flex min-w-0 items-center gap-2 text-ui font-medium text-text-primary">
      {Icon && <Icon size={14} className="shrink-0 text-text-tertiary" aria-hidden />}
      <span className="min-w-0 truncate">{title}</span>
    </span>
  );

  return (
    <section
      data-section={section.id}
      aria-label={title ?? undefined}
      className={cn("@container/section min-w-0 break-inside-avoid", !plain && "rounded-lg border border-border-default bg-bg-secondary px-3 pb-2.5 pt-2")}
    >
      {section.collapsed && heading ? (
        <button
          type="button"
          aria-expanded={open}
          aria-controls={bodyId}
          onClick={() => setOpen((v) => !v)}
          className="focus-ring flex min-h-8 w-full cursor-pointer items-center gap-2 rounded text-left"
        >
          {heading}
          <span className="ml-auto shrink-0 text-2xs text-text-tertiary">{t("changedCount", { count: custom })}</span>
          <ChevronDown size={14} aria-hidden className={cn("shrink-0 text-text-tertiary transition-transform duration-press", open && "rotate-180")} />
        </button>
      ) : (
        heading && <h4 className="flex min-h-8 items-center">{heading}</h4>
      )}
      {open && (
        <div id={bodyId}>
          {description && <p className="mb-1.5 max-w-prose text-xs text-text-secondary">{description}</p>}
          {section.presets && (
            <div className="flex flex-wrap gap-1.5 pb-2 pt-0.5" role="group" aria-label={t("presets")}>
              {section.presets.map((preset) => {
                const entries = Object.entries(preset.values);
                const active = entries.every(([key, value]) => panel.values[key] === value);
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-pressed={active}
                    disabled={!entries.some(([key]) => panel.editable(key))}
                    onClick={() => {
                      // All of them first: a pair in order is judged as a whole.
                      for (const [key, value] of entries) if (panel.editable(key)) panel.stage(key, value);
                      for (const [key] of entries) panel.release(key);
                    }}
                    className={cn(
                      "focus-ring h-7 cursor-pointer rounded-full border px-3 text-xs transition-colors duration-press disabled:cursor-not-allowed disabled:opacity-50",
                      active
                        ? "border-accent-primary bg-accent-primary/10 text-text-primary"
                        : "border-border-default text-text-secondary hover:border-border-strong hover:text-text-primary",
                    )}
                  >
                    {panel.words(preset.label)}
                  </button>
                );
              })}
            </div>
          )}
          <div className={cn(drawing && "grid gap-x-5 gap-y-2 @min-[700px]/section:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]")}>
            {drawing && (
              <div className="mx-auto w-full max-w-[520px] rounded-md bg-bg-primary/40 p-1 @min-[700px]/section:self-start">
                <SectionDrawing panel={panel} sectionId={section.id} visual={drawing} />
              </div>
            )}
            <div className={cn("min-w-0", !drawing && wide && rows.length > 3 && "gap-x-8 @min-[760px]/section:columns-2")}>
              {rows.map((param) => (
                <ParameterRow key={param.key} panel={panel} param={param} state={rowState(param)} />
              ))}
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
