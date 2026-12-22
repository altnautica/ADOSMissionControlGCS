/**
 * @module fc/pages/px4-logging
 * @description What PX4 writes to its SD card, when, and how it is encrypted.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";

const Px4LoggingVisual = dynamic(() => import("@/components/fc/visuals/LoggingVisual").then((m) => m.Px4LoggingVisual), { ssr: false });

export const px4LoggingPage: FcPageSpec = {
  id: "px4-logging",
  title: "logging",
  help: "loggingHelp",
  visual: Px4LoggingVisual,
  search: ["log", "sd card", "ulog", "encryption"],
  groups: [
    {
      id: "what", title: "logWhat",
      fields: [
        { param: "SDLOG_MODE", label: "logWhen" }, { param: "SDLOG_PROFILE", label: "logContents" },
        { param: "SDLOG_MISSION", label: "logMission" }, { param: "SDLOG_BOOT_BAT", label: "logOnBattery" },
      ],
    },
    {
      id: "files", title: "logFiles",
      fields: [{ param: "SDLOG_DIRS_MAX", label: "logMostFolders" }, { param: "SDLOG_UTC_OFFSET", label: "logClock" }, { param: "SDLOG_UUID", label: "logVehicleId" }],
    },
    {
      id: "encryption", title: "logEncryption", help: "logEncryptionHelp",
      fields: [{ param: "SDLOG_ALGORITHM", label: "logAlgorithm" }, { param: "SDLOG_KEY", label: "logKey" }, { param: "SDLOG_EXCH_KEY", label: "logExchangeKey" }],
    },
  ],
};
