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
  vio: "VIO", wfb: "WFB", wifi: "Wi-Fi", ws: "WebSocket", websocket: "WebSocket", agl: "AGL", cca: "CCA", csi: "CSI", dfs: "DFS", erp: "ERP",
  ados: "ADOS", sei: "SEI", whep: "WHEP", urls: "URLs",
  // Short forms, written out.
  addr: "address", alt: "altitude", bw: "bandwidth", conf: "confidence", cr: "coding rate", dir: "folder",
  dist: "distance", dur: "duration", fov: "field of view", frac: "fraction", freq: "frequency", fw: "fixed wing",
  hflip: "flip horizontally", iface: "interface", lat: "latitude", lon: "longitude", mgmt: "management",
  odr: "output rate", pos: "position", pwr: "power", ref: "reference", reg: "regulatory", reid: "re-identification",
  sf: "spreading factor", shm: "shared memory", vflip: "flip vertically",
};

/** Units a key ends in, as they are shown. */
const UNITS: Readonly<Record<string, string>> = {
  m: "m", s: "s", ms: "ms", us: "µs", hz: "Hz", khz: "kHz", mhz: "MHz", dbm: "dBm", db: "dB", mb: "MB", gb: "GB",
  mv: "mV", deg: "°", percent: "%", pct: "%", kbps: "kbps", mps: "m/s", seconds: "s", minutes: "min",
  a: "A", ohm: "Ω", mw: "mW", ns: "ns", dbi: "dBi", gib: "GiB", days: "days", mps2: "m/s²", cdeg: "0.01°", dc: "0.1 °C",
};

/** `tx_power_dbm` as "TX power (dBm)", `voltage_drop_mv_per_s` as "Voltage
 * drop (mV/s)". */
export function configLabel(token: string): string {
  const parts = token.split("_").filter(Boolean);
  const unitAt = (i: number) => (i > 0 && Object.hasOwn(UNITS, parts[i]) ? UNITS[parts[i]] : null);
  const end = parts.length;
  const over = parts[end - 2] === "per" ? unitAt(end - 3) : null;
  const last = unitAt(end - 1);
  const unit = over !== null && last !== null ? `${over}/${last}` : last;
  const words = parts.slice(0, unit === null ? end : unit === last ? end - 1 : end - 3).map((p) => (Object.hasOwn(WORDS, p) ? WORDS[p] : p)).join(" ");
  // A name with its own first letter (mDNS) keeps it.
  const first = Object.hasOwn(WORDS, parts[0]) && /[A-Z]/.test(WORDS[parts[0]]) ? words : words.charAt(0).toUpperCase() + words.slice(1);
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
