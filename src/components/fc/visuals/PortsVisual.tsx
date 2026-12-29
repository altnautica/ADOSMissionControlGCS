"use client";

/**
 * @module fc/visuals/PortsVisual
 * @description The flight controller with its connectors around it, each named
 * for what is configured on it. A connector with nothing on it stays dim.
 * ArduPilot names the use on the port, PX4 names the port on the use.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useOptionName } from "./use-option-name";
import { PX4_PORTS, px4BoardParamEnum } from "@/lib/fc/px4-board-params";
import { useVehicleParams } from "../workbench/use-vehicle-params";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame } from "./VisualFrame";

export interface PortUse {
  id: string;
  /** What the port carries; null when it is unused. */
  use: string | null;
  detail?: string;
  changed?: boolean;
}

/** From the board's edge to the text of a port. */
const LEAD = 22;
/** Width of a character of the small mono text, and the room beside the board for it: 15 of them, a whole address. */
const DETAIL_CHAR = 7.5;
const SIDE = 113;

const MAX_PORTS = 10;
/** ArduPilot stores 57600 as 57 and 1500000 as 1500. */
const baud = (v: number) => (v < 2000 ? ({ 1: 1200, 2: 2400, 4: 4800, 9: 9600, 19: 19200, 38: 38400, 57: 57600, 111: 111100, 115: 115200, 230: 230400, 460: 460800, 921: 921600 }[v] ?? v * 1000) : v);

export function PortsDiagram({ ports, label }: { ports: readonly PortUse[]; label?: string }) {
  const t = useTranslations("fcVisuals.ports");
  const half = Math.ceil(ports.length / 2);
  const step = Math.min(50, 260 / Math.max(half, 1));
  // A long detail beside a port (the name of a relay's pin) widens the drawing instead of leaving it.
  const side = Math.max(0, Math.max(0, ...ports.map((p) => p.detail?.length ?? 0)) * DETAIL_CHAR - SIDE);
  return (
    <VisualFrame label={label ?? t("label", { used: ports.filter((p) => p.use !== null).length, count: ports.length })} width={400 + side * 2} height={300}>
      <g transform={`translate(${side} 0)`}>
      <rect x={135} y={15} width={130} height={270} rx={12} className="fill-bg-tertiary stroke-border-strong" strokeWidth={1.5} />
      <path d="M200 29l8 13h-16z" className="fill-text-tertiary" />
      {ports.map((p, i) => {
        const left = i < half;
        const row = left ? i : i - half;
        const y = 150 + (row - (half - 1) / 2) * step;
        const x = left ? 135 : 265;
        const out = left ? -1 : 1;
        return (
          <g key={p.id} className={p.use === null ? "opacity-50" : undefined}>
            <path d={`M${x} ${y}h${out * (LEAD - 6)}`} className={p.use === null ? "stroke-border-strong" : p.changed ? "stroke-status-warning" : "stroke-accent-primary"} strokeWidth={3} strokeLinecap="round" />
            <rect x={left ? 127 : 257} y={y - 8} width={16} height={16} rx={3} className={p.use === null ? "fill-border-strong" : "fill-accent-primary"} />
            <Label x={left ? 147 : 253} y={y} anchor={left ? "start" : "end"} tone="ink">{p.id}</Label>
            <Label x={x + out * LEAD} y={p.detail ? y - 7 : y} anchor={left ? "end" : "start"} tone={p.use === null ? "muted" : "ink"}>
              {p.use === null ? t("unused") : p.use.length > 16 ? `${p.use.slice(0, 15)}…` : p.use}
            </Label>
            {p.detail && <Label x={x + out * LEAD} y={y + 8} anchor={left ? "end" : "start"}>{p.detail}</Label>}
          </g>
        );
      })}
      </g>
    </VisualFrame>
  );
}

export function PortsVisual({ values, dirty }: FcVisualProps) {
  const optionName = useOptionName();
  const ports: PortUse[] = [];
  for (let n = 0; n < MAX_PORTS; n++) {
    const param = `SERIAL${n}_PROTOCOL`;
    const protocol = values.get(param);
    if (protocol === undefined) continue;
    const rate = values.get(`SERIAL${n}_BAUD`);
    const used = protocol > 0;
    ports.push({
      id: n === 0 ? "USB" : `S${n}`,
      use: used ? optionName(param, protocol) : null,
      detail: used && rate !== undefined ? String(baud(rate)) : undefined,
      changed: dirty.has(param) || dirty.has(`SERIAL${n}_BAUD`),
    });
  }
  return <PortsDiagram ports={ports} />;
}

const PX4_SERVICES = [
  { param: "MAV_0_CONFIG", name: "MAVLink 1" },
  { param: "MAV_1_CONFIG", name: "MAVLink 2" },
  { param: "MAV_2_CONFIG", name: "MAVLink 3" },
  { param: "GPS_1_CONFIG", name: "GPS 1" },
  { param: "GPS_2_CONFIG", name: "GPS 2" },
  { param: "UXRCE_DDS_CFG", name: "DDS" },
] as const;

export function Px4PortsVisual({ values, dirty }: FcVisualProps) {
  // A service set on another page can still share a port with one of this page's.
  const { values: all } = useVehicleParams();
  const codes = new Map(PX4_PORTS.map((port) => [port.code, port]));
  const services = PX4_SERVICES.flatMap(({ param, name }) => {
    const code = values.get(param) ?? all?.get(param);
    return code ? [{ code, name, changed: dirty.has(param) }] : [];
  });
  // The connectors with a speed of their own, and any other a service runs on.
  const shown = new Set([
    ...PX4_PORTS.filter((port) => values.has(port.baud)).map((port) => port.code),
    ...services.map((service) => service.code),
  ]);
  const ports = [...shown].sort((a, b) => a - b).map((code): PortUse => {
    const port = codes.get(code);
    const here = services.filter((service) => service.code === code);
    const rate = port && values.get(port.baud);
    return {
      id: port?.name ?? px4BoardParamEnum("MAV_0_CONFIG")?.get(code) ?? String(code),
      use: here.map((service) => service.name).join(", ") || null,
      detail: here.length > 0 && rate ? String(rate) : undefined,
      changed: here.some((service) => service.changed) || (port !== undefined && dirty.has(port.baud)),
    };
  });
  return <PortsDiagram ports={ports} />;
}
