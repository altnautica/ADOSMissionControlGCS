"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { useFcPanelState } from "@/hooks/use-fc-panel-state";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { Battery, Zap, ShieldAlert } from "lucide-react";
import { ParamNumberField } from "../shared/ParamNumberInput";
import { useParamFields } from "../shared/use-param-fields";
import { LiveBatteryDisplay } from "./LiveBatteryDisplay";
import { Px4PowerSections, PX4_POWER_PARAMS, PX4_OPTIONAL_POWER_PARAMS } from "./Px4PowerSections";
import { BF_POWER_PARAMS } from "./bf-power-constants";
import { FcSection } from "@/components/fc/shared/FcSection";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

const POWER_PARAMS = [
  "BATT_MONITOR", "BATT_CAPACITY", "BATT_AMP_PERVLT", "BATT_AMP_OFFSET",
  "BATT_LOW_VOLT", "BATT_FS_LOW_ACT", "BATT_CRT_VOLT", "BATT_FS_CRT_ACT",
  "BATT_LOW_MAH", "BATT_CRT_MAH",
];

const OPTIONAL_POWER_PARAMS = [
  "BATT2_MONITOR", "BATT2_CAPACITY", "BATT2_AMP_PERVLT", "BATT2_AMP_OFFSET",
  "BATT2_LOW_VOLT", "BATT2_FS_LOW_ACT", "BATT2_CRT_VOLT", "BATT2_FS_CRT_ACT",
  "BATT2_LOW_MAH", "BATT2_CRT_MAH",
];

const NO_PARAMS: string[] = [];

export function PowerPanel() {
  const tp = useTranslations("fcPower");
  const { firmwareType } = useFirmwareCapabilities();
  const isPx4 = firmwareType === 'px4';
  const isBetaflight = firmwareType === 'betaflight';
  const isArduPilot = !isPx4 && !isBetaflight;
  const metadata = useParamMetadataMap();

  const powerParamNames = useMemo(
    () => isBetaflight ? [...BF_POWER_PARAMS] : isPx4 ? PX4_POWER_PARAMS : POWER_PARAMS,
    [isBetaflight, isPx4],
  );
  const optionalPowerParams = isBetaflight ? NO_PARAMS : isPx4 ? PX4_OPTIONAL_POWER_PARAMS : OPTIONAL_POWER_PARAMS;

  const panelState = useFcPanelState({ paramNames: powerParamNames, optionalParams: optionalPowerParams, panelId: "power", scroll: true });
  const {
    params, loading, error, dirtyParams, hasRamWrites, loadProgress, hasLoaded,
    getProtocol, scrollRef,
    refresh, setLocalValue,
  } = panelState;
  const { saving, flashing, save: handleSave, flash: handleFlash } = useParamPanelActions(panelState);

  const connected = !!getProtocol();
  const hasDirty = dirtyParams.size > 0;

  // Battery failsafe actions are vehicle-specific enums (Copter 1 = Land,
  // Plane 1 = RTL) and come from the vehicle's metadata.
  const fields = useParamFields({ params, hasLoaded, setLocalValue }, metadata);
  const { number, choice } = fields;
  // Betaflight stores cell voltages in hundredths of a volt.
  const cellVolts = (name: string, label: string, min: number, max: number) => (
    <ParamNumberField label={label} step="0.01" min={min} max={max} unit="V" scale={0.01} integer
      value={params.get(name)} loaded={hasLoaded} onStage={(v) => setLocalValue(name, v)} />
  );
  const battery = (prefix: "BATT" | "BATT2") => (
    <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
      {number(`${prefix}_LOW_VOLT`, tp("lowVoltage"), { step: 0.1, min: 0, unit: "V" })}
      {choice(`${prefix}_FS_LOW_ACT`, "Low Action")}
      {number(`${prefix}_CRT_VOLT`, tp("criticalVoltage"), { step: 0.1, min: 0, unit: "V" })}
      {choice(`${prefix}_FS_CRT_ACT`, "Critical Action")}
      {number(`${prefix}_LOW_MAH`, tp("lowMAhRemaining"), { step: 50, min: 0, unit: "mAh" })}
      {number(`${prefix}_CRT_MAH`, tp("criticalMAhRemaining"), { step: 50, min: 0, unit: "mAh" })}
    </div>
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tp("powerBattery")} subtitle={tp("batteryCapacityCurrentSensorCalibration")}
          icon={<Battery size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        <LiveBatteryDisplay />

        {isPx4 && (
          <Px4PowerSections params={params} fields={fields} />
        )}

        {/* Betaflight Battery Settings */}
        {isBetaflight && (
          <FcSection icon={<Battery size={14} />} title={tp("batterySettings")}>
            {cellVolts("BF_BATT_MIN_CELL", tp("minCellVoltageV"), 2, 4.5)}
            <p className="text-[10px] text-text-tertiary -mt-1">{tp("cellVoltageBelowWhichFailsafe")}</p>
            {cellVolts("BF_BATT_MAX_CELL", tp("maxCellVoltageV"), 3, 5)}
            <p className="text-[10px] text-text-tertiary -mt-1">{tp("fullChargeVoltagePerCell")}</p>
            {cellVolts("BF_BATT_WARNING_CELL", tp("warningCellVoltageV"), 2, 4.5)}
            <p className="text-[10px] text-text-tertiary -mt-1">{tp("cellVoltageWarningThresholdDefault")}</p>
            <ParamNumberField label={tp("capacityMAh")} step="50" min="0" unit="mAh" integer
              value={params.get("BF_BATT_CAPACITY")} loaded={hasLoaded} onStage={(v) => setLocalValue("BF_BATT_CAPACITY", v)} />
            <p className="text-[10px] text-text-tertiary -mt-1">{tp("batteryCapacityInMAhSet")}</p>
          </FcSection>
        )}

        {/* Battery Settings (ArduPilot) */}
        {isArduPilot && (
          <FcSection icon={<Battery size={14} />} title={tp("batterySettings")}>
            {choice("BATT_MONITOR", tp("batteryMonitorType"), { star: true })}
            {number("BATT_CAPACITY", tp("batteryCapacity"), { star: true, step: 100, min: 0, unit: "mAh" })}
          </FcSection>
        )}

        {/* Current Sensor Calibration (ArduPilot) */}
        {isArduPilot && (
          <FcSection icon={<Zap size={14} />} title={tp("currentSensorCalibration")}>
            {number("BATT_AMP_PERVLT", tp("ampsPerVolt"), { star: true, step: 0.1, unit: "A/V" })}
            {number("BATT_AMP_OFFSET", tp("currentSensorZeroOffset"), { star: true, step: 0.001, unit: "V" })}
          </FcSection>
        )}

        {/* Battery 1 Failsafe (ArduPilot) */}
        {isArduPilot && <FcSection icon={<ShieldAlert size={14} />} title={tp("battery1Failsafe")}>
          {battery("BATT")}
        </FcSection>}

        {/* Battery 2 (ArduPilot) */}
        {isArduPilot && (params.get("BATT2_MONITOR") ?? 0) !== 0 && (
          <>
            <FcSection icon={<Battery size={14} />} title={tp("battery2Settings")}>
              {choice("BATT2_MONITOR", tp("battery2MonitorType"))}
              {number("BATT2_CAPACITY", tp("battery2Capacity"), { step: 100, min: 0, unit: "mAh" })}
              {number("BATT2_AMP_PERVLT", tp("battery2AmpsPerVolt"), { step: 0.1, unit: "A/V" })}
              {number("BATT2_AMP_OFFSET", tp("battery2CurrentSensorZero"), { step: 0.001, unit: "V" })}
            </FcSection>
            <FcSection icon={<ShieldAlert size={14} />} title={tp("battery2Failsafe")}>
              {battery("BATT2")}
            </FcSection>
          </>
        )}

        {/* Save */}
        <PanelSaveBar
          onSave={handleSave}
          saving={saving}
          saveDisabled={!hasDirty || !connected}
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
