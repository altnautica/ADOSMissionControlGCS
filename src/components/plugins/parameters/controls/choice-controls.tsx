"use client";

/**
 * @module plugins/parameters/controls/choice-controls
 * @description The controls that pick one of a setting's options: a list, two
 * to four segments, cards with a description each, and colour ramps. Every
 * one is a real radio group or list box, so the arrow keys work in it.
 * @license GPL-3.0-only
 */

import { useRef, type KeyboardEvent, type ReactNode } from "react";

import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { hasNamedIcon, resolveNamedIcon } from "@/lib/icons/icon-registry";
import { RAMP_COLOURS, rampOf } from "@/lib/plugins/parameters/palette-ramps";
import type { SettingOption } from "@/lib/plugins/parameters/settings";
import { parameterOptions } from "@/lib/plugins/parameters/words";
import { cn } from "@/lib/utils";

import type { ControlProps } from "./number-controls";

/** Options with their list value: the list works in strings, the setting keeps its type. */
function useChoices({ panel, param }: ControlProps) {
  const options = parameterOptions(param, panel.strings);
  const value = panel.values[param.key];
  return {
    options,
    selected: value === undefined ? "" : String(value),
    pick: (next: string) => {
      const option = options.find((o) => String(o.value) === next);
      if (option && option.value !== value) panel.set(param.key, option.value);
    },
  };
}

export function ListControl(props: ControlProps) {
  const { options, selected, pick } = useChoices(props);
  // A value the manifest does not list is still what the vehicle holds.
  const list = options.map((o) => ({ value: String(o.value), label: o.label, description: o.description }));
  if (selected !== "" && !list.some((o) => o.value === selected)) list.push({ value: selected, label: selected, description: undefined });
  return (
    <div className="w-full">
      <Select compact ariaLabel={props.label} options={list} value={selected} placeholder="—" onChange={pick} disabled={props.disabled} />
    </div>
  );
}

export function SegmentsControl(props: ControlProps) {
  const { options, selected, pick } = useChoices(props);
  return (
    <SegmentedControl
      ariaLabel={props.label}
      value={selected}
      onChange={pick}
      stretch
      // Equal widths while the words fit; a row too long for them wraps.
      className="w-full flex-wrap"
      segmentClassName="min-w-max px-2 text-xs font-medium"
      options={options.map((o) => {
        const Icon = hasNamedIcon(o.icon) ? resolveNamedIcon(o.icon) : null;
        return {
          value: String(o.value),
          label: o.label,
          title: o.description,
          icon: Icon ? <Icon size={13} aria-hidden /> : undefined,
          disabled: props.disabled,
        };
      })}
    />
  );
}

/** A grid of options where one is chosen; the arrow keys move the choice. */
function OptionGrid({ props, columns, render }: {
  props: ControlProps;
  columns: string;
  render: (option: SettingOption, selected: boolean) => ReactNode;
}) {
  const { options, selected, pick } = useChoices(props);
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const at = options.findIndex((o) => String(o.value) === selected);
  const onKeyDown = (e: KeyboardEvent) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
    if (step === undefined || props.disabled) return;
    e.preventDefault();
    const next = (Math.max(at, 0) + step + options.length) % options.length;
    refs.current[next]?.focus();
    pick(String(options[next].value));
  };
  return (
    <div role="radiogroup" aria-label={props.label} onKeyDown={onKeyDown} className={cn("grid w-full gap-2", columns, props.disabled && "opacity-50")}>
      {options.map((option, i) => (
        <button
          key={String(option.value)}
          ref={(el) => {
            refs.current[i] = el;
          }}
          type="button"
          role="radio"
          aria-checked={i === at}
          tabIndex={i === Math.max(at, 0) ? 0 : -1}
          disabled={props.disabled}
          onClick={() => pick(String(option.value))}
          className={cn(
            "focus-ring flex min-w-0 flex-col items-stretch justify-start rounded-md border p-2 text-left transition-colors duration-press",
            i === at ? "border-accent-primary bg-accent-primary/10" : "border-border-default hover:border-border-strong",
            props.disabled ? "cursor-not-allowed" : "cursor-pointer",
          )}
        >
          {render(option, i === at)}
        </button>
      ))}
    </div>
  );
}

export function CardsControl(props: ControlProps) {
  return (
    <OptionGrid
      props={props}
      // Four cards stand four or two in a row, never three and one.
      columns={
        props.param.ui?.options?.length === 4
          ? "grid-cols-[repeat(auto-fit,minmax(clamp(9rem,(38rem-100%)*999,45%),1fr))]"
          : "grid-cols-[repeat(auto-fit,minmax(9rem,1fr))]"
      }
      render={(option, selected) => {
        const Icon = hasNamedIcon(option.icon) ? resolveNamedIcon(option.icon) : null;
        return (
          <>
            <span className="flex items-center gap-1.5 text-ui font-medium text-text-primary">
              {Icon && <Icon size={14} aria-hidden className={selected ? "text-accent-primary" : "text-text-tertiary"} />}
              {option.label}
            </span>
            {option.description && <span className="mt-1 block text-2xs text-text-secondary">{option.description}</span>}
          </>
        );
      }}
    />
  );
}

export function PaletteControl(props: ControlProps) {
  return (
    <OptionGrid
      props={props}
      columns="grid-cols-[repeat(auto-fit,minmax(7rem,1fr))]"
      render={(option) => {
        const ramp = rampOf(option);
        return (
          <>
            <span
              aria-hidden
              className="block h-3 rounded-sm bg-bg-tertiary"
              style={ramp ? { backgroundImage: `linear-gradient(to right, ${RAMP_COLOURS[ramp].join(", ")})` } : undefined}
            />
            <span className="mt-1.5 block truncate text-xs text-text-primary">{option.label}</span>
          </>
        );
      }}
    />
  );
}
