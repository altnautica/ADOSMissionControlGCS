"use client";

/**
 * @module fc/pages
 * @description Every configuration page, once: its place in the navigation,
 * the vehicles it is for and what renders it. A page is either a spec
 * (`specPage`) or a component of its own (`page`); both load on demand.
 *
 * Entries may share an id when their `when` exclude each other: one page with
 * another editor per firmware. The order here is the order in the navigation.
 * @license GPL-3.0-only
 */

import { createElement, type ComponentType } from "react";
import dynamic from "next/dynamic";
import {
  Activity, ArrowDownToLine, ArrowLeftRight, AudioWaveform, BarChart3, Battery, Bird, Box, Braces, Bug, Cable, Camera, Compass, Cpu, Crosshair, EthernetPort, Fan,
  Gauge, Grab, HardDrive, HeartPulse, Home, IdCard, Layers, Lightbulb, MapPin, MessageSquareText, Monitor, Move3d, Navigation,
  Network, Plane, PlaneTakeoff, Radar, Radio, RadioTower, Route, Sailboat, Scale, ScrollText, Settings, Share2, Shield, ShieldAlert, ShieldCheck, Sliders,
  SlidersHorizontal, Stethoscope, Table, Terminal, Thermometer, ToggleLeft, ToggleRight, Umbrella, Wand2, Waves, Wifi, Wind, Zap,
  type LucideIcon,
} from "lucide-react";
import type { FcPageSpec } from "@/components/fc/workbench/page-spec";
import type { VehicleClass } from "@/lib/protocol/types";
import { gateOpen, type FirmwareFamily, type GateVehicle, type VehicleGate } from "@/components/fc/workbench/vehicle-gate";
import { PageLoading } from "./PageLoading";

export const FC_SECTIONS = [
  "overview", "airframe", "radio", "power", "sensors", "safety", "navigation",
  "tuning", "payload", "display", "system", "programming", "diagnostics",
] as const;

export type FcSectionId = (typeof FC_SECTIONS)[number];

export interface FcPageProps {
  droneId: string;
  droneName: string;
  /** This node's agent, for the pages that configure the companion. */
  nodeDeviceId: string | null;
}

export interface FcPageEntry {
  id: string;
  section: FcSectionId;
  /** `fcNav.*` key. */
  labelKey: string;
  icon: LucideIcon;
  when?: VehicleGate;
  /** It configures the companion, so it stays open while the flight
   *  controller link is down: it is how a down link gets fixed. */
  agentSide?: boolean;
  component: ComponentType<FcPageProps>;
  /** The page's spec, for the settings search and the parameter name check. */
  spec?: () => Promise<FcPageSpec>;
}

const page = (load: () => Promise<ComponentType<FcPageProps>>) =>
  dynamic(() => load().then((component) => ({ default: component })), { ssr: false, loading: PageLoading });

const specPage = (spec: () => Promise<FcPageSpec>) => ({
  spec,
  component: page(async () => {
    const [loaded, { FcWorkbenchPage }] = await Promise.all([
      spec(),
      import("@/components/fc/workbench/FcWorkbenchPage"),
    ]);
    return function SpecPage() {
      return createElement(FcWorkbenchPage, { spec: loaded });
    };
  }),
});

const MAVLINK: readonly FirmwareFamily[] = ["ardupilot", "px4", "other"];
/** The agent sets up ArduPilot and PX4 only. Not a `firmware` list: the page also serves a link that is down. */
const EVERY_CLASS: readonly VehicleClass[] = ["copter", "plane", "vtol", "rover", "sub", "unknown"];
const NOT_INAV: readonly FirmwareFamily[] = [...MAVLINK, "betaflight"];

export const DEFAULT_FC_PAGE = "setup-overview";

export const FC_PAGES: readonly FcPageEntry[] = [
  { id: "setup-overview", section: "overview", labelKey: "setupOverview", icon: Gauge, component: page(() => import("@/components/fc/workbench/SetupOverview").then((m) => m.SetupOverview)) },
  { id: "aircraft-setup", section: "overview", labelKey: "aircraftSetup", icon: Wand2, agentSide: true, when: { except: { betaflight: EVERY_CLASS, inav: EVERY_CLASS } }, component: page(() => import("./AircraftSetupPage").then((m) => m.AircraftSetupPage)) },

  { id: "frame", section: "airframe", labelKey: "frameSetup", icon: Box, when: { firmware: ["ardupilot", "other"] }, ...specPage(() => import("./frame").then((m) => m.framePage)) },
  { id: "frame", section: "airframe", labelKey: "airframe", icon: Box, when: { firmware: ["px4"] }, ...specPage(() => import("./frame").then((m) => m.px4FramePage)) },
  { id: "outputs", section: "airframe", labelKey: "outputs", icon: Cpu, when: { firmware: ["ardupilot", "other"] }, ...specPage(() => import("./outputs").then((m) => m.outputsPage)) },
  { id: "outputs", section: "airframe", labelKey: "actuators", icon: Cpu, when: { firmware: ["px4"] }, ...specPage(() => import("./outputs").then((m) => m.actuatorsPage)) },
  { id: "bf-motors", section: "airframe", labelKey: "motorsEsc", icon: Cpu, when: { capability: "supportsMspMotors", firmware: NOT_INAV }, ...specPage(() => import("./bf-motors").then((m) => m.bfMotorsPage)) },
  { id: "bf-alignment", section: "airframe", labelKey: "bfAlignment", icon: Move3d, when: { capability: "supportsBetaflightConfig" }, ...specPage(() => import("./bf-alignment").then((m) => m.bfAlignmentPage)) },
  { id: "bf-motors", section: "airframe", labelKey: "motorsEsc", icon: Cpu, when: { capability: "supportsMspMotors", firmware: ["inav"] }, ...specPage(() => import("./inav-motors").then((m) => m.inavMotorsPage)) },
  { id: "inav-mixer-profile", section: "airframe", labelKey: "inavMixerProfile", icon: Cpu, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/MixerPage").then((m) => m.MixerPage)), spec: () => import("./inav-table-fields").then((m) => m.inavMixerFields) },
  { id: "inav-output-mapping", section: "airframe", labelKey: "inavOutputMapping", icon: Cpu, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/OutputMappingPage").then((m) => m.OutputMappingPage)) },
  { id: "inav-servos", section: "airframe", labelKey: "inavServos", icon: Sliders, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/ServosPage").then((m) => m.ServosPage)), spec: () => import("./inav-table-fields").then((m) => m.inavServoFields) },
  { id: "ap-heli", section: "airframe", labelKey: "apHeli", icon: Fan, when: { capability: "supportsEkfConfig", vehicleType: 4 }, ...specPage(() => import("./ap-heli").then((m) => m.heliPage)) },
  { id: "vtol", section: "airframe", labelKey: "vtol", icon: Plane, when: { capability: "supportsVtolConfig", vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./vtol").then((m) => m.vtolPage)) },
  { id: "px4-vtol", section: "airframe", labelKey: "px4Vtol", icon: ArrowLeftRight, when: { capability: "supportsPx4Tuning", vehicleClasses: ["vtol"] }, ...specPage(() => import("./px4-vtol").then((m) => m.px4VtolPage)) },
  { id: "sub-config", section: "airframe", labelKey: "subConfig", icon: Waves, when: { capability: "supportsSubConfig", vehicleClasses: ["sub"] }, ...specPage(() => import("./sub-config").then((m) => m.subPage)) },
  { id: "sailboat", section: "airframe", labelKey: "sailboat", icon: Sailboat, when: { capability: "supportsEkfConfig", vehicleClasses: ["rover"] }, ...specPage(() => import("./sailboat").then((m) => m.sailboatPage)) },
  { id: "px4-control-allocation", section: "airframe", labelKey: "px4ControlAllocation", icon: Sliders, when: { capability: "supportsPx4Tuning" }, ...specPage(() => import("./px4-control-allocation").then((m) => m.controlAllocationPage)) },
  { id: "ap-esc", section: "airframe", labelKey: "apEsc", icon: Zap, when: { firmware: ["ardupilot"] }, ...specPage(() => import("./ap-esc").then((m) => m.escPage)) },

  { id: "receiver", section: "radio", labelKey: "receiver", icon: Radio, when: { capability: "supportsReceiver", firmware: MAVLINK }, ...specPage(() => import("./receiver").then((m) => m.receiverPage)) },
  { id: "receiver", section: "radio", labelKey: "receiver", icon: Radio, when: { capability: "supportsReceiver", firmware: ["betaflight"] }, component: page(() => import("@/components/fc/betaflight/ReceiverPage").then((m) => m.ReceiverPage)), spec: () => import("./bf-receiver").then((m) => m.bfReceiverPage) },
  { id: "receiver", section: "radio", labelKey: "receiver", icon: Radio, when: { facet: "inav" }, ...specPage(() => import("./inav-receiver").then((m) => m.inavReceiverPage)) },
  { id: "inav-telemetry", section: "radio", labelKey: "inavTelemetry", icon: RadioTower, when: { facet: "inav" }, ...specPage(() => import("./inav-telemetry").then((m) => m.inavTelemetryPage)) },
  { id: "modes", section: "radio", labelKey: "flightModes", icon: SlidersHorizontal, when: { capability: "supportsFlightModes", firmware: MAVLINK }, ...specPage(() => import("./modes").then((m) => m.modesPage)) },
  { id: "ap-sub-pilot", section: "radio", labelKey: "subPilot", icon: SlidersHorizontal, when: { firmware: ["ardupilot"], vehicleClasses: ["sub"] }, ...specPage(() => import("./ap-sub-pilot").then((m) => m.subPilotPage)) },
  { id: "aux-modes", section: "radio", labelKey: "auxModes", icon: ToggleLeft, when: { capability: "supportsAuxModes" }, component: page(() => import("@/components/fc/msp/AuxModesPage").then((m) => m.AuxModesPage)) },
  { id: "adjustments", section: "radio", labelKey: "adjustments", icon: Sliders, when: { capability: "supportsAdjustments" }, component: page(() => import("@/components/fc/msp/AdjustmentsPage").then((m) => m.AdjustmentsPage)) },
  { id: "radio", section: "radio", labelKey: "radioConfig", icon: Wifi, when: { firmware: MAVLINK }, ...specPage(() => import("./radio").then((m) => m.radioPage)) },
  { id: "stream-rates", section: "radio", labelKey: "streamRates", icon: Gauge, when: { capability: "supportsStreamRates" }, ...specPage(() => import("./stream-rates").then((m) => m.streamRatesPage)) },

  { id: "power", section: "power", labelKey: "power", icon: Battery, when: { capability: "supportsPowerConfig", firmware: NOT_INAV }, spec: () => import("./power").then((m) => m.powerPage), component: page(() => import("@/components/fc/power/PowerPage").then((m) => m.PowerPage)) },
  { id: "inav-battery-profile", section: "power", labelKey: "inavBatteryProfile", icon: Battery, when: { facet: "inav" }, ...specPage(() => import("./inav-battery").then((m) => m.inavBatteryPage)) },

  { id: "calibrate", section: "sensors", labelKey: "calibrate", icon: Move3d, component: page(() => import("@/components/fc/calibration/CalibrationPanel").then((m) => m.CalibrationPanel)) },
  { id: "sensors", section: "sensors", labelKey: "sensors", icon: Gauge, when: { firmware: MAVLINK }, ...specPage(() => import("./sensors").then((m) => m.sensorsPage)) },
  { id: "inav-board", section: "sensors", labelKey: "inavBoard", icon: Move3d, when: { facet: "inav" }, ...specPage(() => import("./inav-board").then((m) => m.inavBoardPage)) },
  { id: "gps-config", section: "sensors", labelKey: "gpsConfig", icon: MapPin, when: { capability: "supportsGpsConfig", firmware: ["ardupilot"] }, ...specPage(() => import("./gps").then((m) => m.gpsPage)) },
  { id: "gps-config", section: "sensors", labelKey: "gpsConfig", icon: MapPin, when: { capability: "supportsGpsConfig", firmware: ["px4"] }, ...specPage(() => import("./gps").then((m) => m.px4GpsPage)) },
  { id: "gps-config", section: "sensors", labelKey: "gpsConfig", icon: MapPin, when: { capability: "supportsGpsConfig", firmware: ["betaflight"] }, ...specPage(() => import("./bf-gps").then((m) => m.bfGpsPage)) },
  { id: "gps-config", section: "sensors", labelKey: "gpsConfig", icon: MapPin, when: { facet: "inav" }, ...specPage(() => import("./inav-gps").then((m) => m.inavGpsPage)) },
  { id: "airspeed", section: "sensors", labelKey: "airspeed", icon: Wind, when: { capability: "supportsEkfConfig", vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./airspeed").then((m) => m.airspeedPage)) },
  { id: "px4-thermal", section: "sensors", labelKey: "px4Thermal", icon: Thermometer, when: { capability: "supportsPx4Tuning" }, ...specPage(() => import("./px4-thermal").then((m) => m.thermalPage)) },
  { id: "inav-temp-sensors", section: "sensors", labelKey: "inavTempSensors", icon: Gauge, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/TempSensorsPage").then((m) => m.TempSensorsPage)) },

  { id: "health", section: "safety", labelKey: "healthCheck", icon: HeartPulse, component: page(() => import("@/components/fc/safety/HealthPage").then((m) => m.HealthPage)) },
  { id: "ap-arming", section: "safety", labelKey: "arming", icon: ShieldCheck, when: { firmware: ["ardupilot"] }, ...specPage(() => import("./arming").then((m) => m.apArmingPage)) },
  { id: "px4-arming", section: "safety", labelKey: "arming", icon: ShieldCheck, when: { firmware: ["px4"] }, ...specPage(() => import("./arming").then((m) => m.px4ArmingPage)) },
  { id: "failsafe", section: "safety", labelKey: "failsafe", icon: ShieldAlert, when: { capability: "supportsFailsafe", firmware: MAVLINK }, ...specPage(() => import("./failsafe").then((m) => m.failsafePage)) },
  { id: "bf-failsafe", section: "safety", labelKey: "failsafe", icon: ShieldAlert, when: { capability: "supportsBetaflightConfig" }, ...specPage(() => import("./bf-failsafe").then((m) => m.bfFailsafePage)) },
  { id: "inav-failsafe", section: "safety", labelKey: "inavFailsafe", icon: ShieldAlert, when: { facet: "inav" }, ...specPage(() => import("./inav-failsafe").then((m) => m.inavFailsafePage)) },
  { id: "px4-safety", section: "safety", labelKey: "px4Safety", icon: ShieldAlert, when: { capability: "supportsPx4Tuning" }, ...specPage(() => import("./px4-safety").then((m) => m.px4SafetyPage)) },
  { id: "geofence", section: "safety", labelKey: "geofence", icon: Shield, when: { capability: "supportsGeoFence", firmware: NOT_INAV }, ...specPage(() => import("./geofence").then((m) => m.geofencePage)) },
  { id: "ap-proximity", section: "safety", labelKey: "proximity", icon: Radar, when: { firmware: ["ardupilot"], vehicleClasses: ["copter", "rover"] }, ...specPage(() => import("./ap-proximity").then((m) => m.proximityPage)) },
  { id: "px4-collision", section: "safety", labelKey: "px4Collision", icon: Radar, when: { firmware: ["px4"], vehicleClasses: ["copter", "vtol"], anyParam: ["CP_DIST"] }, ...specPage(() => import("./px4-collision").then((m) => m.px4CollisionPage)) },
  { id: "ap-precland", section: "safety", labelKey: "precland", icon: Crosshair, when: { firmware: ["ardupilot"], vehicleClasses: ["copter", "plane", "vtol"], anyParam: ["PLND_ENABLED"] }, ...specPage(() => import("./ap-precland").then((m) => m.preclandPage)) },
  { id: "ap-parachute", section: "safety", labelKey: "parachute", icon: Umbrella, when: { firmware: ["ardupilot"], vehicleClasses: ["copter", "plane", "vtol"] }, ...specPage(() => import("./ap-parachute").then((m) => m.parachutePage)) },
  { id: "ap-remote-id", section: "safety", labelKey: "remoteId", icon: IdCard, when: { firmware: ["ardupilot"], anyParam: ["DID_ENABLE"] }, ...specPage(() => import("./ap-remote-id").then((m) => m.remoteIdPage)) },
  { id: "safehome", section: "safety", labelKey: "safehome", icon: Home, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/SafehomePage").then((m) => m.SafehomePage)), spec: () => import("./inav-table-fields").then((m) => m.inavSafehomeFields) },
  { id: "geozone", section: "safety", labelKey: "geozone", icon: MapPin, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/GeozonePage").then((m) => m.GeozonePage)), spec: () => import("./inav-table-fields").then((m) => m.inavGeozoneFields) },
  { id: "adsb", section: "safety", labelKey: "adsb", icon: Radar, when: { capability: "supportsEkfConfig", vehicleClasses: ["copter", "plane", "vtol"] }, ...specPage(() => import("./adsb").then((m) => m.adsbPage)) },

  { id: "ekf3", section: "navigation", labelKey: "ekf3", icon: Compass, when: { capability: "supportsEkfConfig" }, ...specPage(() => import("./ekf").then((m) => m.ekfPage)) },
  { id: "ap-nongps", section: "navigation", labelKey: "apNongps", icon: Navigation, when: { capability: "supportsEkfConfig" }, ...specPage(() => import("./non-gps").then((m) => m.nonGpsPage)) },
  { id: "px4-estimator", section: "navigation", labelKey: "ekf3", icon: Compass, when: { firmware: ["px4"] }, ...specPage(() => import("./px4-estimator").then((m) => m.px4EstimatorPage)) },
  { id: "px4-mission", section: "navigation", labelKey: "px4Mission", icon: Route, when: { firmware: ["px4"] }, ...specPage(() => import("./px4-mission").then((m) => m.px4MissionPage)) },
  { id: "inav-nav-config", section: "navigation", labelKey: "inavNavConfig", icon: MapPin, when: { facet: "inav" }, ...specPage(() => import("./inav-nav").then((m) => m.inavNavPage)) },
  { id: "inav-mission", section: "navigation", labelKey: "inavMission", icon: MapPin, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/INavMissionPage").then((m) => m.INavMissionPage)) },
  { id: "inav-fw-approach", section: "navigation", labelKey: "inavFwApproach", icon: MapPin, when: { facet: "inav", vehicleClasses: ["plane", "vtol"] }, component: page(() => import("@/components/fc/inav/FwApproachPage").then((m) => m.FwApproachPage)) },
  { id: "inav-mc-braking", section: "navigation", labelKey: "inavMcBraking", icon: Activity, when: { facet: "inav", vehicleClasses: ["copter"] }, ...specPage(() => import("./inav-mc-braking").then((m) => m.inavMcBrakingPage)) },

  { id: "pid", section: "tuning", labelKey: "pidTuning", icon: Activity, when: { capability: "supportsPidTuning", firmware: MAVLINK, except: { px4: ["plane", "rover", "sub"] } }, ...specPage(() => import("./pid").then((m) => m.pidPage)) },
  { id: "bf-pid", section: "tuning", labelKey: "pidTuning", icon: Activity, when: { capability: "supportsBetaflightConfig" }, ...specPage(() => import("./bf-pid").then((m) => m.bfPidPage)) },
  { id: "bf-filters", section: "tuning", labelKey: "filters", icon: AudioWaveform, when: { capability: "supportsBetaflightConfig" }, ...specPage(() => import("./bf-filters").then((m) => m.bfFiltersPage)) },
  { id: "rate-profiles", section: "tuning", labelKey: "rateProfiles", icon: Activity, when: { capability: "supportsRateProfiles", firmware: ["betaflight"] }, ...specPage(() => import("./bf-rates").then((m) => m.bfRatesPage)) },
  { id: "bf-profiles", section: "tuning", labelKey: "bfProfiles", icon: Layers, when: { capability: "supportsBetaflightConfig" }, component: page(() => import("@/components/fc/betaflight/ProfilesPage").then((m) => m.ProfilesPage)), spec: () => import("./bf-profiles").then((m) => m.bfProfilesPage) },
  { id: "rate-profiles", section: "tuning", labelKey: "acroRates", icon: Gauge, when: { firmware: ["ardupilot", "px4"], vehicleClasses: ["copter", "plane", "vtol", "sub"], except: { px4: ["sub"] } }, ...specPage(() => import("./acro-rates").then((m) => m.acroRatesPage)) },
  { id: "px4-uuv", section: "tuning", labelKey: "px4Sub", icon: Waves, when: { firmware: ["px4"], vehicleClasses: ["sub"] }, ...specPage(() => import("./px4-uuv").then((m) => m.px4SubPage)) },
  { id: "ap-position", section: "tuning", labelKey: "positionControl", icon: Crosshair, when: { firmware: ["ardupilot"], vehicleClasses: ["copter", "sub", "plane", "vtol"], anyParam: ["ATC_ANG_RLL_P", "Q_A_ANG_RLL_P"] }, ...specPage(() => import("./ap-position").then((m) => m.positionPage)) },
  { id: "px4-attitude", section: "tuning", labelKey: "attitudeControl", icon: Move3d, when: { firmware: ["px4"], vehicleClasses: ["copter", "vtol"] }, ...specPage(() => import("./px4-attitude").then((m) => m.px4AttitudePage)) },
  { id: "ap-motors", section: "tuning", labelKey: "motorThrust", icon: Fan, when: { firmware: ["ardupilot"], vehicleClasses: ["copter", "plane", "vtol", "sub"], anyParam: ["MOT_SPIN_MIN", "Q_M_SPIN_MIN"] }, ...specPage(() => import("./ap-motors").then((m) => m.motorsPage)) },
  { id: "notch", section: "tuning", labelKey: "notch", icon: AudioWaveform, when: { firmware: ["ardupilot", "px4"] }, ...specPage(() => import("./notch").then((m) => m.notchPage)) },
  { id: "ap-speeds", section: "tuning", labelKey: "speeds", icon: Gauge, when: { firmware: ["ardupilot"], vehicleClasses: ["copter"] }, ...specPage(() => import("./ap-speeds").then((m) => m.speedsPage)) },
  { id: "ap-speeds", section: "tuning", labelKey: "speeds", icon: Gauge, when: { firmware: ["ardupilot"], vehicleClasses: ["sub"] }, ...specPage(() => import("./ap-speeds").then((m) => m.subSpeedsPage)) },
  { id: "px4-flight-behavior", section: "tuning", labelKey: "px4FlightBehavior", icon: Gauge, when: { capability: "supportsPx4Tuning", vehicleClasses: ["copter", "vtol"] }, ...specPage(() => import("./px4-flight-behavior").then((m) => m.px4FlightBehaviorPage)) },
  { id: "ap-plane-flight", section: "tuning", labelKey: "planeFlight", icon: Plane, when: { firmware: ["ardupilot"], vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./ap-plane-flight").then((m) => m.planeFlightPage)) },
  { id: "ap-throttle", section: "tuning", labelKey: "planeThrottle", icon: Gauge, when: { firmware: ["ardupilot"], vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./ap-throttle").then((m) => m.planeThrottlePage)) },
  { id: "tecs", section: "tuning", labelKey: "tecs", icon: Wind, when: { capability: "supportsTecsConfig", vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./tecs").then((m) => m.tecsPage)) },
  { id: "ap-soaring", section: "tuning", labelKey: "soaring", icon: Bird, when: { firmware: ["ardupilot"], vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./ap-soaring").then((m) => m.soaringPage)) },
  { id: "ap-rover-drive", section: "tuning", labelKey: "driving", icon: Gauge, when: { firmware: ["ardupilot"], vehicleClasses: ["rover"] }, ...specPage(() => import("./ap-rover-drive").then((m) => m.roverDrivePage)) },
  { id: "ap-balance", section: "tuning", labelKey: "balance", icon: Scale, when: { firmware: ["ardupilot"], vehicleClasses: ["rover"] }, ...specPage(() => import("./ap-balance").then((m) => m.balancePage)) },
  { id: "px4-rover", section: "tuning", labelKey: "driving", icon: Gauge, when: { firmware: ["px4"], vehicleClasses: ["rover"] }, ...specPage(() => import("./px4-rover").then((m) => m.px4RoverPage)) },
  { id: "px4-fw-tuning", section: "tuning", labelKey: "px4FwTuning", icon: Plane, when: { capability: "supportsPx4Tuning", vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./px4-fw-tuning").then((m) => m.px4FwTuningPage)) },
  { id: "px4-fw-launch", section: "tuning", labelKey: "px4Launch", icon: PlaneTakeoff, when: { firmware: ["px4"], vehicleClasses: ["plane", "vtol"] }, ...specPage(() => import("./px4-fw-launch").then((m) => m.px4LaunchPage)) },
  { id: "px4-autotune", section: "tuning", labelKey: "px4Autotune", icon: Wand2, when: { capability: "supportsPx4Tuning", vehicleClasses: ["copter", "plane", "vtol"] }, component: page(() => import("@/components/fc/px4/Px4AutotunePage").then((m) => m.Px4AutotunePage)), spec: () => import("./px4-autotune").then((m) => m.px4AutotunePage) },
  { id: "inav-pid", section: "tuning", labelKey: "pidTuning", icon: Activity, when: { facet: "inav" }, ...specPage(() => import("./inav-pid").then((m) => m.inavPidPage)) },
  { id: "inav-filters", section: "tuning", labelKey: "filters", icon: AudioWaveform, when: { facet: "inav" }, ...specPage(() => import("./inav-filters").then((m) => m.inavFiltersPage)) },
  { id: "inav-control-profile", section: "tuning", labelKey: "inavControlProfile", icon: Activity, when: { facet: "inav" }, ...specPage(() => import("./inav-control").then((m) => m.inavControlPage)) },
  { id: "inav-rate-dynamics", section: "tuning", labelKey: "inavRateDynamics", icon: Activity, when: { facet: "inav" }, ...specPage(() => import("./inav-rate-dynamics").then((m) => m.inavRateDynamicsPage)) },
  { id: "inav-nav-pid", section: "tuning", labelKey: "inavNavPid", icon: Activity, when: { facet: "inav" }, ...specPage(() => import("./inav-nav-pid").then((m) => m.inavNavPidPage)) },
  { id: "inav-ez-tune", section: "tuning", labelKey: "inavEzTune", icon: Sliders, when: { facet: "inav" }, ...specPage(() => import("./inav-ez-tune").then((m) => m.inavEzTunePage)) },

  { id: "gimbal", section: "payload", labelKey: "gimbal", icon: Move3d, when: { capability: "supportsGimbal" }, ...specPage(() => import("./gimbal").then((m) => m.gimbalPage)) },
  { id: "camera", section: "payload", labelKey: "camera", icon: Camera, when: { capability: "supportsCamera" }, ...specPage(() => import("./camera").then((m) => m.cameraPage)) },
  { id: "payload", section: "payload", labelKey: "payload", icon: Grab, when: { capability: "supportsEkfConfig" }, ...specPage(() => import("./payload").then((m) => m.payloadPage)) },
  { id: "ap-winch", section: "payload", labelKey: "winch", icon: ArrowDownToLine, when: { firmware: ["ardupilot"], vehicleClasses: ["copter"] }, ...specPage(() => import("./ap-winch").then((m) => m.winchPage)) },
  { id: "ap-relay", section: "payload", labelKey: "relay", icon: ToggleRight, when: { firmware: ["ardupilot"] }, ...specPage(() => import("./ap-relay").then((m) => m.relayPage)) },

  { id: "osd", section: "display", labelKey: "osdEditor", icon: Layers, when: { capability: "supportsOsd", firmware: MAVLINK }, component: page(() => import("@/components/fc/osd/ApOsdPage").then((m) => m.ApOsdPage)) },
  { id: "osd", section: "display", labelKey: "osdEditor", icon: Layers, when: { capability: "supportsOsd", firmware: ["betaflight"] }, component: page(() => import("@/components/fc/betaflight/OsdPage").then((m) => m.OsdPage)) },
  { id: "bf-osd-options", section: "display", labelKey: "osdOptions", icon: SlidersHorizontal, when: { capability: "supportsOsd", firmware: ["betaflight"], anyParam: ["BF_OSD_UNITS"] }, ...specPage(() => import("./bf-osd-options").then((m) => m.bfOsdOptionsPage)) },
  { id: "inav-osd", section: "display", labelKey: "inavOsd", icon: Layers, when: { facet: "inav" }, ...specPage(() => import("./inav-osd").then((m) => m.inavOsdPage)) },
  { id: "inav-custom-osd", section: "display", labelKey: "inavCustomOsd", icon: Monitor, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/CustomOsdPage").then((m) => m.CustomOsdPage)) },
  { id: "displayport-osd", section: "display", labelKey: "displayportOsd", icon: Monitor, when: { capability: "supportsDisplayPort" }, component: page(() => import("@/components/fc/osd/DisplayPortPage").then((m) => m.DisplayPortPage)) },
  { id: "led", section: "display", labelKey: "lights", icon: Lightbulb, when: { capability: "supportsLed", firmware: MAVLINK }, ...specPage(() => import("./led").then((m) => m.lightsPage)) },
  { id: "led", section: "display", labelKey: "ledStrip", icon: Lightbulb, when: { capability: "supportsLed", firmware: ["betaflight", "inav"] }, component: page(() => import("@/components/fc/msp/LedStripPage").then((m) => m.LedStripPage)) },
  { id: "vtx", section: "display", labelKey: "vtx", icon: Radio, when: { capability: "supportsVtx", firmware: NOT_INAV }, ...specPage(() => import("./bf-vtx").then((m) => m.bfVtxPage)) },
  { id: "bf-vtx-table", section: "display", labelKey: "vtxTable", icon: Table, when: { capability: "supportsVtx", firmware: ["betaflight"] }, component: page(() => import("@/components/fc/betaflight/VtxTablePage").then((m) => m.VtxTablePage)) },
  { id: "vtx", section: "display", labelKey: "vtx", icon: Radio, when: { capability: "supportsVtx", firmware: ["inav"] }, ...specPage(() => import("./inav-vtx").then((m) => m.inavVtxPage)) },

  { id: "fc-source", section: "system", labelKey: "fcSource", icon: Cable, agentSide: true, component: page(() => import("./FcSourcePage").then((m) => m.FcSourcePage)) },
  { id: "ports", section: "system", labelKey: "ports", icon: Cable, when: { capability: "supportsPorts", firmware: ["ardupilot", "other"] }, ...specPage(() => import("./ports").then((m) => m.portsPage)) },
  { id: "ports", section: "system", labelKey: "ports", icon: Cable, when: { capability: "supportsPorts", firmware: ["px4"] }, ...specPage(() => import("./ports").then((m) => m.px4PortsPage)) },
  { id: "ports", section: "system", labelKey: "ports", icon: Cable, when: { capability: "supportsPorts", firmware: ["betaflight", "inav"] }, component: page(() => import("@/components/fc/msp/SerialPortsPage").then((m) => m.SerialPortsPage)) },
  { id: "px4-mavlink", section: "system", labelKey: "mavlinkLinks", icon: ArrowLeftRight, when: { firmware: ["px4"] }, ...specPage(() => import("./px4-mavlink").then((m) => m.px4MavlinkPage)) },
  { id: "px4-dds", section: "system", labelKey: "dds", icon: Share2, when: { firmware: ["px4"], anyParam: ["UXRCE_DDS_DOM_ID"] }, ...specPage(() => import("./px4-dds").then((m) => m.px4DdsPage)) },
  { id: "ap-network", section: "system", labelKey: "network", icon: EthernetPort, when: { firmware: ["ardupilot"], anyParam: ["NET_ENABLE"] }, ...specPage(() => import("./ap-network").then((m) => m.networkPage)) },
  { id: "ap-logging", section: "system", labelKey: "logging", icon: HardDrive, when: { firmware: ["ardupilot"] }, ...specPage(() => import("./ap-logging").then((m) => m.apLoggingPage)) },
  { id: "px4-logging", section: "system", labelKey: "logging", icon: HardDrive, when: { firmware: ["px4"] }, ...specPage(() => import("./px4-logging").then((m) => m.px4LoggingPage)) },
  { id: "can", section: "system", labelKey: "can", icon: Network, when: { capability: "supportsCanFrame" }, component: page(() => import("@/components/config/can/CanConfigPage").then((m) => m.CanConfigPage)) },
  { id: "signing", section: "system", labelKey: "signing", icon: Shield, when: { capability: "supportsMavlinkSigning" }, component: page(() => import("@/components/fc/security/SigningPage").then((m) => m.SigningPage)) },
  { id: "bf-config", section: "system", labelKey: "configuration", icon: Settings, when: { capability: "supportsBetaflightConfig" }, ...specPage(() => import("./bf-config").then((m) => m.bfConfigPage)) },
  { id: "bf-settings", section: "system", labelKey: "bfSettings", icon: Sliders, when: { capability: "supportsCliSettings" }, component: page(() => import("@/components/fc/betaflight/SettingsPage").then((m) => m.SettingsPage)) },
  { id: "inav-config", section: "system", labelKey: "inavFeatures", icon: ToggleRight, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/FeaturesPage").then((m) => m.FeaturesPage)) },
  { id: "inav-settings", section: "system", labelKey: "bfSettings", icon: Sliders, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/INavSettingsPage").then((m) => m.INavSettingsPage)) },
  { id: "firmware", section: "system", labelKey: "firmwarePanel", icon: Zap, when: { capability: "supportsFirmwareFlash" }, component: page(() => import("@/components/fc/firmware/FirmwarePanel").then((m) => m.FirmwarePanel)) },

  { id: "scripts", section: "programming", labelKey: "scripts", icon: ScrollText, when: { firmware: ["ardupilot", "other"] }, ...specPage(() => import("./scripts").then((m) => m.scriptsPage)) },
  { id: "inav-logic-conditions", section: "programming", labelKey: "inavLogicConditions", icon: Zap, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/programming/LogicConditionsPage").then((m) => m.LogicConditionsPage)) },
  { id: "inav-global-variables", section: "programming", labelKey: "inavGlobalVariables", icon: Activity, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/programming/GlobalVariablesPage").then((m) => m.GlobalVariablesPage)) },
  { id: "inav-programming-pid", section: "programming", labelKey: "inavProgrammingPid", icon: Sliders, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/programming/ProgrammingPidPage").then((m) => m.ProgrammingPidPage)) },
  { id: "inav-js-programming", section: "programming", labelKey: "inavJsProgramming", icon: Braces, when: { facet: "inav" }, component: page(() => import("@/components/fc/inav/programming/ScriptPage").then((m) => m.ScriptPage)) },

  { id: "sensor-graphs", section: "diagnostics", labelKey: "sensorGraphs", icon: BarChart3, component: page(() => import("@/components/fc/sensors/SensorGraphsPage").then((m) => m.SensorGraphsPage)) },
  { id: "logs", section: "diagnostics", labelKey: "logAnalysis", icon: BarChart3, component: page(() => import("@/components/logs/LogsPage").then((m) => m.LogsPage)) },
  { id: "mavlink", section: "diagnostics", labelKey: "mavlinkInspector", icon: Monitor, when: { capability: "supportsMavlinkInspector" }, component: page(() => import("@/components/fc/comms/MavlinkInspectorPage").then((m) => m.MavlinkInspectorPage)) },
  { id: "blackbox", section: "diagnostics", labelKey: "blackbox", icon: HardDrive, when: { capability: "supportsBlackbox", firmware: NOT_INAV }, ...specPage(() => import("./bf-blackbox").then((m) => m.bfBlackboxPage)) },
  { id: "blackbox", section: "diagnostics", labelKey: "blackbox", icon: HardDrive, when: { capability: "supportsBlackbox", firmware: ["inav"] }, ...specPage(() => import("./inav-blackbox").then((m) => m.inavBlackboxPage)) },
  { id: "debug", section: "diagnostics", labelKey: "debugPanel", icon: Bug, when: { capability: "supportsDebugValues" }, component: page(() => import("@/components/fc/misc/DebugPage").then((m) => m.DebugPage)) },
  { id: "diagnostics", section: "diagnostics", labelKey: "diagnostics", icon: Stethoscope, component: page(() => import("@/components/diagnostics/DiagnosticsPage").then((m) => m.DiagnosticsPage)) },
  { id: "cli", section: "diagnostics", labelKey: "fcMessages", icon: MessageSquareText, when: { firmware: ["ardupilot"] }, component: page(() => import("@/components/fc/comms/MessagesPage").then((m) => m.MessagesPage)) },
  { id: "cli", section: "diagnostics", labelKey: "cli", icon: Terminal, when: { capability: "supportsCliShell", firmware: ["betaflight", "inav"] }, component: page(() => import("@/components/fc/comms/CliPage").then((m) => m.CliPage)) },
  { id: "cli", section: "diagnostics", labelKey: "shell", icon: Terminal, when: { capability: "supportsCliShell", firmware: ["px4"] }, component: page(() => import("@/components/fc/comms/ShellPage").then((m) => m.ShellPage)) },
];

/** The pages this vehicle has, in navigation order. */
export function visiblePages(vehicle: GateVehicle): FcPageEntry[] {
  return FC_PAGES.filter((entry) => !entry.when || gateOpen(entry.when, vehicle));
}
