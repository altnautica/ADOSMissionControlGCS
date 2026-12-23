/**
 * Firmware panel constants — vehicle types, firmware stacks, flash methods,
 * pre-flash safety checklist items per stack.
 */

import type { FlashMethod, FirmwareStack } from "@/lib/protocol/firmware/types";
import type { Words } from "@/lib/i18n/words";
import type { ChecklistItem } from "./FirmwareCommonSections";
import { Wifi, Usb, Radio } from "lucide-react";

export const VEHICLE_TYPES = [
  { value: "Copter", label: "ArduCopter (Multirotor)" },
  { value: "Plane", label: "ArduPlane (Fixed Wing)" },
  { value: "Rover", label: "ArduRover (Ground Vehicle)" },
  { value: "Sub", label: "ArduSub (Submarine)" },
];

export const FIRMWARE_STACKS: { id: FirmwareStack; label: string; labelKey?: string }[] = [
  { id: "ardupilot", label: "ArduPilot" },
  { id: "betaflight", label: "Betaflight" },
  { id: "px4", label: "PX4" },
  { id: "ap-periph", label: "AP_Periph (CAN nodes)", labelKey: "apPeriph" },
  { id: "ados-drone-agent", label: "ADOS Drone Agent", labelKey: "stack.drone" },
  { id: "ados-ground-agent", label: "ADOS Ground Agent", labelKey: "stack.ground" },
];

/** Stacks that target a flight controller chip rather than a companion SBC. */
export const FC_STACKS: ReadonlySet<FirmwareStack> = new Set([
  "ardupilot",
  "betaflight",
  "px4",
]);

/** Stacks that target an ADOS companion-computer SBC. */
export const ADOS_STACKS: ReadonlySet<FirmwareStack> = new Set([
  "ados-drone-agent",
  "ados-ground-agent",
]);

/** Stacks that target a CAN-bus peripheral node (flashed over DroneCAN OTA). */
export const PERIPHERAL_STACKS: ReadonlySet<FirmwareStack> = new Set([
  "ap-periph",
]);

export function isAdosStack(stack: FirmwareStack): boolean {
  return ADOS_STACKS.has(stack);
}

export function isFcStack(stack: FirmwareStack): boolean {
  return FC_STACKS.has(stack);
}

export function isPeripheralStack(stack: FirmwareStack): boolean {
  return PERIPHERAL_STACKS.has(stack);
}

/** `labelKey` and `helpKey` are under `flashTool.method`. */
export interface FlashMethodChoice {
  id: FlashMethod;
  labelKey: string;
  helpKey: string;
  icon: typeof Wifi;
}

export const AP_FLASH_METHODS: FlashMethodChoice[] = [
  { id: "auto", labelKey: "auto", icon: Radio, helpKey: "apAutoHelp" },
  { id: "px4-serial", labelKey: "bootloader", icon: Wifi, helpKey: "apBootloaderHelp" },
  { id: "dfu", labelKey: "dfu", icon: Usb, helpKey: "apDfuHelp" },
  { id: "st-rom-serial", labelKey: "rom", icon: Wifi, helpKey: "romHelp" },
];

export const BF_FLASH_METHODS: FlashMethodChoice[] = [
  { id: "auto", labelKey: "auto", icon: Radio, helpKey: "bfAutoHelp" },
  { id: "dfu", labelKey: "dfu", icon: Usb, helpKey: "bfDfuHelp" },
  { id: "st-rom-serial", labelKey: "rom", icon: Wifi, helpKey: "romHelp" },
];

export const PX4_FLASH_METHODS: FlashMethodChoice[] = [
  { id: "auto", labelKey: "auto", icon: Radio, helpKey: "px4AutoHelp" },
  { id: "px4-serial", labelKey: "px4Bootloader", icon: Wifi, helpKey: "px4BootloaderHelp" },
  { id: "dfu", labelKey: "dfu", icon: Usb, helpKey: "px4DfuHelp" },
];

// ── Pre-flash checklists per stack ─────────────────────────

export const FC_CHECKLIST_ITEMS: readonly ChecklistItem[] = [
  { key: "paramBackup", labelKey: "checklist.paramBackup" },
  { key: "propsRemoved", labelKey: "checklist.propsRemoved" },
  { key: "batteryOff", labelKey: "checklist.batteryOff" },
];

export const ADOS_CHECKLIST_ITEMS: readonly ChecklistItem[] = [
  { key: "adosDataLoss", labelKey: "checklist.dataLoss" },
  { key: "adosUsbPower", labelKey: "checklist.usbPower" },
  { key: "adosBackup", labelKey: "checklist.backup" },
];

export const AP_PERIPH_CHECKLIST_ITEMS: readonly ChecklistItem[] = [
  { key: "apPeriphProps", labelKey: "checklist.nodeProps" },
  { key: "apPeriphDisarmed", labelKey: "checklist.disarmed" },
  { key: "apPeriphRebootUnderstood", labelKey: "checklist.nodeReboot" },
];

export const CHECKLIST_ITEMS_BY_STACK: Record<FirmwareStack, readonly ChecklistItem[]> = {
  ardupilot: FC_CHECKLIST_ITEMS,
  betaflight: FC_CHECKLIST_ITEMS,
  px4: FC_CHECKLIST_ITEMS,
  "ap-periph": AP_PERIPH_CHECKLIST_ITEMS,
  "ados-drone-agent": ADOS_CHECKLIST_ITEMS,
  "ados-ground-agent": ADOS_CHECKLIST_ITEMS,
};

/** A listed ArduPilot version in the words of `flashTool.version`. */
export function versionLabel(v: string, words: Words): string {
  const lower = v.toLowerCase();
  if (lower.startsWith("stable") || lower === "official") return words("stable", { version: v.replace(/^stable-/i, "") });
  return lower === "beta" || lower === "latest" || lower === "dev" ? words(lower) : v;
}
