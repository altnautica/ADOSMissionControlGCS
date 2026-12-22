/**
 * @module home/metrics
 * @description Every reading the quick-value grid can show. A metric belongs to
 * a source, not to a profile: a node is offered the metrics whose source it
 * has, so a new profile needs no list of its own. A reading that is not current
 * is null and shows as a dash.
 * @license GPL-3.0-only
 */

import { knownRemainingPct } from "@/lib/battery";
import { batteryBand, type BatteryThresholds } from "@/lib/battery-bands";
import { isFresh } from "@/lib/telemetry/freshness";
import type { StatTone } from "@/components/ui/stat";
import { useAgentSystemStore } from "@/stores/agent-system-store";
import { useDroneStore } from "@/stores/drone-store";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { useTelemetryStore } from "@/stores/telemetry-store";

/** Where a reading comes from: the flight controller, the node's own computer,
 * or a ground station's radio. */
export type MetricSource = "fc" | "agent" | "groundLink";

export interface MetricReading {
  value: string | null;
  tone?: StatTone;
}

export interface Metric {
  id: string;
  source: MetricSource;
  /** `nodeHome.metrics.<labelKey>` */
  labelKey: string;
  unit?: string;
  read: (c: MetricClock) => MetricReading;
}

export interface MetricClock {
  now: number;
  battery: BatteryThresholds;
}

type TelemetryState = ReturnType<typeof useTelemetryStore.getState>;

/** The telemetry rings the metrics read. */
type Channel = "attitude" | "position" | "vfr" | "battery" | "gps" | "wind" | "navController" | "sysStatus";

type Sample<K extends Channel> = NonNullable<ReturnType<TelemetryState[K]["latest"]>>;

function channel<K extends Channel>(name: K, now: number): Sample<K> | undefined {
  const sample = useTelemetryStore.getState()[name].latest();
  return sample && isFresh(sample.timestamp, now) ? (sample as Sample<K>) : undefined;
}

const num = (v: number | null | undefined, digits = 0): string | null =>
  v === null || v === undefined || !Number.isFinite(v) ? null : v.toFixed(digits);

const fc = (
  id: string,
  unit: string | undefined,
  read: (c: MetricClock) => string | null | MetricReading,
): Metric => ({
  id,
  source: "fc",
  labelKey: id,
  unit,
  read: (c) => {
    const r = read(c);
    return r !== null && typeof r === "object" ? r : { value: r };
  },
});

/** Percent in use, worse the higher it is. */
function load(value: number | null | undefined): MetricReading {
  const v = num(value);
  return { value: v, tone: value == null ? "default" : value >= 90 ? "error" : value >= 75 ? "warning" : "default" };
}

const agentLoad = (id: string, field: "cpu_percent" | "memory_percent" | "disk_percent"): Metric => ({
  id,
  source: "agent",
  labelKey: id,
  unit: "%",
  read: () => load(useAgentSystemStore.getState().resources?.[field]),
});

export const METRICS: readonly Metric[] = [
  fc("altitude", "m", ({ now }) => num(channel("position", now)?.relativeAlt, 1)),
  fc("altitudeMsl", "m", ({ now }) => num(channel("position", now)?.alt, 0)),
  fc("groundSpeed", "m/s", ({ now }) => num(channel("vfr", now)?.groundspeed ?? channel("position", now)?.groundSpeed, 1)),
  fc("airspeed", "m/s", ({ now }) => num(channel("vfr", now)?.airspeed ?? channel("position", now)?.airSpeed, 1)),
  fc("climb", "m/s", ({ now }) => num(channel("vfr", now)?.climb ?? channel("position", now)?.climbRate, 1)),
  fc("heading", "°", ({ now }) => num(channel("vfr", now)?.heading ?? channel("attitude", now)?.yaw)),
  fc("waypointDistance", "m", ({ now }) => num(channel("navController", now)?.wpDist)),
  fc("homeDistance", "m", ({ now }) => {
    const at = channel("position", now);
    // Home is latched state: sent rarely, so it carries no age limit.
    const home = useTelemetryStore.getState().homePosition.latest();
    if (!at || !home) return null;
    const north = (at.lat - home.lat) * 111_320;
    const east = (at.lon - home.lon) * 111_320 * Math.cos((at.lat * Math.PI) / 180);
    return num(Math.hypot(north, east));
  }),
  fc("throttle", "%", ({ now }) => num(channel("vfr", now)?.throttle)),
  fc("battery", "%", ({ now, battery }) => {
    const pct = knownRemainingPct(channel("battery", now)?.remaining);
    const band = batteryBand(pct, battery);
    return { value: num(pct), tone: band === "critical" ? "error" : band === "warning" ? "warning" : "default" };
  }),
  fc("voltage", "V", ({ now }) => {
    const v = channel("battery", now)?.voltage;
    return v ? num(v, 1) : null;
  }),
  fc("current", "A", ({ now }) => num(channel("battery", now)?.current, 1)),
  fc("consumed", "mAh", ({ now }) => num(channel("battery", now)?.consumed)),
  fc("satellites", undefined, ({ now }) => {
    const gps = channel("gps", now);
    return { value: num(gps?.satellites), tone: gps && gps.fixType < 3 ? "warning" : "default" };
  }),
  fc("hdop", undefined, ({ now }) => num(channel("gps", now)?.hdop, 1)),
  fc("windSpeed", "m/s", ({ now }) => num(channel("wind", now)?.speed, 1)),
  fc("roll", "°", ({ now }) => num(channel("attitude", now)?.roll, 1)),
  fc("pitch", "°", ({ now }) => num(channel("attitude", now)?.pitch, 1)),
  fc("mode", undefined, ({ now }) => {
    const v = useDroneStore.getState();
    return isFresh(v.lastHeartbeat, now) ? v.flightMode : null;
  }),
  fc("fcLoad", "%", ({ now }) => {
    const s = channel("sysStatus", now);
    return load(s && s.cpuLoad / 10);
  }),
  agentLoad("cpu", "cpu_percent"),
  agentLoad("memory", "memory_percent"),
  agentLoad("disk", "disk_percent"),
  {
    id: "temperature",
    source: "agent",
    labelKey: "temperature",
    unit: "°C",
    read: () => {
      const c = useAgentSystemStore.getState().resources?.temperature;
      return { value: num(c), tone: c == null || c < 65 ? "default" : c < 80 ? "warning" : "error" };
    },
  },
  {
    id: "linkRssi",
    source: "groundLink",
    labelKey: "linkRssi",
    unit: "dBm",
    read: (c) => {
      const link = groundLink(c.now);
      const rssi = link?.rssi_dbm ?? null;
      return { value: num(rssi), tone: rssi === null ? "default" : rssi < -85 ? "error" : rssi < -75 ? "warning" : "default" };
    },
  },
  { id: "linkRate", source: "groundLink", labelKey: "linkRate", unit: "Mb/s", read: (c) => ({ value: num(groundLink(c.now)?.bitrate_mbps, 1) }) },
  { id: "linkChannel", source: "groundLink", labelKey: "linkChannel", read: (c) => ({ value: num(groundLink(c.now)?.channel) }) },
  {
    id: "linkLost",
    source: "groundLink",
    labelKey: "linkLost",
    read: (c) => {
      const lost = groundLink(c.now)?.fec_lost;
      return { value: num(lost), tone: lost ? "warning" : "default" };
    },
  },
];

/** A ground station's link reading older than this is not the link's state now. */
const GROUND_LINK_FRESH_MS = 10_000;

function groundLink(now: number) {
  const s = useGroundStationStore.getState();
  return s.linkHealthAt !== null && now - s.linkHealthAt < GROUND_LINK_FRESH_MS ? s.linkHealth : null;
}

export const METRIC_BY_ID: ReadonlyMap<string, Metric> = new Map(METRICS.map((m) => [m.id, m]));

export function readMetric(metric: Metric, battery: BatteryThresholds): MetricReading {
  return metric.read({ now: Date.now(), battery });
}

/** The stored quick values this node can show, or the defaults when none are. */
export function resolveQuick(
  stored: readonly string[] | undefined,
  defaults: readonly string[],
  sources: ReadonlySet<MetricSource>,
): Metric[] {
  const usable = (ids: readonly string[]) =>
    ids.flatMap((id) => {
      const metric = METRIC_BY_ID.get(id);
      return metric && sources.has(metric.source) ? [metric] : [];
    });
  const chosen = stored ? usable(stored) : [];
  return chosen.length > 0 ? chosen : usable(defaults);
}
