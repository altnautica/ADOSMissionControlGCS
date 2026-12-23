"use client";

/**
 * @module fc/calibration/CalibrationPanel
 * @description Every sensor calibration as one list. Only the one being done
 * is open, beside the vehicle's live attitude.
 * @license GPL-3.0-only
 */

import { useMemo } from "react";
import { useOptionLabels } from "@/lib/i18n/option-labels";
import { useTranslations } from "next-intl";
import { useDroneManager, selectSelectedDrone, selectSelectedProtocol } from "@/stores/drone-manager";
import { rebootVehicle } from "@/lib/fc/vehicle-restart";
import { useFirmwareCapabilities } from "@/hooks/use-firmware-capabilities";
import { useAgentFcSetup } from "@/lib/fc-setup/use-fc-setup";
import { AttitudeVisual } from "../visuals/AttitudeVisual";
import { FcPage } from "../workbench/FcPage";
import { useVehicleParams } from "../workbench/use-vehicle-params";
import { AgentSetupStep } from "./AgentSetupStep";
import { ArduPilotCalibrations } from "./ArduPilotCalibrations";
import { CalibrationDiffTable } from "./CalibrationDiffTable";
import { CalibrationLog } from "./CalibrationLog";
import { CalibrationRebootBanner } from "./CalibrationRebootBanner";
import { CalibrationSteps } from "./CalibrationStep";
import { CalibrationWizard, type CompassResultEntry } from "./CalibrationWizard";
import { CompassPreflightChecks } from "./CompassPreflightChecks";
import { MspCalibrationSection } from "./MspCalibrationSection";
import { PX4CalibrationsSection } from "./PX4CalibrationsSection";
import { calibrationGates } from "./calibration-gates";
import { ACCEL_STEPS, COMPASS_STEPS, GYRO_STEPS } from "./calibration-types";
import { compassProgressEntries } from "./compass-display";
import { useCalibrationEngine } from "./useCalibrationEngine";

const NOT_READ: ReadonlyMap<string, number> = new Map();
const NOTHING_STAGED: ReadonlySet<string> = new Set();
const noEdit = () => {};

export function CalibrationPanel() {
  const { firmwareType } = useFirmwareCapabilities();
  const { values } = useVehicleParams();
  const t = useTranslations("calibration");
  // MSP firmwares get their own calibration steps; the ArduPilot and PX4
  // wizards depend on MAVLink calibration feedback they never send.
  const msp = firmwareType === "betaflight" || firmwareType === "inav" ? firmwareType : null;
  return (
    <FcPage
      id="calibrate"
      title={t("sensorCalibration")}
      help={msp ? t(`${msp}Help`) : t("sensorCalibrationDesc")}
      visual={<AttitudeVisual values={values ?? NOT_READ} dirty={NOTHING_STAGED} set={noEdit} />}
    >
      {msp ? <CalibrationSteps><MspCalibrationSection firmware={msp} /></CalibrationSteps> : <MavlinkCalibrations values={values} />}
    </FcPage>
  );
}

function MavlinkCalibrations({ values }: { values: ReadonlyMap<string, number> | null }) {
  const ol = useOptionLabels();
  const t = useTranslations("calibration");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const selectedDroneId = useDroneManager((s) => s.selectedDroneId);
  const connected = !!selectedProtocol;
  const cal = useCalibrationEngine();
  const { firmwareType, vehicleClass } = useFirmwareCapabilities();
  const vehicleType = useDroneManager((s) => selectSelectedDrone(s)?.vehicleInfo?.vehicleType);
  const gates = useMemo(() => calibrationGates({ firmwareType, vehicleClass, vehicleType }, values), [firmwareType, vehicleClass, vehicleType, values]);
  // An agent-connected drone runs each calibration as one setup-engine step;
  // a direct-serial FC keeps the MAVLink wizards.
  const setup = useAgentFcSetup(selectedDroneId);
  const reboot = () => void (selectedProtocol && rebootVehicle(selectedProtocol));

  const compassResults: CompassResultEntry[] = Array.from(cal.compass.compassResults, ([id, r]) => ({ ...r, compassId: id }));
  const compassDone = cal.compass.status === "success";
  const compassTurned = compassDone && compassResults.some((r) => r.oldOrientation !== r.newOrientation && r.newOrientation !== 0);

  return (
    <div className="flex flex-col gap-3">
      <CalibrationSteps>
        <AgentSetupStep setup={setup} wizard="ground" step="accel" title={t("accelCalibrationTitle")}>
          <CalibrationWizard
            title={t("accelCalibrationTitle")}
            description={t("accelCalibrationDesc")}
            steps={ol(ACCEL_STEPS)}
            currentStep={cal.accel.currentStep}
            status={cal.accel.status}
            progress={cal.accel.progress}
            statusMessage={cal.accel.message}
            waitingForConfirm={cal.accel.waitingForConfirm}
            onConfirm={cal.confirmAccelPosition}
            onStart={() => cal.startCalibration("accel", cal.setAccel, ACCEL_STEPS.length)}
            blockedReason={cal.blockedReason}
            onCancel={() => cal.cancelCalibration("accel", cal.setAccel)}
          />
        </AgentSetupStep>
        {cal.accel.needsReboot && cal.accel.status === "success" && (
          <CalibrationRebootBanner label={t("accelCalibrationSaved")} onReboot={reboot} />
        )}

        <AgentSetupStep setup={setup} wizard="ground" step="gyro" title={t("gyroCalibrationTitle")}>
          <CalibrationWizard
            title={t("gyroCalibrationTitle")}
            description={t("gyroCalibrationDesc")}
            steps={ol(GYRO_STEPS)}
            currentStep={cal.gyro.currentStep}
            status={cal.gyro.status}
            progress={cal.gyro.progress}
            statusMessage={cal.gyro.message}
            onStart={() => cal.startCalibration("gyro", cal.setGyro, GYRO_STEPS.length)}
            blockedReason={cal.blockedReason}
            onCancel={() => cal.cancelCalibration("gyro", cal.setGyro)}
          />
        </AgentSetupStep>

        <AgentSetupStep setup={setup} wizard="ground" step="compass" title={t("compassCalibrationTitle")}>
          <CalibrationWizard
            title={t("compassCalibrationTitle")}
            description={t("compassCalibrationDesc")}
            steps={ol(COMPASS_STEPS)}
            currentStep={cal.compass.currentStep}
            status={cal.compass.status}
            progress={cal.compass.progress}
            statusMessage={cal.compass.message}
            waitingForConfirm={cal.compass.waitingForConfirm}
            onConfirm={cal.acceptCompass}
            confirmLabel={t("acceptOffsets")}
            compassProgress={compassProgressEntries(cal.compass)}
            compassResults={compassResults}
            failureFixes={cal.compass.failureFixes}
            onForceSave={cal.forceCompassSave}
            preTips={[1, 2, 3, 4].map((n) => t(`compassTip${n}`))}
            onStart={() => cal.startCalibration("compass", cal.setCompass, COMPASS_STEPS.length)}
            blockedReason={cal.blockedReason}
            onCancel={() => cal.cancelCalibration("compass", cal.setCompass)}
          >
            {connected && !cal.isPx4 && cal.compass.status === "idle" && (
              <CompassPreflightChecks compassParams={cal.compassParams} setCompassParams={cal.setCompassParams} />
            )}
          </CalibrationWizard>
        </AgentSetupStep>
        {cal.compass.needsReboot && compassDone && (
          <CalibrationRebootBanner label={t("compassOffsetsSaved")} onReboot={reboot} />
        )}
        {compassTurned && (
          <div className="rounded-md bg-status-warning/10 px-3 py-2.5">
            <p className="text-ui font-medium text-status-warning">{t("compassOrientationChanged")}</p>
            <p className="mt-0.5 text-xs text-text-secondary">{t("compassOrientationChangedDesc")}</p>
          </div>
        )}

        <ArduPilotCalibrations
          connected={connected}
          gates={gates}
          setup={setup}
          blockedReason={cal.blockedReason}
          level={cal.level} airspeed={cal.airspeed} baro={cal.baro}
          esc={cal.esc} compassmot={cal.compassmot} baroPressure={cal.baroPressure}
          startCalibration={cal.startCalibration} cancelCalibration={cal.cancelCalibration}
          setLevel={cal.setLevel} setAirspeed={cal.setAirspeed} setBaro={cal.setBaro}
          setEsc={cal.setEsc} setCompassmot={cal.setCompassmot}
        />

        {cal.isPx4 && (
          <PX4CalibrationsSection
            px4QuickLevel={cal.px4QuickLevel}
            blockedReason={cal.blockedReason}
            px4GnssMagCal={cal.px4GnssMagCal}
            startPx4QuickLevel={cal.startPx4QuickLevel}
            startPx4GnssMagCal={cal.startPx4GnssMagCal}
            cancelCalibration={cal.cancelCalibration}
            setPx4QuickLevel={cal.setPx4QuickLevel}
          />
        )}
      </CalibrationSteps>

      {cal.calDiff && cal.calDiff.length > 0 && cal.calDiffType && (
        <CalibrationDiffTable
          calDiff={cal.calDiff}
          calDiffType={cal.calDiffType}
          onDismiss={() => { cal.setCalDiff(null); cal.setCalDiffType(null); }}
        />
      )}
      {cal.logEntries.length > 0 && <CalibrationLog logEntries={cal.logEntries} onClear={() => cal.setLogEntries([])} />}
    </div>
  );
}
