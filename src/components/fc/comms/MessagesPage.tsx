"use client";

/**
 * @module fc/comms/MessagesPage
 * @description What an ArduPilot flight controller reports. It answers nothing
 * typed over the telemetry link, so there is no line to type on.
 * @license GPL-3.0-only
 */

import { useEffect } from "react";
import { useTranslations } from "next-intl";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { ConsolePage } from "./Console";
import { MessageLog, useMessageLog } from "./MessageLog";

export function MessagesPage() {
  const t = useTranslations("fcConsole");
  const protocol = useDroneManager(selectSelectedProtocol);
  const log = useMessageLog();
  const { append } = log;
  useEffect(() => protocol?.onStatusText(({ severity, text }) => append(severity, text)), [protocol, append]);

  return (
    <ConsolePage
      title={t("messages")}
      help={t("help.reports")}
      live={protocol !== null}
      status={protocol ? t("connected") : t("notConnected")}
      fileName="fc-messages"
      text={log.text}
      empty={log.ring.length === 0}
      onClear={log.clear}
      readsOnly
    >
      <MessageLog log={log} empty={protocol ? t("noMessages") : t("connectFirst")} />
    </ConsolePage>
  );
}
