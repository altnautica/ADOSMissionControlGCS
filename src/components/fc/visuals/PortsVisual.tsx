"use client";

/**
 * @module fc/visuals/PortsVisual
 * @description The flight controller with its connectors around it, each named
 * for what is configured on it. A connector with nothing on it stays dim.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import type { FcVisualProps } from "./types";
import { Label, VisualFrame } from "./VisualFrame";

export interface PortUse {
  id: string;
  /** What the port carries; null when it is unused. */
  use: string | null;
  detail?: string;
  changed?: boolean;
}

const MAX_PORTS = 10;
/** ArduPilot stores 57600 as 57 and 1500000 as 1500. */
const baud = (v: number) => (v < 2000 ? ({ 1: 1200, 2: 2400, 4: 4800, 9: 9600, 19: 19200, 38: 38400, 57: 57600, 111: 111100, 115: 115200, 230: 230400, 460: 460800, 921: 921600 }[v] ?? v * 1000) : v);

export function PortsDiagram({ ports }: { ports: readonly PortUse[] }) {
  const t = useTranslations("fcVisuals.ports");
  const half = Math.ceil(ports.length / 2);
  const step = Math.min(50, 260 / Math.max(half, 1));
  return (
    <VisualFrame label={t("label", { used: ports.filter((p) => p.use !== null).length, count: ports.length })} height={310}>
      <rect x={150} y={20} width={100} height={270} rx={12} className="fill-bg-tertiary stroke-border-strong" strokeWidth={1.5} />
      <path d="M200 34l8 13h-16z" className="fill-text-tertiary" />
      {ports.map((p, i) => {
        const left = i < half;
        const row = left ? i : i - half;
        const y = 155 + (row - (half - 1) / 2) * step;
        const x = left ? 150 : 250;
        const out = left ? -1 : 1;
        return (
          <g key={p.id} className={p.use === null ? "opacity-50" : undefined}>
            <path d={`M${x} ${y}h${out * 26}`} className={p.use === null ? "stroke-border-strong" : p.changed ? "stroke-status-warning" : "stroke-accent-primary"} strokeWidth={3} strokeLinecap="round" />
            <rect x={left ? 142 : 242} y={y - 8} width={16} height={16} rx={3} className={p.use === null ? "fill-border-strong" : "fill-accent-primary"} />
            <Label x={left ? 164 : 236} y={y} anchor={left ? "start" : "end"} size={10} tone="ink">{p.id}</Label>
            <Label x={x + out * 34} y={p.detail ? y - 7 : y} anchor={left ? "end" : "start"} size={12} tone={p.use === null ? "muted" : "ink"}>
              {p.use === null ? t("unused") : p.use.length > 17 ? `${p.use.slice(0, 16)}…` : p.use}
            </Label>
            {p.detail && <Label x={x + out * 34} y={y + 8} anchor={left ? "end" : "start"} size={10}>{p.detail}</Label>}
          </g>
        );
      })}
    </VisualFrame>
  );
}

export function PortsVisual({ values, dirty }: FcVisualProps) {
  const metadata = useParamMetadataMap();
  const ports: PortUse[] = [];
  for (let n = 0; n < MAX_PORTS; n++) {
    const param = `SERIAL${n}_PROTOCOL`;
    const protocol = values.get(param);
    if (protocol === undefined) continue;
    const rate = values.get(`SERIAL${n}_BAUD`);
    const used = protocol > 0;
    ports.push({
      id: n === 0 ? "USB" : `S${n}`,
      use: used ? (metadata.get(param)?.values?.get(protocol) ?? String(protocol)) : null,
      detail: used && rate !== undefined ? String(baud(rate)) : undefined,
      changed: dirty.has(param) || dirty.has(`SERIAL${n}_BAUD`),
    });
  }
  return <PortsDiagram ports={ports} />;
}
