"use client";

import { useOptionLabels } from "@/lib/i18n/option-labels";
import type { FlashMethod, FirmwareStack } from "@/lib/protocol/firmware/types";
import { AlertTriangle, Zap, Usb } from "lucide-react";
import { useTranslations } from "next-intl";
import type { UsbDeviceInfo } from "@/lib/usb-device-manager";
import type { FirmwareType } from "@/lib/protocol/types";
import { FIRMWARE_NAMES, firmwareFamily } from "../workbench/vehicle-gate";
import { FIRMWARE_STACKS, type FlashMethodChoice } from "./firmware-constants";

// ── DFU Status Banner ──────────────────────────────────

export function DfuStatusBanner({
  dfuDevices, selectedDroneId, usbSupported, isFlashing, onDetectDfu,
}: {
  dfuDevices: UsbDeviceInfo[];
  selectedDroneId: string | null;
  usbSupported: boolean;
  isFlashing: boolean;
  onDetectDfu: () => void;
}) {
  const tm = useTranslations("fcPanels.firmwareCommonSections");
  if (dfuDevices.length > 0) {
    return (
      <div className="rounded-md bg-status-success/10 p-3 space-y-2">
        <p className="text-xs text-status-success font-semibold">{tm("dfuDeviceConnected")}</p>
        <p className="text-2xs text-text-secondary">{tm("readyToFlash", { names: dfuDevices.map((d) => d.label).join(", ") })}</p>
      </div>
    );
  }
  if (selectedDroneId) {
    return (
      <div className="rounded-md bg-status-warning/10 p-3 space-y-2">
        <p className="text-xs text-status-warning font-semibold">{tm("fcConnectedViaMAVLink")}</p>
        <p className="text-2xs text-text-secondary">
          {tm("yourFCIsConnectedVia")}
        </p>
        {usbSupported && (
          <button onClick={onDetectDfu} disabled={isFlashing}
            className="rounded-md flex items-center gap-1.5 px-3 py-1.5 text-2xs font-semibold border border-border-default text-text-secondary hover:text-text-primary hover:bg-bg-tertiary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors">
            <Usb size={12} /> {tm("scanForDFU")}
          </button>
        )}
      </div>
    );
  }
  return (
    <div className="rounded-lg border border-border-default bg-bg-secondary p-3 space-y-2">
      <p className="text-xs text-text-secondary font-semibold">{tm("noConnection")}</p>
      <p className="text-2xs text-text-tertiary">
        {tm("connectYourFCInDFU")}
      </p>
      {usbSupported && (
        <button onClick={onDetectDfu} disabled={isFlashing}
          className="rounded-md flex items-center gap-1.5 px-3 py-1.5 text-2xs font-semibold border border-border-default text-text-secondary hover:text-text-primary hover:bg-bg-tertiary disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer transition-colors">
          <Usb size={12} /> {tm("scanForDFU")}
        </button>
      )}
    </div>
  );
}

// ── Firmware Stack Selector ────────────────────────────

export function FirmwareStackSelector({
  firmwareStack, setFirmwareStack, isFlashing, setUseCustom, firmwareType,
}: {
  firmwareStack: FirmwareStack;
  setFirmwareStack: (s: FirmwareStack) => void;
  isFlashing: boolean;
  setUseCustom: (v: boolean) => void;
  /** What the connected flight controller runs. */
  firmwareType?: FirmwareType;
}) {
  const ol = useOptionLabels();
  const tm = useTranslations("fcPanels.firmwareCommonSections");
  const t = useTranslations("flashTool.ados");
  const connected = firmwareType && firmwareFamily(firmwareType);
  return (
    <div className="@container rounded-lg border border-border-default bg-bg-secondary p-3 space-y-3">
      <h2 className="text-ui font-medium text-text-primary">{tm("firmwareStack")}</h2>
      <div
        role="radiogroup"
        aria-label={t("a11y.stackGroupLabel")}
        className="grid grid-cols-2 gap-2 @min-[560px]:grid-cols-3"
      >
        {ol(FIRMWARE_STACKS).map(({ id, label, labelKey }) => {
          const isActive = firmwareStack === id;
          return (
            <button key={id}
              role="radio"
              aria-checked={isActive}
              onClick={() => { setFirmwareStack(id); setUseCustom(false); }}
              disabled={isFlashing}
              className={`flex-1 rounded-md px-3 py-2 text-xs font-medium border cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed transition-colors ${
                isActive ? "border-accent-primary text-accent-primary bg-accent-primary/10" : "border-border-default text-text-secondary hover:text-text-primary"
              }`}>
              {labelKey ? t(labelKey) : label}
            </button>
          );
        })}
      </div>
      {connected && connected !== "other" && <p className="text-2xs text-text-tertiary">{tm("detected", { vehicle: FIRMWARE_NAMES[connected] })}</p>}
    </div>
  );
}

// ── Flash Method Selector ──────────────────────────────

export function FlashMethodSelector({
  flashMethod, setFlashMethod, currentFlashMethods, serialSupported, usbSupported, dfuDevices,
}: {
  flashMethod: FlashMethod;
  setFlashMethod: (m: FlashMethod) => void;
  currentFlashMethods: FlashMethodChoice[];
  serialSupported: boolean;
  usbSupported: boolean;
  dfuDevices: UsbDeviceInfo[];
}) {
  const tm = useTranslations("fcPanels.firmwareCommonSections");
  const tMethod = useTranslations("flashTool.method");
  return (
    <div className="rounded-lg border border-border-default bg-bg-secondary p-3 space-y-3">
      <h2 className="text-ui font-medium text-text-primary">{tm("flashMethod")}</h2>
      <div className="flex gap-3">
        {currentFlashMethods.map(({ id, labelKey, icon: Icon, helpKey }) => {
          const disabled = ((id === "st-rom-serial" || id === "px4-serial") && !serialSupported) || (id === "dfu" && !usbSupported);
          return (
            <button key={id} onClick={() => !disabled && setFlashMethod(id)} disabled={disabled}
              className={`flex-1 rounded-md px-3 py-2 text-left border cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed ${
                flashMethod === id ? "border-accent-primary text-accent-primary bg-accent-primary/10" : "border-border-default text-text-secondary"
              }`}>
              <div className="flex items-center gap-1.5">
                <Icon size={12} />
                <span className="text-xs font-semibold">{tMethod(labelKey)}</span>
              </div>
              <p className="text-2xs text-text-tertiary mt-0.5">{tMethod(helpKey)}</p>
            </button>
          );
        })}
      </div>
      {(flashMethod === "dfu" || flashMethod === "auto") && usbSupported && (
        <div className="mt-2">
          {dfuDevices.length > 0
            ? <p className="text-2xs text-status-success">{tm("dfuReady", { count: dfuDevices.length, names: dfuDevices.map((d) => d.label).join(", ") })}</p>
            : <p className="text-2xs text-text-tertiary">{tm("noDFUDevicesDetectedUse")}</p>
          }
        </div>
      )}
    </div>
  );
}

// ── Pre-Flash Checklist ────────────────────────────────

export interface ChecklistItem {
  key: string;
  /** Under `flashTool.ados`. */
  labelKey: string;
}

export function PreFlashChecklist({
  items, checked, setChecked, intro,
}: {
  items: readonly ChecklistItem[];
  checked: Record<string, boolean>;
  setChecked: (key: string, value: boolean) => void;
  intro?: string;
}) {
  const t = useTranslations("flashTool.ados");
  return (
    <div className="rounded-lg border border-border-default bg-bg-secondary p-3 space-y-3">
      <h2 className="text-xs font-semibold text-status-warning flex items-center gap-2">
        <AlertTriangle size={14} />
        {t("checklist.title")}
      </h2>
      <p className="text-2xs text-text-tertiary">
        {intro ?? t("checklist.fcIntro")}
      </p>
      <div className="space-y-2">
        {items.map(({ key, labelKey }) => (
          <label key={key} className="flex items-center gap-2 text-xs text-text-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={checked[key] ?? false}
              onChange={(e) => setChecked(key, e.target.checked)}
              className="accent-accent-primary"
            />
            {t(labelKey)}
          </label>
        ))}
      </div>
    </div>
  );
}

// ── Firmware Source Toggle ──────────────────────────────

export function FirmwareSourceToggle({
  firmwareStack, useCustom, setUseCustom, customFileAccept, customFile, onCustomFile,
}: {
  firmwareStack: FirmwareStack;
  useCustom: boolean;
  setUseCustom: (v: boolean) => void;
  customFileAccept: string;
  customFile: File | null;
  onCustomFile: (e: React.ChangeEvent<HTMLInputElement>) => void;
}) {
  const tm = useTranslations("fcPanels.firmwareCommonSections");
  const label = firmwareStack === "ardupilot" ? "ArduPilot" : firmwareStack === "betaflight" ? "Betaflight" : "PX4";
  return (
    <div className="rounded-lg border border-border-default bg-bg-secondary p-3 space-y-3">
      <h2 className="text-ui font-medium text-text-primary flex items-center gap-2">
        <Zap size={14} />
        {tm("source")}
      </h2>
      <div className="flex gap-3">
        <button onClick={() => setUseCustom(false)}
          className={`flex-1 rounded-md px-3 py-2 text-xs border cursor-pointer ${!useCustom ? "border-accent-primary text-accent-primary bg-accent-primary/10" : "border-border-default text-text-secondary"}`}>
          {tm("official", { name: label })}
        </button>
        <button onClick={() => setUseCustom(true)}
          className={`flex-1 rounded-md px-3 py-2 text-xs border cursor-pointer ${useCustom ? "border-accent-primary text-accent-primary bg-accent-primary/10" : "border-border-default text-text-secondary"}`}>
          {tm("customFile")}
        </button>
      </div>
      {useCustom && (
        <div>
          <label className="text-2xs text-text-tertiary block mb-1">{tm("firmwareFile", { types: customFileAccept })}</label>
          <input type="file" accept={customFileAccept} onChange={onCustomFile}
            className="w-full text-xs text-text-secondary file:bg-bg-tertiary file:text-text-primary file:border file:border-border-default file:px-3 file:py-1.5 file:text-xs file:mr-3 file:cursor-pointer" />
          {customFile && <p className="text-2xs text-text-tertiary mt-1 font-mono">{customFile.name} ({(customFile.size / 1024).toFixed(1)} KB)</p>}
        </div>
      )}
    </div>
  );
}
