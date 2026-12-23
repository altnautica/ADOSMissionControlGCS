/**
 * @module fc/msp/port-rules
 * @description Which functions a serial port can carry together. Both firmwares
 * check the whole table when they store it, and put every port back to its
 * default when one of them breaks a rule, so a table is checked here first.
 * @license GPL-3.0-only
 */

import type { MspSerialPort } from "@/lib/protocol/types";

/** Both firmwares: MAX_MSP_PORT_COUNT. */
export const MSP_PORTS_MAX = 3;

const MSP = 1 << 0;
const RX = 1 << 6;
const BLACKBOX = 1 << 7;
/** HoTT, LTM and SmartPort have the same bits on both firmwares. */
const [HOTT, LTM, SMARTPORT] = [1 << 3, 1 << 4, 1 << 5];

const BF = { frskyHub: 1 << 2, mavlink: 1 << 9, ibus: 1 << 12, vtxMsp: 1 << 17 };
const BF_WITH_MSP = MSP | BLACKBOX | BF.frskyHub | LTM | BF.mavlink | HOTT | SMARTPORT | BF.vtxMsp;
/** `serialrx_provider` values whose receiver leaves the port's transmit line free, and IBUS among them. */
const BF_RX_SHARES: ReadonlySet<number | null> = new Set([1, 2, 3, 4, 5, 6, 7, 15, 16]);
const BF_RX_IBUS = 7;

const INAV = { mavlink: 1 << 8, ibus: 1 << 9, log: 1 << 15 };
const INAV_WITH_MSP = BLACKBOX | HOTT | SMARTPORT | LTM | INAV.mavlink | INAV.ibus | INAV.log;
const INAV_WITH_RX = LTM | INAV.ibus;

const USB_VCP = 20;

export interface PortTable {
  firmware: "betaflight" | "inav";
  ports: readonly MspSerialPort[];
  /** Betaflight's `serialrx_provider`; null when it is not known. */
  receiver: number | null;
  /** The firmware keeps a port with each feature, and has its own slots for MSP. */
  perFeature: boolean;
}

export interface PortProblem {
  /** `fcTables.portProblem.*` key. */
  key: "sharing" | "softSerial" | "vtxAlone" | "mspUsb" | "mspMissing" | "mspTooMany";
  /** The port it is about, by identifier; without one it is about the table. */
  port?: number;
  /** The functions that do not fit. */
  functions: number;
}

/** At most two functions, and only the pairs `isSerialConfigValid` names. */
function inavShares(functions: number): boolean {
  if ((functions & (functions - 1)) === 0) return true;
  const other = functions & ~(functions & MSP ? MSP : RX);
  if ((other & (other - 1)) !== 0) return false;
  return (other & (functions & MSP ? INAV_WITH_MSP : functions & RX ? INAV_WITH_RX : 0)) !== 0;
}

function betaflightShares(functions: number, receiver: number | null): boolean {
  if ((functions & (functions - 1)) === 0) return true;
  if (functions & MSP && (functions & ~BF_WITH_MSP) === 0) return true;
  if ((functions & RX) === 0) return false;
  let fits = RX | BF.vtxMsp;
  // A video transmitter on MSP brings the MSP function with it.
  if (functions & BF.vtxMsp) fits |= MSP;
  if (BF_RX_SHARES.has(receiver)) fits |= BF.frskyHub | LTM | BF.mavlink;
  if (receiver === BF_RX_IBUS) fits |= BF.ibus;
  return (functions & ~fits) === 0;
}

function betaflightPortProblem({ identifier, functions }: MspSerialPort, receiver: number | null): PortProblem | null {
  const about = { port: identifier, functions };
  if (identifier === USB_VCP && (functions & MSP) === 0) return { key: "mspUsb", ...about };
  const soft = identifier >= 30 && identifier < 40;
  if (soft && functions & (MSP | RX)) return { key: "softSerial", port: identifier, functions: functions & (MSP | RX) };
  if (functions === BF.vtxMsp) return { key: "vtxAlone", ...about };
  return betaflightShares(functions, receiver) ? null : { key: "sharing", ...about };
}

/** The first thing in the table the firmware would throw all of it away for. */
export function portProblem({ firmware, ports, receiver, perFeature }: PortTable): PortProblem | null {
  for (const port of ports) {
    if (firmware === "betaflight") {
      const problem = betaflightPortProblem(port, receiver);
      if (problem) return problem;
    } else if (!inavShares(port.functions)) {
      return { key: "sharing", port: port.identifier, functions: port.functions };
    }
  }
  // With a port per feature, MSP that a video transmitter brings along is not one of the MSP slots.
  const withMsp = ports.filter(({ functions }) => functions & MSP && !(perFeature && functions & BF.vtxMsp)).length;
  if (withMsp === 0) return { key: "mspMissing", functions: MSP };
  // Those slots are counted where they are handed out, with the ports other features open.
  return withMsp > MSP_PORTS_MAX && !perFeature ? { key: "mspTooMany", functions: MSP } : null;
}
