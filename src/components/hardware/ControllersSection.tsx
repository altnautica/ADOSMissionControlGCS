"use client";

/**
 * @module hardware/ControllersSection
 * @description The controller plugged into this computer: what is detected,
 * whether its sticks fly the aircraft, its calibration, deadzone and curve,
 * and the live stick readings. Cards for a card grid.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { SettingRow, SettingSelect, SettingSwitch } from "@/components/ui/setting-row";
import { Slider } from "@/components/ui/slider";
import { StatusDot } from "@/components/ui/status-dot";
import { DEADZONE_MAX, DEADZONE_MIN, useInputStore } from "@/stores/input-store";
import { specString } from "@/lib/cockpit/spec-strings";

const JoystickCalibrationWizard = dynamic(
  () => import("./JoystickCalibrationWizard").then((m) => ({ default: m.JoystickCalibrationWizard })),
  { ssr: false }
);

const READOUT = "flex w-10 shrink-0 items-center justify-end font-mono text-xs tabular-nums text-text-secondary";

const AXIS_LABEL_KEYS = ["roll", "pitch", "throttle", "yaw"] as const;

function AxisBar({ label, value }: { label: string; value: number }) {
  const clamped = Math.max(-1, Math.min(1, value));
  const percent = ((clamped + 1) / 2) * 100;

  return (
    <div className="flex items-center gap-3">
      <span className="w-16 text-xs text-text-secondary">{label}</span>
      <div className="relative h-3 flex-1 overflow-hidden rounded-sm bg-bg-tertiary">
        {/* center line */}
        <div className="absolute left-1/2 top-0 bottom-0 w-px bg-border-default" />
        {/* value bar */}
        <div
          className="absolute top-0 bottom-0 bg-accent-primary/60 "
          style={{
            left: clamped >= 0 ? "50%" : `${percent}%`,
            width: `${Math.abs(clamped) * 50}%`,
          }}
        />
        {/* value indicator */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-accent-primary "
          style={{ left: `${percent}%` }}
        />
      </div>
      <span className="text-2xs font-mono text-text-tertiary w-10 text-right tabular-nums">
        {clamped.toFixed(2)}
      </span>
    </div>
  );
}

export function ControllersSection() {
  const tq = useTranslations("hardware.controllersSection");
  const t = useTranslations("inputDevices");
  const activeController = useInputStore((s) => s.activeController);
  const axes = useInputStore((s) => s.axes);
  const deadzone = useInputStore((s) => s.deadzone);
  const expo = useInputStore((s) => s.expo);
  const setDeadzone = useInputStore((s) => s.setDeadzone);
  const setExpo = useInputStore((s) => s.setExpo);
  const gamepadId = useInputStore((s) => s.gamepadId);
  const calibration = useInputStore((s) =>
    s.gamepadId ? (s.calibrations[s.gamepadId] ?? null) : null,
  );
  const clearCalibration = useInputStore((s) => s.clearCalibration);
  const manualControlEnabled = useInputStore((s) => s.manualControlEnabled);
  const setManualControlEnabled = useInputStore((s) => s.setManualControlEnabled);
  const manualControlLinkBlock = useInputStore((s) => s.manualControlLinkBlock);
  const txMode = useInputStore((s) => s.txMode);
  const setTxMode = useInputStore((s) => s.setTxMode);
  const [showCalWizard, setShowCalWizard] = useState(false);

  const isConnected = activeController !== "none";
  const hasGamepad = activeController === "gamepad";

  const controllerLabel: Record<string, string> = {
    keyboard: t("keyboard"),
    gamepad: t("gamepadConnected"),
    rc_tx: t("rcTransmitter"),
    none: t("noController"),
  };

  return (
    <>
      <Card title={tq("browserTitle")} help={t("tuningHelp")}>
        <SettingRow label={t("detectedControllers")}>
          <span className="flex items-center gap-2 text-xs text-text-primary">
            <StatusDot status={isConnected ? "good" : "offline"} label={controllerLabel[activeController]} />
            {controllerLabel[activeController]}
          </span>
        </SettingRow>
        <SettingSwitch
          label={tq("stickControl")}
          help={tq("letsTheGamepadFlyThe")}
          note={hasGamepad ? undefined : tq("noGamepadIsReportingConnect")}
          checked={manualControlEnabled}
          disabled={!hasGamepad}
          onChange={setManualControlEnabled}
        />
        {manualControlLinkBlock && (
          <p role="status" className="text-xs text-status-warning">
            {t("manualControlLinkBlocked", { reason: manualControlLinkBlock })}
          </p>
        )}
        {hasGamepad && gamepadId && (
          // Per controller, per physical axis.
          <SettingRow label={tq("calibration")} note={calibration ? tq("calibrated") : tq("notCalibrated")}>
            <span className="flex gap-1">
              {calibration && (
                <Button variant="ghost" size="sm" className="pointer-coarse:min-h-12" onClick={() => clearCalibration(gamepadId)}>
                  {tq("reset")}
                </Button>
              )}
              <Button variant="secondary" size="sm" className="pointer-coarse:min-h-12" onClick={() => setShowCalWizard(true)}>
                {calibration ? tq("recalibrate") : tq("calibrate")}
              </Button>
            </span>
          </SettingRow>
        )}
        <SettingRow label={t("deadzone")}>
          <Slider label={t("deadzone")} min={DEADZONE_MIN} max={DEADZONE_MAX} step={0.01} value={deadzone} onChange={setDeadzone} />
          <span className={READOUT}>{deadzone.toFixed(2)}</span>
        </SettingRow>
        <SettingRow
          label={specString("controls.expo_direct_only")}
          note={<span data-testid="expo-route-hint">{specString("controls.expo_direct_only_summary")}</span>}
        >
          <Slider label={specString("controls.expo_direct_only")} min={0} max={1} step={0.1} value={expo} onChange={setExpo} />
          <span className={READOUT}>{expo.toFixed(1)}</span>
        </SettingRow>
      </Card>

      <Card title={t("axisMapping")}>
        <SettingSelect
          label={t("stickMode")}
          value={String(txMode)}
          onChange={(v) => setTxMode(v === "1" ? 1 : 2)}
          options={[
            { value: "2", label: t("stickMode2") },
            { value: "1", label: t("stickMode1") },
          ]}
        />
        <div className="flex flex-1 flex-col justify-evenly gap-3 pt-2">
          {AXIS_LABEL_KEYS.map((labelKey, i) => (
            <AxisBar key={labelKey} label={t(labelKey)} value={axes[i]} />
          ))}
        </div>
        {showCalWizard && <JoystickCalibrationWizard onClose={() => setShowCalWizard(false)} />}
      </Card>
    </>
  );
}
