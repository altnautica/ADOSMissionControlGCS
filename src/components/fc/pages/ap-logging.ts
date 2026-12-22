/**
 * @module fc/pages/ap-logging
 * @description What the flight controller writes to its own log, when, and
 * how much room it may take.
 * @license GPL-3.0-only
 */

import dynamic from "next/dynamic";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";

const ApLoggingVisual = dynamic(() => import("@/components/fc/visuals/LoggingVisual").then((m) => m.ApLoggingVisual), { ssr: false });

export const apLoggingPage: FcPageSpec = {
  id: "ap-logging",
  title: "logging",
  help: "loggingHelp",
  visual: ApLoggingVisual,
  search: ["log", "sd card", "dataflash", "bin", "replay"],
  groups: [
    {
      id: "what", title: "logWhat",
      fields: [
        { param: "LOG_BACKEND_TYPE", label: "logTo" }, { param: "LOG_BITMASK", label: "logContents" },
        { param: "LOG_DISARMED", label: "logDisarmed" }, { param: "LOG_FILE_DSRMROT", label: "logPerFlight" },
        { param: "LOG_REPLAY", label: "logReplay" },
      ],
    },
    {
      id: "rates", title: "logRates", help: "logRatesHelp",
      fields: [
        { param: "LOG_FILE_RATEMAX", label: "logCardRate" }, { param: "LOG_BLK_RATEMAX", label: "logChipRate" },
        { param: "LOG_MAV_RATEMAX", label: "logLinkRate" }, { param: "LOG_DARM_RATEMAX", label: "logDisarmedRate" },
      ],
    },
    {
      id: "space", title: "logSpace",
      fields: [
        { param: "LOG_FILE_MB_FREE", label: "logKeepFree" }, { param: "LOG_MAX_FILES", label: "logMostFiles" },
        { param: "LOG_FILE_BUFSIZE", label: "logBuffer" }, { param: "LOG_MAV_BUFSIZE", label: "logLinkBuffer" }, { param: "LOG_FILE_TIMEOUT", label: "logGiveUp" },
      ],
    },
  ],
};
