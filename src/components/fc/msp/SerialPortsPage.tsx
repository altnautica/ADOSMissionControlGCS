"use client";

/**
 * @module fc/msp/SerialPortsPage
 * @description The flight controller's serial ports over MSP, for Betaflight and iNav:
 * what runs on each and how fast. The firmwares number functions and speeds
 * differently, so each brings its own tables.
 * @license GPL-3.0-only
 */

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-dialog";
import { Row, SelectCell, optionsFrom, replaceAt } from "@/components/fc/workbench/controls";
import { FcGroups, FcPage } from "@/components/fc/workbench/FcPage";
import { accepted, countRows, mspOf, useDraftPage } from "@/components/fc/workbench/use-draft-page";
import { PortsDiagram } from "@/components/fc/visuals/PortsVisual";
import { useVehicle } from "@/components/fc/visuals/use-vehicle";
import { useOptionLabels } from "@/lib/i18n/option-labels";
import { noteRestartNeeded } from "@/lib/fc/vehicle-restart";
import { isMspRefusal } from "@/lib/protocol/msp/msp-serial-queue";
import type { DroneProtocol, MspSerialPort } from "@/lib/protocol/types";
import { cn } from "@/lib/utils";
import { BF_BAUD_RATES, BF_SERIAL_FUNCTIONS, BF_SPEED_USERS, bfPortLabel } from "./bf-ports";
import { INAV_BAUD_RATES, INAV_SERIAL_FUNCTIONS } from "./inav-ports";
import { MSP_PORTS_MAX, portProblem } from "./port-rules";


interface Ports {
  list: MspSerialPort[];
  /** The function bits a port can take. */
  assignable: number;
  /** Betaflight's receiver protocol, which decides what can share its port. */
  receiver: number | null;
}

const EMPTY: Ports = { list: [], assignable: 0, receiver: null };
const MSP_BIT = 0;
/** What a port can take where the firmware keeps a table of masks, by the width of the mask. */
const MASK_TABLES: ReadonlySet<number> = new Set([0xffff, 0xffffffff]);
const TABLES = {
  betaflight: { functions: BF_SERIAL_FUNCTIONS, bauds: BF_BAUD_RATES, speedUsers: BF_SPEED_USERS },
  inav: { functions: INAV_SERIAL_FUNCTIONS, bauds: INAV_BAUD_RATES, speedUsers: null },
};

const readReceiver = async (protocol: DroneProtocol): Promise<number | null> => {
  try {
    return (await mspOf(protocol).getRxConfig()).serialrxProvider;
  } catch (err) {
    if (isMspRefusal(err)) return null;
    throw err;
  }
};
const read = async (protocol: DroneProtocol): Promise<Ports> => {
  const msp = mspOf(protocol);
  const list = await msp.getSerialConfig();
  const receiver = protocol.facets.inav ? null : await readReceiver(protocol);
  return { list, assignable: msp.serialFunctionBits(), receiver };
};
const count = (draft: Ports, saved: Ports) => countRows(draft.list, saved.list);

export function SerialPortsPage() {
  const t = useTranslations("fcTables");
  const tPage = useTranslations("fcPages");
  const optionLabels = useOptionLabels();
  const firmware = useVehicle().firmware === "inav" ? "inav" : "betaflight";
  const table = TABLES[firmware];
  const names = optionLabels(table.functions);
  /** The port to take MSP off, while the operator is asked. */
  const [removing, setRemoving] = useState<number | null>(null);
  // Ports are set up at start, so a saved change waits for one.
  const write = useCallback(async (protocol: DroneProtocol, draft: Ports) => {
    accepted(await mspOf(protocol).setSerialConfig(draft.list));
    noteRestartNeeded(protocol, tPage("ports"));
  }, [tPage]);
  const problem = ({ list, assignable, receiver }: Ports) => {
    const found = portProblem({ firmware, ports: list, receiver, perFeature: !MASK_TABLES.has(assignable) });
    if (!found) return null;
    const functions = Array.from({ length: 32 }, (_, bit) => bit).filter((bit) => (found.functions & (1 << bit)) !== 0)
      .map((bit) => names.find((f) => f.bit === bit)?.label ?? t("functionN", { n: bit }));
    return t(`portProblem.${found.key}`, { port: found.port === undefined ? "" : bfPortLabel(found.port), functions: functions.join(", "), max: MSP_PORTS_MAX });
  };
  const { draft, saved, setDraft, hasLoaded, page } = useDraftPage<Ports>({ id: "ports", initial: EMPTY, read, write, count, problem });
  const functions = names.filter((f) => (draft.assignable & (1 << f.bit)) !== 0);
  const bauds = optionsFrom(table.bauds);
  const speeds = [["mspBaudRate", "MSP"], ["gpsBaudRate", "GPS"], ["telemetryBaudRate", t("telemetry")], ["blackboxBaudRate", t("blackbox")]] as const;
  const locked = page.loading;
  const change = (i: number, patch: Partial<MspSerialPort>) => setDraft((d) => ({ ...d, list: replaceAt(d.list, i, patch) }));
  const on = (port: MspSerialPort, bit: number) => (port.functions & (1 << bit)) !== 0;
  const toggle = (i: number, bit: number) => change(i, { functions: (draft.list[i].functions ^ (1 << bit)) >>> 0 });
  const press = (i: number, bit: number) => {
    // The flight controller does not say which port this link is on.
    const removesMsp = bit === MSP_BIT && on(draft.list[i], bit) && saved.list[i] !== undefined && on(saved.list[i], bit);
    if (removesMsp) setRemoving(i);
    else toggle(i, bit);
  };
  const removingFrom = removing === null || !draft.list[removing] ? null : bfPortLabel(draft.list[removing].identifier);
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
        {!hasLoaded ? <Card state="loading" /> : (
          <FcGroups count={2}>
            {draft.list.map((port, i) => (
              <Card key={port.identifier} title={bfPortLabel(port.identifier)} className="h-auto">
                <div className="mb-2 flex flex-wrap gap-1.5" role="group" aria-label={t("functionsOf", { port: bfPortLabel(port.identifier) })}>
                  {functions.map((f) => (
                    <button key={f.bit} type="button" aria-pressed={on(port, f.bit)} disabled={locked} onClick={() => press(i, f.bit)}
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
                    <SelectCell label={`${t("speedOf", { name })} ${bfPortLabel(port.identifier)}`} value={port[key]} options={bauds} disabled={locked || (table.speedUsers !== null && (port.functions & table.speedUsers[key]) === 0)} onChange={(v) => change(i, { [key]: v })} />
                  </Row>
                ))}
              </Card>
            ))}
          </FcGroups>
        )}
      </div>
      <ConfirmDialog
        open={removingFrom !== null}
        title={t("removeMspTitle", { port: removingFrom ?? "" })}
        message={t("removeMspText", { port: removingFrom ?? "" })}
        confirmLabel={t("removeMsp")}
        variant="danger"
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          if (removing !== null) toggle(removing, MSP_BIT);
          setRemoving(null);
        }}
      />
    </FcPage>
  );
}
