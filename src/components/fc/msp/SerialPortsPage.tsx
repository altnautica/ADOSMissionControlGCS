"use client";

/**
 * @module fc/msp/SerialPortsPage
 * @description The flight controller's serial ports over MSP, for Betaflight and iNav:
 * what runs on each and how fast. The firmwares number functions and speeds
 * differently, so each brings its own tables.
 * @license GPL-3.0-only
 */

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Row, SelectCell, optionsFrom, replaceAt } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { PortsDiagram } from "@/components/fc/visuals/PortsVisual";
import { useVehicle } from "@/components/fc/visuals/use-vehicle";
import { useOptionLabels } from "@/lib/i18n/option-labels";
import type { DroneProtocol, MspSerialPort } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { BF_BAUD_RATES, BF_SERIAL_FUNCTIONS, BF_SERIAL_FUNCTIONS_EXTENDED, bfPortLabel } from "./bf-ports";
import { INAV_BAUD_RATES, INAV_SERIAL_FUNCTIONS, INAV_SERIAL_FUNCTIONS_EXTENDED } from "./inav-ports";


interface Ports {
  list: MspSerialPort[];
  /** The link carries the 32-bit function mask, so functions above bit 15 can be set. */
  extended: boolean;
}

const EMPTY: Ports = { list: [], extended: false };
const TABLES = {
  betaflight: { functions: BF_SERIAL_FUNCTIONS, more: BF_SERIAL_FUNCTIONS_EXTENDED, bauds: BF_BAUD_RATES },
  inav: { functions: INAV_SERIAL_FUNCTIONS, more: INAV_SERIAL_FUNCTIONS_EXTENDED, bauds: INAV_BAUD_RATES },
};

const read = async (protocol: DroneProtocol): Promise<Ports> => {
  const msp = mspOf(protocol);
  const list = await msp.getSerialConfig();
  return { list, extended: msp.serialConfigExtended() };
};
const count = (draft: Ports, saved: Ports) => countRows(draft.list, saved.list);

export function SerialPortsPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const optionLabels = useOptionLabels();
  const table = TABLES[useVehicle().firmware === "inav" ? "inav" : "betaflight"];
  // Ports are set up at start, so a saved change waits for one.
  const [waiting, setWaiting] = useState(false);
  const [write] = useState(() => async (protocol: DroneProtocol, draft: Ports) => {
    accepted(await mspOf(protocol).setSerialConfig(draft.list));
    setWaiting(true);
  });
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Ports>({ id: "ports", initial: EMPTY, read, write, count });
  const functions = optionLabels(draft.extended ? [...table.functions, ...table.more] : table.functions);
  const bauds = optionsFrom(table.bauds);
  const speeds = [["mspBaudRate", "MSP"], ["gpsBaudRate", "GPS"], ["telemetryBaudRate", t("telemetry")], ["blackboxBaudRate", t("blackbox")]] as const;
  const locked = page.loading;
  const change = (i: number, patch: Partial<MspSerialPort>) => setDraft((d) => ({ ...d, list: replaceAt(d.list, i, patch) }));
  const on = (port: MspSerialPort, bit: number) => (port.functions & (1 << bit)) !== 0;
  return (
    <FcPage
      id="ports"
      title={tPage("ports")}
      help={tPage("portsHelp")}
      visual={
        <PortsDiagram ports={draft.list.map((port, i) => ({
          id: bfPortLabel(port.identifier).replace(/^UART\s*/, "U"),
          use: functions.filter((f) => on(port, f.bit)).map((f) => f.label).join(", ") || null,
          changed: JSON.stringify(port) !== JSON.stringify(saved.list[i]),
        }))} />
      }
      {...page}
    >
      <div className="flex flex-col gap-3">
        {waiting && <p className="rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">{t("portsRestart")}</p>}
        {!hasLoaded ? <Card state="loading" /> : (
          <FcGroups count={2}>
            {draft.list.map((port, i) => (
              <Card key={port.identifier} title={bfPortLabel(port.identifier)} className="h-auto">
                <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={t("functionsOf", { port: bfPortLabel(port.identifier) })}>
                  {functions.map((f) => (
                    <button key={f.bit} type="button" aria-pressed={on(port, f.bit)} disabled={locked} onClick={() => change(i, { functions: (port.functions ^ (1 << f.bit)) >>> 0 })}
                      className={cn(
                        "min-h-7 cursor-pointer rounded-md px-2 text-xs transition-colors duration-press focus-ring disabled:cursor-not-allowed disabled:opacity-50",
                        on(port, f.bit) ? "bg-accent-primary text-accent-foreground" : "bg-bg-tertiary text-text-secondary hover:text-text-primary",
                      )}>
                      {f.label}
                    </button>
                  ))}
                </div>
                {speeds.map(([key, name]) => (
                  <Row key={key} label={t("speedOf", { name })} changed={port[key] !== saved.list[i]?.[key]}>
                    <SelectCell label={`${t("speedOf", { name })} ${bfPortLabel(port.identifier)}`} value={port[key]} options={bauds} disabled={locked} onChange={(v) => change(i, { [key]: v })} />
                  </Row>
                ))}
              </Card>
            ))}
          </FcGroups>
        )}
      </div>
    </FcPage>
  );
}
