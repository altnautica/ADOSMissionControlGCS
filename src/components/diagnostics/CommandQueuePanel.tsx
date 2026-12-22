"use client";

/**
 * @module diagnostics/CommandQueuePanel
 * @description Commands sent to the vehicle that it has not answered yet.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { EmptyNote, LIST_BOX, LIST_TABLE } from "@/components/fc/workbench/full-page";
import { useDiagnosticsStore } from "@/stores/diagnostics-store";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";

/** MAV_CMD names worth reading as words; the rest show their number. */
const CMD_NAMES: Record<number, string> = {
  176: "DO_SET_MODE",
  400: "COMPONENT_ARM_DISARM",
  20: "RETURN_TO_LAUNCH",
  21: "LAND",
  22: "TAKEOFF",
  241: "PREFLIGHT_REBOOT",
  245: "PREFLIGHT_STORAGE",
  246: "PREFLIGHT_CALIBRATION",
  252: "SET_MESSAGE_INTERVAL",
  511: "REQUEST_MESSAGE",
  519: "REQUEST_AUTOPILOT_CAPABILITIES",
  520: "REQUEST_PROTOCOL_VERSION",
  183: "DO_SET_SERVO",
  310: "DO_MOTOR_TEST",
  178: "DO_CHANGE_SPEED",
  192: "DO_REPOSITION",
  193: "DO_PAUSE_CONTINUE",
  179: "DO_SET_HOME",
  160: "DO_FENCE_ENABLE",
  31: "FLIGHT_TERMINATION",
};

function getCommandName(cmd: number): string {
  return CMD_NAMES[cmd] ?? `CMD_${cmd}`;
}

export function CommandQueuePanel() {
  const t = useTranslations("fcLive");
  const snapshot = useDiagnosticsStore((s) => s.commandQueueSnapshot);
  const updateSnapshot = useDiagnosticsStore((s) => s.updateCommandQueueSnapshot);
  const protocol = useDroneManager(selectSelectedProtocol);
  // Clock for the age column; ticks only while something is pending.
  const [now, setNow] = useState(() => Date.now());

  // Poll the pending-command queue every 500ms. The adapter reports only what
  // is pending; nothing counts sent/acknowledged/failed commands, so no totals
  // are shown. The store is written only when the pending set changed.
  useEffect(() => {
    const getSnapshot = protocol?.getCommandQueueSnapshot?.bind(protocol);
    if (!getSnapshot) return;
    const interval = setInterval(() => {
      const qs = getSnapshot();
      if (qs.entries.length > 0) setNow(Date.now());
      const prev = useDiagnosticsStore.getState().commandQueueSnapshot;
      const unchanged =
        prev.pendingCount === qs.pendingCount &&
        prev.entries.length === qs.entries.length &&
        prev.entries.every((e, i) => e.ticket === qs.entries[i].ticket && e.retryCount === qs.entries[i].retryCount);
      if (unchanged) return;
      updateSnapshot({
        pendingCount: qs.pendingCount,
        entries: qs.entries.map((e) => ({
          ticket: e.ticket,
          command: e.command,
          commandName: getCommandName(e.command),
          sentAt: e.sentAt,
          retryCount: e.retryCount,
        })),
      });
    }, 500);
    return () => clearInterval(interval);
  }, [protocol, updateSnapshot]);

  if (snapshot.entries.length === 0) return <EmptyNote>{t("noPending")}</EmptyNote>;
  return (
    <div className={LIST_BOX}>
      <table className={LIST_TABLE}>
        <thead><tr><th className="w-full">{t("command")}</th><th className="text-right!">{t("id")}</th><th className="text-right!">{t("retries")}</th><th className="text-right!">{t("waited")}</th></tr></thead>
        <tbody>
          {snapshot.entries.map(({ ticket, commandName, command, retryCount, sentAt }) => (
            <tr key={ticket}>
              <td className="text-text-primary">{commandName}</td>
              <td className="text-right font-mono tabular-nums text-text-tertiary">{command}</td>
              <td className="text-right font-mono tabular-nums text-text-secondary">{retryCount}</td>
              <td className="text-right font-mono tabular-nums text-text-primary">{(Math.max(0, now - sentAt) / 1000).toFixed(1)}s</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
