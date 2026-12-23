"use client";

/**
 * @module plugins/parameters/controls/other-controls
 * @description The remaining controls of a settings panel: a switch, a text
 * field, named bits, a camera of the node, and the shared vision detector.
 * @license GPL-3.0-only
 */

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";

import { BitmaskEditor } from "@/components/ui/bitmask-editor";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Toggle } from "@/components/ui/toggle";
import { ModelPicker } from "@/components/vision/ModelPicker";
import { useModelPicker } from "@/components/vision/use-model-picker";
import { useSyncedDraft } from "@/hooks/use-synced-draft";
import { useCameraRoster } from "@/lib/plugins/parameters/use-camera-roster";
import { summarizeBitmask } from "@/lib/protocol/param-display";

import type { ControlProps } from "./number-controls";

export function SwitchControl({ panel, param, label, disabled }: ControlProps) {
  return (
    <Toggle
      label={label}
      checked={panel.values[param.key] === true}
      onChange={(on) => panel.set(param.key, on)}
      disabled={disabled}
      className="[&>span:first-child]:sr-only"
    />
  );
}

export function TextControl({ panel, param, id, label, disabled, onMessage }: ControlProps) {
  const t = useTranslations("plugins.parameters");
  const value = panel.values[param.key];
  const shown = value === undefined ? "" : String(value);
  const [draft, setDraft] = useSyncedDraft(shown);
  const commit = () => {
    if (draft === shown) return;
    onMessage(panel.set(param.key, draft) ? null : t("invalidValue"));
  };
  return (
    <input
      id={id}
      type="text"
      aria-label={label}
      value={draft}
      placeholder="—"
      disabled={disabled}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape" && draft !== shown) {
          e.stopPropagation();
          setDraft(shown);
          onMessage(null);
        }
      }}
      className="h-7 w-full min-w-0 rounded-md border border-border-default bg-bg-tertiary px-2 font-mono text-xs text-text-primary outline-none placeholder:text-text-tertiary focus:border-accent-primary disabled:cursor-not-allowed disabled:opacity-50"
    />
  );
}

export function BitsControl({ panel, param, label, disabled }: ControlProps) {
  const [open, setOpen] = useState(false);
  const bits = new Map((param.ui?.bits ?? []).map((b) => [b.bit, panel.words(b.label)]));
  const value = panel.number(param.key) ?? 0;
  return (
    <>
      <button
        type="button"
        aria-label={label}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className="focus-ring min-h-7 w-full cursor-pointer rounded-md border border-border-default bg-bg-tertiary px-2 py-1 text-left text-xs text-text-primary hover:border-border-strong disabled:cursor-not-allowed disabled:opacity-50"
      >
        {summarizeBitmask(value, bits)}
      </button>
      <BitmaskEditor
        open={open}
        onClose={() => setOpen(false)}
        title={label}
        bitmask={bits}
        value={value}
        readOnly={disabled}
        onApply={(next) => panel.set(param.key, next)}
      />
    </>
  );
}

/**
 * A camera picker over the node's roster. The value is a roster camera id or
 * "auto" (the plugin picks the first camera with the declared purpose), and
 * cameras with that purpose list first. When the roster cannot be read the
 * picker keeps "auto" and the current value and says why, rather than
 * presenting an empty roster as the node's real cameras.
 */
export function CameraControl({ panel, param, label, disabled }: ControlProps) {
  const t = useTranslations("plugins.parameters");
  const roster = useCameraRoster(panel.droneId);
  const purpose = param.ui?.purpose;
  const current = String(panel.values[param.key] ?? "auto");
  const matching = (purposes: readonly string[]) => (purpose && purposes.includes(purpose) ? 0 : 1);
  const cameras = [...(roster ?? [])].sort((a, b) => matching(a.purpose) - matching(b.purpose));
  const options = [
    { value: "auto", label: purpose ? t("cameraAutoPurpose", { purpose }) : t("cameraAuto") },
    ...cameras.map((c) => ({ value: c.id, label: c.name ? `${c.name} (${c.id})` : c.id })),
  ];
  if (!options.some((o) => o.value === current)) options.push({ value: current, label: current });
  const note = !panel.droneId ? null : roster === null ? t("cameraListUnavailable") : roster === undefined ? t("loadingCameras") : null;
  return (
    <span className="flex w-full min-w-0 flex-col gap-0.5">
      <Select compact ariaLabel={label} options={options} value={current} onChange={(next) => panel.set(param.key, next)} disabled={disabled} />
      {note && <span className="text-2xs text-text-tertiary">{note}</span>}
    </span>
  );
}

/**
 * The detector every vision extension on the drone shares: its name, and the
 * list behind Change. The list writes the detector itself, at once, because it
 * belongs to the drone and not to this extension.
 */
export function DetectorControl({ droneId, name }: { droneId: string; name: ReactNode }) {
  const t = useTranslations("plugins.parameters");
  const [open, setOpen] = useState(false);
  const { data, models, refresh } = useModelPicker(droneId, undefined);
  const active = models.find((m) => m.active);
  return (
    <div className="flex w-full min-w-0 flex-col gap-2">
      <div className="flex min-h-8 min-w-0 items-center gap-3">
        <div className="min-w-0 flex-1">{name}</div>
        <span className="min-w-0 truncate text-xs text-text-primary">
          {active?.name ?? (data ? t("detectorNone") : t("detectorUnknown"))}
        </span>
        <Button size="sm" variant="secondary" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
          {t(open ? "detectorClose" : "detectorChange")}
        </Button>
      </div>
      {open && <ModelPicker droneId={droneId} mode="compact" hideHeaderLabel onActiveChange={() => void refresh()} />}
    </div>
  );
}
