"use client";

/**
 * @module aircraft-setup/StepInputs
 * @description A setup step's operator inputs: a number field with its unit
 * inside and its range under it, a picture picker for an enum whose options
 * carry pictures (the frame layouts and wing types), and large choice chips
 * for the other enums and yes/no inputs. Every control is at
 * least 48 px, or 32 px in a configuration page (`compact`).
 * @license GPL-3.0-only
 */

import { formatValue, motorOrderTile, optionText, setupImageUrl, setupText, surfacesTile } from "@/lib/fc-setup/strings";
import type { InputOption, SetupValue, StepInput } from "@/lib/fc-setup/types";
import { blurOnWheel } from "@/components/ui/number-input-guard";
import { cn } from "@/lib/utils";

import { useSvgText } from "./use-svg-text";

const CONTROL = "rounded-md border border-border-default bg-bg-primary px-3 text-text-primary";

const isMotorOrder = (key: string) => key.startsWith("motor_order_");

/** An option's picture: light line art drawn for a dark surface. A motor layout
 *  is cut to its motors with their numbers enlarged, so they read at this size;
 *  a wing is drawn without the words of its roll test. */
function TilePicture({ imageKey, square }: { imageKey: string; square: boolean }) {
  const url = setupImageUrl(imageKey);
  const toTile = isMotorOrder(imageKey) ? motorOrderTile : imageKey.startsWith("surfaces_") ? surfacesTile : null;
  const svg = useSvgText(toTile ? url : null);
  const box = cn("w-full rounded-md bg-black/80", square ? "aspect-square" : "aspect-[8/5]");
  if (toTile) return <span aria-hidden className={cn("block overflow-hidden", box)} dangerouslySetInnerHTML={{ __html: toTile(svg) ?? "" }} />;
  // eslint-disable-next-line @next/next/no-img-element
  return url && <img src={url} alt="" className={cn("object-contain p-0.5", box)} />;
}

export function InputField({
  input,
  value,
  onChange,
  compact = false,
}: {
  input: StepInput;
  value: SetupValue;
  onChange: (v: SetupValue) => void;
  /** The sizes of the configuration pages instead of the guided screen's. */
  compact?: boolean;
}) {
  const labelText = cn("font-medium text-text-primary", compact ? "text-xs" : "text-sm");
  const label = setupText(input.label_key);
  if (input.kind === "number") {
    const range =
      input.min !== null && input.max !== null
        ? setupText("setup.overview.range", { min: formatValue(input.min), max: formatValue(input.max), unit: input.unit ?? "" }).trim()
        : null;
    return (
      <label className="flex flex-col gap-1 text-xs text-text-secondary">
        {/* At the foot, so controls line up when a neighbour's label wraps. */}
        <span className={cn("mt-auto", labelText)}>{label}</span>
        <span className="relative flex items-center">
          <input
            type="number"
            onWheel={blurOnWheel}
            inputMode="decimal"
            value={value === null ? "" : String(value)}
            min={input.min ?? undefined}
            max={input.max ?? undefined}
            step={input.step ?? "any"}
            onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
            className={cn(CONTROL, "w-full font-mono tabular-nums", compact ? "min-h-8 text-xs" : "min-h-12 text-base", input.unit && "pr-16")}
            data-testid={`setup-input-${input.name}`}
          />
          {input.unit && (
            <span aria-hidden className="pointer-events-none absolute right-3 font-mono text-text-tertiary">
              {input.unit}
            </span>
          )}
        </span>
        {range && <span>{range}</span>}
      </label>
    );
  }
  const options: InputOption[] =
    input.kind === "bool"
      ? [
          { value: true, label_key: "setup.action.yes" },
          { value: false, label_key: "setup.action.no" },
        ]
      : input.options;
  const pictures = Object.keys(input.images).length > 0;
  // Motor layouts are drawn square; any other picture beside them keeps their height.
  const square = Object.values(input.images).some(isMotorOrder);
  return (
    <fieldset className="flex flex-col gap-1 text-xs text-text-secondary" data-testid={`setup-input-${input.name}`}>
      <legend className={cn("mb-1", labelText)}>{label}</legend>
      <div
        className={pictures ? "grid gap-2" : "flex flex-wrap gap-1.5"}
        // One row per picker: its tiles shrink instead of wrapping.
        style={pictures ? { gridTemplateColumns: `repeat(${options.length}, minmax(0, 8rem))` } : undefined}
      >
        {options.map(({ value: o, label_key }) => {
          const on = o === value;
          const text = optionText(input.label_key, o, label_key);
          if (pictures) {
            const key = input.images[String(o)];
            return (
              <button
                key={String(o)}
                type="button"
                aria-pressed={on}
                onClick={() => onChange(o)}
                className={cn(
                  "flex min-w-0 flex-col items-center gap-1 rounded-lg border-2 p-1.5",
                  on ? "border-accent-primary bg-accent-primary/10 text-text-primary" : "border-border-default bg-bg-secondary text-text-secondary hover:bg-bg-tertiary",
                )}
              >
                {key && <TilePicture imageKey={key} square={square} />}
                <span className={cn("w-full break-words text-center font-medium leading-tight", compact ? "text-xs" : "text-sm", on && "text-accent-primary")}>{text}</span>
              </button>
            );
          }
          return (
            <button
              key={String(o)}
              type="button"
              aria-pressed={on}
              onClick={() => onChange(o)}
              className={cn(CONTROL, compact ? "min-h-8 text-xs" : "min-h-12 min-w-16 text-sm", on ? "border-accent-primary bg-accent-primary/15 text-accent-primary" : "hover:bg-bg-tertiary")}
            >
              {text}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
