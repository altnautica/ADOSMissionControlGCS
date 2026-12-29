// Exempt from 300 LOC soft rule: pure mock fixture data.
/**
 * @module mock/agent/peripherals
 * @description The devices attached to each kind of demo node, as its agent
 * lists them.
 * @license GPL-3.0-only
 */

import type { RadioBlock } from "@/lib/agent/agent-api.generated";
import type { PeripheralInfo } from "@/lib/agent/types";
import type { NodeProfile } from "@/lib/nodes/node-profile";
import { MOCK_GS_ADAPTERS, MOCK_GS_RADIO, MOCK_RADIO } from "./radio";

/** A video radio's channel as text. */
const onChannel = (radio: RadioBlock) => `ch${radio.channel} (${radio.freqMhz} MHz)`;

export const MOCK_PERIPHERALS: PeripheralInfo[] = [
  { name: "BME280", type: "barometer", category: "sensor", bus: "I2C-1", address: "0x76", rate_hz: 50, status: "ok", last_reading: "101325 Pa / 24.3C" },
  { name: "MPU6050", type: "imu", category: "sensor", bus: "I2C-1", address: "0x68", rate_hz: 1000, status: "ok", last_reading: "ax=0.02 ay=-0.01 az=9.81" },
  { name: "BN-880", type: "gps", category: "sensor", bus: "UART-2", address: "115200", rate_hz: 10, status: "ok", last_reading: "3D Fix, 17 sats, HDOP 0.8" },
  { name: "TFMini-S", type: "rangefinder", category: "sensor", bus: "UART-3", address: "115200", rate_hz: 100, status: "ok", last_reading: "2.34 m" },
  { name: "PMW3901", type: "optical_flow", category: "sensor", bus: "SPI-0", address: "CS0", rate_hz: 80, status: "warning", last_reading: "dx=12 dy=-3 quality=142" },
  { name: "Pi Camera v3", type: "camera", category: "camera", bus: "CSI-0", address: "N/A", rate_hz: 30, status: "ok", last_reading: "1920x1080 @ 30fps H.264" },
  { name: "RTL8812EU", type: "video_tx", category: "video", bus: "USB-C", address: "wlan1", rate_hz: 0, status: "ok", last_reading: `${MOCK_RADIO.txPowerDbm} dBm, ${onChannel(MOCK_RADIO)}, ${((MOCK_RADIO.bitrateKbps ?? 0) / 1000).toFixed(1)} Mbps` },
  { name: "SimpleBGC", type: "gimbal_controller", category: "gimbal", bus: "UART-4", address: "115200", rate_hz: 50, status: "ok", last_reading: "pitch=-15.2 roll=0.3 yaw=142.8" },
];

const GROUND_STATION_PERIPHERALS: PeripheralInfo[] = [
  ...MOCK_GS_ADAPTERS.map((a): PeripheralInfo => ({
    name: "RTL8812EU", type: "video_rx", category: "video", bus: "USB", address: a.iface, rate_hz: 0, status: "ok", last_reading: onChannel(MOCK_GS_RADIO),
  })),
  { name: "u-blox GNSS Receiver", type: "gps", category: "sensor", bus: "USB", address: "/dev/ttyACM0", rate_hz: 5, status: "ok", last_reading: "3D Fix" },
  { name: "OLED 128x64 (SSD1306)", type: "oled", category: "display", bus: "I2C-1", address: "0x3C", rate_hz: 0, status: "ok", last_reading: "128x64" },
];

const VISOR_PERIPHERALS: PeripheralInfo[] = [
  { name: "Sensor hub", type: "sensor_hub", category: "sensor", bus: "USB", address: "/dev/ttyACM0", rate_hz: 1000, status: "ok", last_reading: "IMU, barometer, magnetometer, GNSS" },
  { name: "cam_fl", type: "camera", category: "camera", bus: "CSI-0", address: "/dev/video0", rate_hz: 20, status: "ok", last_reading: "1920x1200 @ 20fps" },
  { name: "cam_fr", type: "camera", category: "camera", bus: "CSI-1", address: "/dev/video2", rate_hz: 20, status: "ok", last_reading: "1920x1200 @ 20fps" },
];

/** A fresh copy of what is attached to a node of `profile`. */
export function mockPeripheralsFor(profile: NodeProfile): PeripheralInfo[] {
  const list =
    profile === "ground-station"
      ? GROUND_STATION_PERIPHERALS
      : profile === "visor"
        ? VISOR_PERIPHERALS
        : profile === "drone"
          ? MOCK_PERIPHERALS
          : [];
  return list.map((p) => ({ ...p }));
}
