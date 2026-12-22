"use client";

/**
 * A shared param-form FC panel: renders titled sections of enum / number /
 * bitmask fields for a set of parameters, with the standard load/save/flash/
 * revert controls, armed lock, and metadata-driven enum + bitmask editors. Each
 * concrete panel (Airspeed, Harmonic Notch, Sailboat, Gripper, ADS-B, …) is a
 * thin field spec that renders through this. Fields are all optional so a panel
 * degrades gracefully when the feature isn't configured on the vehicle.
 *
 * @license GPL-3.0-only
 */

import { useMemo, useState, type ReactNode } from "react";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { withPreviousNames } from "@/lib/fc/param-renames";
import type { VehicleClass } from "@/lib/protocol/types";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "./PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "./ParamFieldRow";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

export interface ParamField extends Omit<ParamRowField, "asNumber"> {
  /** "number" types a number even when the metadata names some values (a pin). */
  kind: "enum" | "number" | "bitmask";
}

export interface ParamSection {
  title: string;
  fields: ParamField[];
  collapsible?: boolean;
  defaultOpen?: boolean;
  /** Restrict the section to specific vehicle classes. A panel can mix params
   *  that only exist on some vehicles (e.g. copter/rover proximity avoidance in
   *  the aerial ADS-B panel); without this gate those params have no metadata on
   *  the other vehicles and render as raw numbers. Omit to show for any vehicle. */
  vehicleClasses?: VehicleClass[];
}

interface ParamFieldsPanelProps {
  panelId: string;
  title: string;
  subtitle: string;
  icon: ReactNode;
  sectionIcon: ReactNode;
  sections: ParamSection[];
  /** Show a "feature not configured" note when a gate param reads "off". */
  gate?: { param: string; off: (v: number) => boolean; message: string };
}

export function ParamFieldsPanel({
  panelId,
  title,
  subtitle,
  icon,
  sectionIcon,
  sections,
  gate,
}: ParamFieldsPanelProps) {
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const { vehicleClass } = useFirmwareCapabilities();
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll(panelId);
  const [open, setOpen] = useState<Record<string, boolean>>(() =>
    Object.fromEntries(sections.map((s) => [s.title, s.defaultOpen ?? true])),
  );

  // Sections gated to other vehicle classes are dropped so their params are
  // neither loaded nor rendered as raw numbers on a vehicle that lacks them.
  const visibleSections = useMemo(
    () =>
      sections.filter(
        (s) =>
          !s.vehicleClasses ||
          (vehicleClass != null && s.vehicleClasses.includes(vehicleClass)),
      ),
    [sections, vehicleClass],
  );
  const allParams = useMemo(
    () => withPreviousNames(visibleSections.flatMap((s) => s.fields.map((f) => f.param))),
    [visibleSections],
  );
  const {
    params, loading, error, dirtyParams, hasRamWrites, loadProgress, hasLoaded,
    refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames: allParams, optionalParams: allParams, panelId });
  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = ({ kind, ...field }: ParamField) => (
    <ParamFieldRow key={field.param} {...field} asNumber={kind === "number"} page={page} />
  );

  // Only a gate value actually read from the vehicle can say the feature is off.
  const gateValue = gate ? params.get(gate.param) : undefined;
  const gateOff = gate !== undefined && gateValue !== undefined && gate.off(gateValue);

  return (
    <ArmedWarningBanner>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
        <div className="max-w-2xl space-y-6">
          <PanelHeader
            title={title} subtitle={subtitle} icon={icon}
            loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
            onRead={refresh} connected={connected} error={error}
          />

          {gate && gateOff && (
            <div className="border border-border-default bg-bg-secondary/60 px-4 py-3 text-xs text-text-tertiary">
              {gate.message}
            </div>
          )}

          {visibleSections.map((s) =>
            s.collapsible ? (
              <div key={s.title} className="border border-border-default bg-bg-secondary">
                <button
                  onClick={() => setOpen((o) => ({ ...o, [s.title]: !o[s.title] }))}
                  className="flex items-center gap-2 w-full px-4 py-3 text-left cursor-pointer hover:bg-bg-tertiary/50"
                >
                  <span className="text-accent-primary">{sectionIcon}</span>
                  <h2 className="text-sm font-medium text-text-primary">{s.title}</h2>
                  <span className="text-[10px] text-text-tertiary ml-auto">{open[s.title] ? "▾" : "▸"}</span>
                </button>
                {open[s.title] && <div className="px-4 pb-4 space-y-3">{s.fields.map(renderField)}</div>}
              </div>
            ) : (
              <div key={s.title} className="border border-border-default bg-bg-secondary p-4">
                <div className="flex items-center gap-2 mb-3">
                  <span className="text-accent-primary">{sectionIcon}</span>
                  <h2 className="text-sm font-medium text-text-primary">{s.title}</h2>
                </div>
                <div className="space-y-3">{s.fields.map(renderField)}</div>
              </div>
            ),
          )}

          <PanelSaveBar
            onSave={handleSave}
            saving={saving}
            saveDisabled={!hasDirty || !connected}
            onRevert={handleRevert}
            revertDisabled={!hasDirty}
            showFlash={hasRamWrites}
            onFlash={handleFlash}
            flashing={flashing}
            showConnectHint={!connected}
            showUnsavedHint={hasDirty && connected}
          />
        </div>
      </div>
    </ArmedWarningBanner>
  );
}
