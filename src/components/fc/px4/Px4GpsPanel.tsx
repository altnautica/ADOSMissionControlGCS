"use client";

import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Satellite } from "lucide-react";

import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow, type ParamRowContext, type ParamRowField } from "../shared/ParamFieldRow";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

// Verified against PX4 GPS driver params (gps/params.yaml). GNSS-system fields
// are bitmasks (bit0 GPS, 1 SBAS, 2 Galileo, 3 BeiDou, 4 GLONASS, 5 NAVIC).
const PRIMARY: ParamRowField[] = [
  { param: "GPS_1_PROTOCOL", label: "Protocol" },
  { param: "GPS_1_GNSS", label: "GNSS Systems (bitmask)", min: 0, max: 63, step: 1 },
  { param: "GPS_UBX_DYNMODEL", label: "u-blox Dynamic Model" },
  { param: "GPS_UBX_MODE", label: "u-blox Mode (RTK/heading)" },
  { param: "GPS_YAW_OFFSET", label: "Dual-antenna Yaw Offset (deg)", min: 0, max: 360, step: 1 },
  { param: "GPS_SAT_INFO", label: "Publish Satellite Info" },
];

const SECONDARY: ParamRowField[] = [
  { param: "GPS_2_PROTOCOL", label: "Protocol" },
  { param: "GPS_2_GNSS", label: "GNSS Systems (bitmask)", min: 0, max: 63, step: 1 },
];

const ALL_FIELDS = [...PRIMARY, ...SECONDARY];
const SECONDARY_PARAMS = SECONDARY.map((f) => f.param);

export function Px4GpsPanel() {
  const tr = useTranslations("fcPanels.px4GpsPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("px4-gps");
  const [showSecondary, setShowSecondary] = useState(false);

  const paramNames = useMemo(() => ALL_FIELDS.map((f) => f.param), []);
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, optionalParams: SECONDARY_PARAMS, panelId: "px4-gps" });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;

  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const page: ParamRowContext = { params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue };
  const renderField = (f: ParamRowField) => (
    <ParamFieldRow key={f.param} {...f} page={page} labelWidth={220} />
  );

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("gpsConfiguration")} subtitle={tr("px4GNSSProtocolSystemsAnd")}
          icon={<Satellite size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        <div className="border border-border-default bg-bg-secondary p-4">
          <div className="flex items-center gap-2 mb-3"><Satellite size={14} className="text-accent-primary" /><h2 className="text-sm font-medium text-text-primary">{tr("primaryGPS")}</h2></div>
          <p className="text-[10px] text-text-tertiary mb-3">GNSS bitmask: GPS=1, SBAS=2, Galileo=4, BeiDou=8, GLONASS=16, NAVIC=32 (0 = receiver default). Most GPS params need a reboot.</p>
          <div className="space-y-3">{PRIMARY.map(renderField)}</div>
        </div>

        <div className="border border-border-default bg-bg-secondary">
          <button onClick={() => setShowSecondary((v) => !v)} className="flex items-center gap-2 w-full px-4 py-3 text-left cursor-pointer hover:bg-bg-tertiary/50">
            <Satellite size={14} className="text-accent-primary" />
            <h2 className="text-sm font-medium text-text-primary">{tr("secondaryGPS")}</h2>
            <span className="text-[10px] text-text-tertiary ml-auto">{showSecondary ? "▾" : "▸"}</span>
          </button>
          {showSecondary && <div className="px-4 pb-4 space-y-3">{SECONDARY.map(renderField)}</div>}
        </div>

        <PanelSaveBar
          onSave={handleSave}
          saving={saving}
          saveDisabled={!hasDirty || !connected}
          onRevert={handleRevert}
          revertDisabled={!hasDirty}
          showFlash={hasRamWrites}
          onFlash={handleFlash}
          flashing={flashing}
          showConnectHint={!connected}
          showUnsavedHint={hasDirty && connected}
        />
      </div>
    </div>
    </ArmedWarningBanner>
  );
}
