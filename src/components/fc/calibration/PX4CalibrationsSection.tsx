"use client";

import { useOptionLabels } from "@/lib/i18n/option-labels";
import { useTranslations } from "next-intl";
import type { CalibrationState } from "./calibration-types";
import { LEVEL_STEPS } from "./calibration-types";
import { CalibrationWizard } from "./CalibrationWizard";
import { CalibrationRebootBanner } from "./CalibrationRebootBanner";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { rebootVehicle } from "@/lib/fc/vehicle-restart";
import { Input } from "@/components/ui/input";
import { useState } from "react";

interface PX4CalibrationsSectionProps {
  px4QuickLevel: CalibrationState;
  px4GnssMagCal: CalibrationState;
  /** Set while a calibration may not start (vehicle armed or arm state unknown). */
  blockedReason?: string;
  startPx4QuickLevel: () => void;
  startPx4GnssMagCal: (yawDeg: number) => void;
  cancelCalibration: (type: string, setter: React.Dispatch<React.SetStateAction<CalibrationState>>) => void;
  setPx4QuickLevel: React.Dispatch<React.SetStateAction<CalibrationState>>;
}

export function PX4CalibrationsSection({
  px4QuickLevel,
  px4GnssMagCal,
  blockedReason,
  startPx4QuickLevel,
  startPx4GnssMagCal,
  cancelCalibration,
  setPx4QuickLevel,
}: PX4CalibrationsSectionProps) {
  const ol = useOptionLabels();
  const tr = useTranslations("fcPanels.pX4CalibrationsSection");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const reboot = () => void (selectedProtocol && rebootVehicle(selectedProtocol));
  // The command calibrates against this yaw, so it is never defaulted: an
  // empty field is NaN and the protocol layer refuses it.
  const [yawText, setYawText] = useState("");
  const yawDeg = yawText.trim() === "" ? Number.NaN : Number(yawText);
  const yawInvalid = yawText.trim() !== "" && !(yawDeg >= 0 && yawDeg < 360);

  return (
    <>
      {/* PX4 Quick Level */}
      <CalibrationWizard
        title={tr("quickLevelPX4")}
        description={tr("setLevelReferenceFromCurrent")}
        steps={ol(LEVEL_STEPS)}
        currentStep={px4QuickLevel.currentStep}
        status={px4QuickLevel.status}
        progress={px4QuickLevel.progress}
        statusMessage={px4QuickLevel.message}
        onStart={startPx4QuickLevel}
        blockedReason={blockedReason}
        onCancel={() => cancelCalibration("level", setPx4QuickLevel)}
      />

      {/* PX4 Quick Level Reboot Banner */}
      {px4QuickLevel.needsReboot && px4QuickLevel.status === "success" && (
        <CalibrationRebootBanner label={tr("quickLevelCalibrationSaved")} onReboot={reboot} />
      )}

      <CalibrationWizard
        title={tr("knownHeadingCompassCalibration")}
        description={tr("calibrateTheCompassFromThe")}
        steps={[{ label: tr("heading"), description: tr("headingStep") }]}
        currentStep={px4GnssMagCal.currentStep}
        status={px4GnssMagCal.status}
        progress={px4GnssMagCal.progress}
        statusMessage={px4GnssMagCal.message}
        preTips={[1, 2, 3].map((n) => tr(`headingTip${n}`))}
        onStart={() => startPx4GnssMagCal(yawDeg)}
        blockedReason={blockedReason}
      >
        <div className="max-w-60">
          <Input
            id="fixed-yaw-mag-cal-heading"
            label={tr("vehicleHeadingTrueDegrees")}
            type="number"
            min={0}
            max={359}
            step={1}
            unit="°"
            value={yawText}
            onChange={(e) => setYawText(e.target.value)}
            error={yawInvalid ? tr("headingRange") : undefined}
          />
        </div>
      </CalibrationWizard>

      {/* GNSS Mag Cal Reboot Banner */}
      {px4GnssMagCal.needsReboot && px4GnssMagCal.status === "success" && (
        <CalibrationRebootBanner label={tr("compassCalibrationSaved")} onReboot={reboot} />
      )}
    </>
  );
}
