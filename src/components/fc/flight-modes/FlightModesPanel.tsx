"use client";

import { useTranslations } from "next-intl";
import { useMemo, useEffect } from "react";
import { Card } from "@/components/ui/card";
import { useToast } from "@/components/ui/toast";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useDroneStore } from "@/stores/drone-store";
import { useFreshTelemetry } from "@/hooks/use-telemetry-latest";
import { Info } from "lucide-react";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { useAvailableModes } from "@/hooks/use-available-modes";
import { ModeSlotRow } from "./ModeSlotRow";
import { FlightModesHeader } from "./FlightModesHeader";
import { FlightModeChannelControls } from "./FlightModeChannelControls";
import { useFlightModeParams } from "./use-flight-mode-params";
import { MODE_PWM_RANGES, rawSlotMode, rawSlotValue } from "./flight-mode-constants";
import { px4ModeBands, px4ModeSlot } from "@/lib/protocol/firmware/px4-mode-channel";
import { PX4_MODE_SLOT_UNASSIGNED, px4ModeToSlot, px4SlotToMode } from "@/lib/protocol/firmware/px4-flight-mode-slots";

export function FlightModesPanel() {
  const tr = useTranslations("fcPanels.flightModesPanel");
  const protocol = useDroneManager(selectSelectedProtocol);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const { toast } = useToast();
  const { isHardBlocked, lockMessage } = useArmedLock();
  const firmwareHandler = protocol?.getFirmwareHandler() ?? null;
  const isCopter = firmwareHandler?.vehicleClass === "copter";

  // The live mode-switch PWM; 0 (no active slot) once RC stops arriving.
  const latestRc = useFreshTelemetry("rc");
  const heartbeatMode = useDroneStore((s) => s.flightMode);

  const {
    slots,
    dirtySlots,
    globalConfig,
    loading,
    loaded,
    loadError,
    saving,
    flashing,
    showCommitButton,
    totalDirtyCount,
    isDirty,
    fetchParams,
    saveParams,
    commitToFlash,
    updateSlot,
    resetSlot,
    updateGlobal,
    discard,
    px4Calibration,
    metadata,
  } = useFlightModeParams({ protocol, droneId: selectedDroneId, firmwareHandler, isCopter, toast });

  // The firmware's own mode table, the one the set-mode gate accepts; nothing
  // is offered until the flight controller has identified its firmware.
  const liveModes = useAvailableModes(selectedDroneId);
  const isPx4 = firmwareHandler?.firmwareType === "px4";
  const availableModes = useMemo(
    () => (liveModes ?? []).map((m) => ({ value: m, label: m })),
    [liveModes],
  );
  // PX4 slots also take values that are not a mode of ours: unassigned, and the
  // modes the vehicle's own metadata lists. A value the metadata does not know
  // stays selectable as its number.
  const slotModes = useMemo(() => {
    if (!isPx4) return availableModes;
    const labels = metadata.get("COM_FLTMODE1")?.values;
    const raw = new Map<number, string>([[PX4_MODE_SLOT_UNASSIGNED, tr("unassigned")]]);
    for (const [value, label] of labels ?? []) {
      if (value !== PX4_MODE_SLOT_UNASSIGNED && px4SlotToMode(value) === null) raw.set(value, label);
    }
    for (const slot of slots) {
      const value = rawSlotValue(slot.mode);
      if (value !== null && !raw.has(value)) raw.set(value, tr("rawSlot", { value }));
    }
    return [
      ...[...raw].map(([value, label]) => ({ value: rawSlotMode(value), label })),
      ...availableModes.filter((m) => px4ModeToSlot(m.value) !== null),
    ];
  }, [isPx4, availableModes, metadata, slots, tr]);

  const channelOptions = useMemo(
    () => [
      { value: "0", label: tr("noChannel") },
      ...Array.from({ length: 16 }, (_, i) => ({ value: String(i + 1), label: tr("channel", { n: i + 1 }) })),
    ],
    [tr],
  );

  const modeChIdx = Number(globalConfig.modeChannel) - 1;
  // The default channel is not the vehicle's: no live slot until a read lands.
  const currentPwm = loaded ? (latestRc?.channels[modeChIdx] ?? 0) : 0;

  const bands = useMemo(
    () => (isPx4 ? px4ModeBands(px4Calibration) : MODE_PWM_RANGES),
    [isPx4, px4Calibration],
  );
  const activeSlot = useMemo(() => {
    if (currentPwm === 0) return -1;
    if (isPx4) return px4ModeSlot(currentPwm, px4Calibration);
    return MODE_PWM_RANGES.findIndex((range) => currentPwm >= range.min && currentPwm <= range.max);
  }, [currentPwm, isPx4, px4Calibration]);

  const duplicateModes = useMemo(() => {
    const counts = new Map<string, number>();
    for (const s of slots) {
      // Several unassigned slots are normal, not a duplicate mode.
      if (rawSlotValue(s.mode) === PX4_MODE_SLOT_UNASSIGNED) continue;
      counts.set(s.mode, (counts.get(s.mode) ?? 0) + 1);
    }
    const dups = new Set<string>();
    for (const [mode, count] of counts) {
      if (count > 1) dups.add(mode);
    }
    return dups;
  }, [slots]);

  const hasDuplicates = duplicateModes.size > 0;

  useUnsavedGuard({ panelId: "flight-modes", count: totalDirtyCount, save: saveParams, discard });

  // Read on connect and again on a drone switch.
  useEffect(() => {
    void fetchParams();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [protocol]);

  if (!protocol) {
    return (
      <div className="flex-1 p-6">
        <div className="max-w-2xl space-y-4">
          <h2 className="text-sm font-semibold text-text-primary">{tr("flightModes")}</h2>
          <Card>
            <p className="text-xs text-text-tertiary">{tr("connectToADroneTo")}</p>
          </Card>
        </div>
      </div>
    );
  }

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-4">
        <FlightModesHeader
          isDirty={isDirty}
          totalDirtyCount={totalDirtyCount}
          dirtySlotCount={dirtySlots.size}
          loading={loading}
          saving={saving}
          canSave={loaded}
          flashing={flashing}
          showCommitButton={showCommitButton}
          onRead={() => void fetchParams({ fresh: true })}
          onSave={saveParams}
          onCommit={commitToFlash}
        />

        <div className="bg-bg-secondary border border-border-default p-3">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[10px] text-text-tertiary uppercase tracking-wider">{tr("currentMode")}</span>
              <span className="text-sm font-mono font-bold text-accent-primary">
                {heartbeatMode}
              </span>
            </div>
            <div className="flex items-center gap-2 text-[10px] font-mono text-text-secondary">
              {activeSlot >= 0 && (
                <span className="text-status-success font-medium">
                  Slot {activeSlot + 1}
                </span>
              )}
              {currentPwm > 0 && (
                <span className="text-text-tertiary">
                  CH{globalConfig.modeChannel} PWM {currentPwm}
                </span>
              )}
            </div>
          </div>
        </div>

        {isHardBlocked && (
          <div className="flex items-center gap-2 p-2 bg-status-warning/10 border border-status-warning/50">
            <span className="text-[10px] text-status-warning">{lockMessage}</span>
          </div>
        )}

        {!loaded ? (
          <Card>
            <p className="text-xs text-text-tertiary">
              {loading ? tr("readingModes") : loadError ? tr("readFailed") : tr("notRead")}
            </p>
          </Card>
        ) : (
          <>
            <FlightModeChannelControls
              globalConfig={globalConfig}
              channelOptions={channelOptions}
              availableModes={availableModes}
              firmwareHandler={firmwareHandler}
              currentPwm={currentPwm}
              activeSlot={activeSlot}
              bands={bands}
              onUpdate={updateGlobal}
            />

            {hasDuplicates && (
              <div className="flex items-center gap-2 p-2 bg-accent-primary/5 border border-accent-primary/20">
                <Info size={14} className="text-accent-primary shrink-0" />
                <span className="text-[10px] text-accent-primary">
                  Same mode in multiple slots: {[...duplicateModes].join(", ")}. This is valid but unusual.
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 gap-2">
              {slots.map((slot, i) => (
                <ModeSlotRow
                  key={i}
                  index={i}
                  slot={slot}
                  isActive={activeSlot === i}
                  isDirty={dirtySlots.has(i)}
                  isCopter={isCopter}
                  availableModes={slotModes}
                  range={bands[i]}
                  onUpdate={updateSlot}
                  onReset={resetSlot}
                />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
