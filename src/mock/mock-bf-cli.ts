/**
 * The demo Betaflight board's command-line settings: every setting of the
 * bundled catalog at a plausible value, kept in memory once changed.
 *
 * @license GPL-3.0-only
 */

import type { ParamMetadata } from "@/lib/protocol/param-metadata";
import { loadBfSettingsMetadata } from "@/lib/protocol/param-metadata/bf-settings";
import type { CliSetting, CliSettingChange, CliSettingsCapability, CommandResult } from "@/lib/protocol/types";

/** Settings whose lowest allowed value would look broken. */
const SEEDS: Record<string, string> = {
  gyro_lpf1_static_hz: "250", gyro_lpf1_dyn_min_hz: "250", gyro_lpf1_dyn_max_hz: "500", gyro_lpf2_static_hz: "500",
  dyn_notch_count: "3", dyn_notch_q: "300", dyn_notch_min_hz: "100", dyn_notch_max_hz: "600",
  motor_pwm_protocol: "DSHOT600", motor_poles: "14", serialrx_provider: "CRSF", small_angle: "25",
  vbat_max_cell_voltage: "430", vbat_min_cell_voltage: "330", vbat_warning_cell_voltage: "350", rates_type: "ACTUAL",
};

function seed({ name, values, range }: ParamMetadata): string {
  if (SEEDS[name] !== undefined) return SEEDS[name];
  if (values?.size) return values.get(Math.min(...values.keys()))!;
  return String(range ? Math.min(range.max, Math.max(range.min, 0)) : 0);
}

export class MockBfCli implements CliSettingsCapability {
  private values: Map<string, string> | null = null;

  private async all(): Promise<Map<string, string>> {
    this.values ??= new Map([...(await loadBfSettingsMetadata()).values()].map((meta) => [meta.name, seed(meta)]));
    return this.values;
  }

  async enumerate(): Promise<CliSetting[]> {
    return [...(await this.all())].map(([name, value]) => ({ name, value }));
  }

  async getSetting(name: string): Promise<string | undefined> {
    return (await this.all()).get(name);
  }

  async applySettings(changes: CliSettingChange[]): Promise<CommandResult> {
    const all = await this.all();
    const unknown = changes.find(({ name }) => !all.has(name));
    if (unknown) return { success: false, resultCode: -1, message: `Invalid name: ${unknown.name}` };
    for (const { name, value } of changes) all.set(name, value);
    return { success: true, resultCode: 0, message: "Saved" };
  }
}
