"use client";

import { useOptionLabels } from "@/lib/i18n/option-labels";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { Gauge } from "lucide-react";

import { Select } from "@/components/ui/select";
import type { SelectOption } from "@/components/ui/select";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useSettingsStore } from "@/stores/settings-store";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { usePanelScroll } from "@/hooks/use-panel-scroll";
import { PanelHeader } from "../shared/PanelHeader";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { ParamFieldRow } from "../shared/ParamFieldRow";
import {
  STREAM_GROUPS,
  detectStreamFamily,
  streamRateLoadNames,
  streamRateParam,
} from "./stream-rate-params";

import { PanelSaveBar } from "@/components/fc/shared/PanelSaveBar";

const CHANNELS: SelectOption[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  value: String(n),
  label: `Channel ${n}`,
}));

export function StreamRatesPanel() {
  const ol = useOptionLabels();
  const tr = useTranslations("fcPanels.streamRatesPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const paramMeta = useParamMetadataMap();
  const scrollRef = usePanelScroll("stream-rates");
  const [channel, setChannel] = useState(1);
  const gcsManagesRates = useSettingsStore((s) => s.gcsManagesTelemetryRates);
  const setGcsManagesRates = useSettingsStore((s) => s.setGcsManagesTelemetryRates);

  // Both the MAVn_* and SRn_* names are read for the channel; the vehicle has
  // one family and the other is simply absent. Every rate is optional so a
  // channel the board does not use leaves the panel usable.
  const paramNames = useMemo(() => streamRateLoadNames(channel), [channel]);
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded, refresh, setLocalValue, saveAllToRam, lastSaveError, commitToFlash, revertAll,
  } = usePanelParams({ paramNames, optionalParams: paramNames, panelId: "stream-rates" });
  const { saving, save: handleSave, flashing, flash: handleFlash, revert: handleRevert } = useParamPanelActions({ saveAllToRam, lastSaveError, commitToFlash, revertAll });

  const connected = !!selectedProtocol;
  const hasDirty = dirtyParams.size > 0;
  const family = detectStreamFamily(params, channel);

  return (
    <ArmedWarningBanner>
    <div ref={scrollRef} className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-6">
        <PanelHeader title={tr("telemetryStreamRates")} subtitle={tr("perPortMAVLinkMessageGroup")}
          icon={<Gauge size={16} />} loading={loading} loadProgress={loadProgress} hasLoaded={hasLoaded}
          onRead={refresh} connected={connected} error={error} />

        <label className="flex items-start gap-2 text-xs text-text-secondary cursor-pointer">
          <input type="checkbox" checked={gcsManagesRates} onChange={(e) => setGcsManagesRates(e.target.checked)}
            className="mt-0.5 accent-accent-primary" />
          <span>
            {tr("gcsManagesTelemetryRatesOn")}
          </span>
        </label>

        <div className="flex items-center gap-3">
          <span className="text-xs text-text-secondary">{tr("mavlinkChannel")}</span>
          <div className="w-64">
            <Select options={CHANNELS} value={String(channel)} onChange={(v) => setChannel(Number(v))} />
          </div>
        </div>

        <div className="border border-border-default bg-bg-secondary p-4">
          {family === null ? (
            <p className="text-[10px] text-text-tertiary">
              {hasLoaded
                ? `The vehicle reports no stream-rate parameters for channel ${channel}.`
                : "Stream rates not read yet."}
            </p>
          ) : (
            <>
              <p className="text-[10px] text-text-tertiary mb-3">
                Rate in Hz for each MAVLink message group on channel {channel}. 0 disables the group.
                Lower rates conserve bandwidth on constrained radio links.
              </p>
              <div className="space-y-3">
                {ol(STREAM_GROUPS).map((g) => {
                  const param = streamRateParam(family, channel, g.suffix);
                  return (
                    <ParamFieldRow key={g.suffix} param={param} label={g.label} page={{ params, dirtyParams, metadata: paramMeta, hasLoaded, setLocalValue }}
                      slider min={0} max={50} step={1} labelWidth={240} />
                  );
                })}
              </div>
            </>
          )}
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
