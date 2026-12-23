/**
 * @module fc/pages/inav-telemetry
 * @description What iNav sends to the transmitter and over a radio link, for
 * each of the telemetry protocols a port can carry.
 * @license GPL-3.0-only
 */

import { createElement } from "react";
import { MoreSettings } from "@/components/fc/msp/MoreSettings";
import type { FcFieldSpec, FcPageSpec } from "@/components/fc/workbench/page-spec";

const rate = (param: string, label: string): FcFieldSpec => ({ param, label, unit: "Hz", step: 1 });
const advanced = (field: FcFieldSpec): FcFieldSpec => ({ ...field, advanced: true });

export const inavTelemetryPage: FcPageSpec = {
  id: "inav-telemetry",
  title: "telemetry",
  help: "telemetryHelp",
  tools: () => createElement(MoreSettings, { page: "inav-settings", names: ["sim_ground_station_number", "sim_pin"] }),
  search: ["smartport", "s.port", "frsky", "ibus", "ltm", "hott", "mavlink", "sim module", "cell voltage"],
  groups: [
    {
      id: "general", title: "telemetry", help: "telemetryPortHelp",
      fields: [
        { param: "telemetry_switch", label: "telemetryBySwitch" }, { param: "report_cell_voltage", label: "cellVoltageOnly" },
        { param: "telemetry_inverted", label: "signalInverted" }, advanced({ param: "telemetry_halfduplex", label: "halfDuplex" }),
      ],
    },
    {
      id: "mavlink", title: "mavlinkTelemetry", help: "mavlinkTelemetryHelp",
      fields: [
        { param: "mavlink_version", label: "mavlinkVersion" }, { param: "mavlink_sysid", label: "mavlinkSystem" },
        { param: "mavlink_autopilot_type", label: "mavlinkPoses" }, { param: "mavlink_radio_type", label: "radioType" },
        rate("mavlink_pos_rate", "positionRate"), rate("mavlink_extra1_rate", "attitudeRate"), rate("mavlink_extra2_rate", "hudRate"),
        ...[rate("mavlink_extra3_rate", "batteryRate"), rate("mavlink_rc_chan_rate", "channelsRate"), rate("mavlink_ext_status_rate", "statusRate"),
          { param: "mavlink_min_txbuffer", label: "sendWhenFree", unit: "%", step: 1 }].map(advanced),
      ],
    },
    {
      id: "smartport", title: "frskyTelemetry",
      fields: [
        { param: "smartport_fuel_unit", label: "fuelUnit" }, { param: "frsky_pitch_roll", label: "sendPitchRoll" },
        advanced({ param: "frsky_use_legacy_gps_mode_sensor_ids", label: "legacySensorIds" }),
        advanced({ param: "smartport_master_halfduplex", label: "readerHalfDuplex" }), advanced({ param: "smartport_master_inverted", label: "readerInverted" }),
      ],
    },
    {
      id: "others", title: "otherTelemetry",
      fields: [{ param: "ltm_update_rate", label: "ltmRate" }, { param: "ibus_telemetry_type", label: "ibusType" }, { param: "hott_alarm_sound_interval", label: "hottAlarm", unit: "s", step: 1 }],
    },
    {
      id: "sim", title: "textMessages", help: "textMessagesHelp",
      fields: [
        { param: "sim_transmit_interval", label: "messageEvery", unit: "s", step: 10 }, { param: "sim_transmit_flags", label: "messageWhen" },
        { param: "sim_low_altitude", label: "messageBelow", unit: "m", step: 1 },
        ...[{ param: "acc_event_threshold_high", label: "hardHit", scale: 0.01, step: 1, unit: "m/s²" }, { param: "acc_event_threshold_low", label: "freeFall", scale: 0.01, step: 0.1, unit: "m/s²" },
          { param: "acc_event_threshold_neg_x", label: "suddenStop", scale: 0.01, step: 1, unit: "m/s²" }].map(advanced),
      ],
    },
  ],
};
