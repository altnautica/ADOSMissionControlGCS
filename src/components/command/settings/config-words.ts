/**
 * @module command/settings/config-words
 * @description Readable names for config keys no page has named, and the keys
 * gathered under the block they belong to.
 * @license GPL-3.0-only
 */

import type { ConfigLeaf, ConfigSchema } from "@/lib/agent/config-schema";

/** Parts of a key that are written their own way in a sentence. */
const WORDS: Readonly<Record<string, string>> = {
  api: "API", apn: "APN", ble: "BLE", can: "CAN", cors: "CORS", crsf: "CRSF", dhcp: "DHCP", dns: "DNS", fc: "FC",
  fec: "FEC", fps: "FPS", gnss: "GNSS", gpio: "GPIO", gps: "GPS", hdmi: "HDMI", hmac: "HMAC", http: "HTTP",
  https: "HTTPS", i2c: "I2C", id: "ID", ids: "IDs", imu: "IMU", ip: "IP", lan: "LAN", lcd: "LCD", lora: "LoRa",
  mac: "MAC", mavlink: "MAVLink", mcp: "MCP", mcs: "MCS", mdns: "mDNS", mtu: "MTU", nic: "NIC", oled: "OLED", pps: "PPS",
  rc: "RC", rf: "RF", rssi: "RSSI", rtcm: "RTCM", rtk: "RTK", rtl: "RTL", snr: "SNR", spi: "SPI", ssid: "SSID",
  tcp: "TCP", tls: "TLS", tx: "TX", rx: "RX", udp: "UDP", ui: "UI", url: "URL", usb: "USB", uvc: "UVC",
  vio: "VIO", wfb: "WFB", wifi: "Wi-Fi", ws: "WebSocket",
};

/** Units a key ends in, as they are shown. */
const UNITS: Readonly<Record<string, string>> = {
  m: "m", s: "s", ms: "ms", us: "µs", hz: "Hz", khz: "kHz", mhz: "MHz", dbm: "dBm", db: "dB", mb: "MB", gb: "GB",
  mv: "mV", deg: "°", percent: "%", pct: "%", kbps: "kbps", mps: "m/s", seconds: "s", minutes: "min",
};

/** `tx_power_dbm` as "TX power (dBm)". */
export function configLabel(token: string): string {
  const parts = token.split("_").filter(Boolean);
  const last = parts[parts.length - 1];
  const unit = parts.length > 1 && Object.hasOwn(UNITS, last) ? UNITS[last] : null;
  const words = (unit === null ? parts : parts.slice(0, -1)).map((p) => (Object.hasOwn(WORDS, p) ? WORDS[p] : p)).join(" ");
  // A name with its own first letter (mDNS) keeps it.
  const first = Object.hasOwn(WORDS, parts[0]) ? words : words.charAt(0).toUpperCase() + words.slice(1);
  return unit === null ? first : `${first} (${unit})`;
}

/** The path of the blocks above a key: "Video › WFB". */
export function configPath(key: string): string {
  return key.split(".").slice(0, -1).map(configLabel).join(" › ");
}

/** The lowercase text a key is found by. */
export function keyWords(leaf: ConfigLeaf): string {
  return `${leaf.key} ${leaf.key.split(".").map(configLabel).join(" ")} ${leaf.description ?? ""}`.toLowerCase();
}

/** The leaves under their first segment, in schema order. */
export function groupByBlock(schema: ConfigSchema): { block: string; leaves: ConfigLeaf[] }[] {
  const blocks = new Map<string, ConfigLeaf[]>();
  for (const leaf of schema.values()) {
    const block = leaf.key.split(".")[0];
    const held = blocks.get(block);
    if (held) held.push(leaf);
    else blocks.set(block, [leaf]);
  }
  return [...blocks].map(([block, leaves]) => ({ block, leaves }));
}
