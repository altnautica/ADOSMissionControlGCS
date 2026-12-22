"use client";

import { useMemo } from "react";
import { useTranslations } from "next-intl";
import { usePanelParams } from "@/hooks/use-panel-params";
import { useParamMetadataMap } from "@/hooks/use-param-metadata";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useParamPanelActions } from "@/hooks/use-param-panel-actions";
import { ArmedWarningBanner } from "@/components/indicators/ArmedWarningBanner";
import { PanelHeader } from "../shared/PanelHeader";
import { Button } from "@/components/ui/button";
import { Cpu, Save, HardDrive } from "lucide-react";
import { Px4ActuatorTest } from "../px4/Px4ActuatorTest";
import { PX4_OUTPUT_FUNCTION_OPTIONS } from "./px4-output-functions";
import { ParamEnumSelect, ParamSelect } from "../shared/ParamEnumSelect";
import { ParamNumberInput } from "../shared/ParamNumberInput";
import {
  ACTUATOR_PARAMS, MAX_ROTORS, MAX_SURFACES, OPTIONAL_ACTUATOR_PARAMS, OUTPUT_BANKS, TIMER_PROTOCOLS, bankChannels, bankTimers,
} from "./actuator-constants";
import { SaveBarLabel } from "@/components/fc/shared/SaveBarLabel";

const NUMBER_CLASS =
  "h-7 px-1.5 bg-bg-tertiary border border-border-default text-xs font-mono text-text-primary focus:outline-none focus:border-accent-primary";

// ── Component ────────────────────────────────────────────────

export function ActuatorPanel() {
  const tr = useTranslations("fcPanels.actuatorPanel");
  const t = useTranslations("fcToasts.frame");

  const panelParams = usePanelParams({ paramNames: ACTUATOR_PARAMS, optionalParams: OPTIONAL_ACTUATOR_PARAMS, panelId: "actuator" });
  const {
    params, loading, error, dirtyParams, hasRamWrites,
    loadProgress, hasLoaded,
    refresh, setLocalValue,
  } = panelParams;
  const { saving, flashing, save: handleSave, flash: handleFlash } = useParamPanelActions(panelParams, {
    successMessage: t("actuatorSaved"),
    warningMessage: t("actuatorSaveFailed"),
    flashSuccessMessage: t("flashWritten"),
  });

  const connected = useDroneManager(selectSelectedProtocol) !== null;
  const hasDirty = dirtyParams.size > 0;
  const rotorCount = params.get("CA_ROTOR_COUNT") ?? 0;

  // Output-function labels: prefer the firmware-exact enum carried in the
  // FC-served parameter metadata (PWM_MAIN_FUNC values), so the full, correct
  // function set is shown for this exact build; fall back to the static list
  // offline or when metadata is unavailable.
  const metadata = useParamMetadataMap();
  const functionOptions = useMemo(() => {
    const values = metadata.get("PWM_MAIN_FUNC1")?.values;
    if (values && values.size > 0) {
      return [...values.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([code, label]) => ({ value: String(code), label: `${code}: ${label}` }));
    }
    return [...PX4_OUTPUT_FUNCTION_OPTIONS];
  }, [metadata]);
  // Keep the current value selectable even if it is not in the enum list.
  const optionsFor = (current: number | undefined) =>
    current === undefined || functionOptions.some((o) => o.value === String(current))
      ? functionOptions
      : [...functionOptions, { value: String(current), label: `${current}` }];
  const banks = OUTPUT_BANKS
    .map((bank) => ({ bank, channels: bankChannels(bank, params), timers: bankTimers(bank, params) }))
    .filter(({ channels }) => channels.length > 0);

  // Motor geometry for SVG visualization
  const rotorPositions = useMemo(() => {
    const positions: Array<{ x: number; y: number; idx: number }> = [];
    for (let i = 0; i < Math.min(rotorCount, MAX_ROTORS); i++) {
      const x = params.get(`CA_ROTOR${i}_PX`);
      const y = params.get(`CA_ROTOR${i}_PY`);
      if (x !== undefined && y !== undefined) positions.push({ idx: i, x, y });
    }
    return positions;
  }, [rotorCount, params]);

  return (
    <ArmedWarningBanner>
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-3xl space-y-6">
        <PanelHeader
          icon={<Cpu size={16} />}
          title={tr("actuatorConfiguration")}
          subtitle={tr("px4ControlAllocationMotorGeometry")}
          loading={loading}
          loadProgress={loadProgress}
          hasLoaded={hasLoaded}
          error={error}
          onRead={refresh}
          connected={connected}
        />

        {hasLoaded && (
          <>
            {/* Motor Geometry */}
            <section>
              <h3 className="text-sm font-medium text-text-primary mb-3">{tr("motorGeometry")}</h3>
              <div className="flex gap-6">
                {/* SVG top-down view */}
                <div className="w-48 h-48 bg-bg-tertiary rounded-lg border border-border-default flex items-center justify-center shrink-0">
                  <svg viewBox="-1.2 -1.2 2.4 2.4" className="w-40 h-40">
                    {/* Crosshair */}
                    <line x1="-1" y1="0" x2="1" y2="0" stroke="currentColor" strokeWidth="0.02" className="text-border-default" />
                    <line x1="0" y1="-1" x2="0" y2="1" stroke="currentColor" strokeWidth="0.02" className="text-border-default" />
                    {/* Nose direction */}
                    <polygon points="0,-0.15 -0.05,-0.05 0.05,-0.05" fill="currentColor" className="text-text-tertiary" />
                    {/* Motors */}
                    {rotorPositions.map((r) => {
                      const scale = 3;
                      const cx = r.y * scale;
                      const cy = -r.x * scale;
                      return (
                        <g key={r.idx}>
                          <circle cx={cx} cy={cy} r={0.18} fill="none" stroke="currentColor" strokeWidth="0.04" className="text-accent-primary" />
                          <text x={cx} y={cy + 0.06} textAnchor="middle" fontSize="0.14" fill="currentColor" className="text-text-primary font-medium">
                            {r.idx + 1}
                          </text>
                        </g>
                      );
                    })}
                  </svg>
                </div>

                {/* Rotor position inputs */}
                <div className="flex-1 space-y-2">
                  <div className="flex items-center gap-2 mb-2">
                    <label className="text-xs text-text-secondary">{tr("rotorCount")}</label>
                    <ParamNumberInput
                      min={0} max={MAX_ROTORS} step={1} integer
                      value={params.get("CA_ROTOR_COUNT")}
                      onStage={(v) => setLocalValue("CA_ROTOR_COUNT", v)}
                      aria-label={tr("rotorCount")}
                      className={`${NUMBER_CLASS} w-16`}
                    />
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-[10px] text-text-tertiary font-medium">
                    <span>{tr("motor")}</span><span>{tr("xFwd")}</span><span>{tr("yRight")}</span><span>{tr("zDown")}</span>
                  </div>
                  {Array.from({ length: Math.min(rotorCount, MAX_ROTORS) }, (_, idx) => (
                    <div key={idx} className="grid grid-cols-4 gap-1">
                      <span className="text-xs text-text-primary flex items-center">M{idx + 1}</span>
                      {(["PX", "PY", "PZ"] as const).map((axis) => {
                        const param = `CA_ROTOR${idx}_${axis}`;
                        return (
                          <ParamNumberInput
                            key={axis}
                            step={0.01}
                            value={params.get(param)}
                            onStage={(v) => setLocalValue(param, v)}
                            aria-label={param}
                            className={`${NUMBER_CLASS} w-full`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </section>

            {/* Outputs of every module this board has */}
            {banks.map(({ bank, channels, timers }) => (
              <section key={bank.id}>
                <h3 className="text-sm font-medium text-text-primary mb-3">{tr(`bank.${bank.id}`)}</h3>
                {timers.length > 0 && (
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2 mb-3">
                    {timers.map((name, i) => (
                      <ParamEnumSelect key={name} label={tr("timerN", { n: i + 1 })} values={TIMER_PROTOCOLS}
                        value={params.get(name)} onChange={(v) => setLocalValue(name, v)} />
                    ))}
                  </div>
                )}
                <table className="w-full text-xs">
                  <thead>
                    <tr className="text-left text-text-tertiary">
                      <th className="py-1 pr-2 font-medium">{tr("output")}</th>
                      <th className="py-1 pr-2 font-medium">{tr("function")}</th>
                      {bank.limits.map((limit) => <th key={limit} className="py-1 pr-2 font-medium">{tr(`limit.${limit}`)}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {channels.map((n) => {
                      const func = `${bank.prefix}_FUNC${n}`;
                      return (
                        <tr key={n}>
                          <td className="py-1 pr-2 font-mono text-text-primary whitespace-nowrap">{bank.label} {n}</td>
                          <td className="py-1 pr-2">
                            <ParamSelect value={params.get(func)} loaded={hasLoaded} options={optionsFor(params.get(func))}
                              onChange={(v) => setLocalValue(func, v)} searchable />
                          </td>
                          {bank.limits.map((limit) => {
                            const name = `${bank.prefix}_${limit}${n}`;
                            return (
                              <td key={limit} className="py-1 pr-2">
                                <ParamNumberInput value={params.get(name)} onStage={(v) => setLocalValue(name, v)} integer
                                  step={1} aria-label={name} className={`${NUMBER_CLASS} w-16`} />
                              </td>
                            );
                          })}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
                <p className="text-xs text-text-tertiary mt-2">{tr("limitHint")}</p>
              </section>
            ))}

            {/* Control Surface Count */}
            <section>
              <h3 className="text-sm font-medium text-text-primary mb-3">{tr("controlSurfaces")}</h3>
              <div className="flex items-center gap-3 p-3 rounded bg-bg-tertiary">
                <label className="text-xs text-text-secondary">{tr("surfaceCount")}</label>
                <ParamNumberInput
                  min={0} max={MAX_SURFACES} step={1} integer
                  value={params.get("CA_SV_CS_COUNT")}
                  onStage={(v) => setLocalValue("CA_SV_CS_COUNT", v)}
                  aria-label={tr("surfaceCount")}
                  className={`${NUMBER_CLASS} w-16`}
                />
              </div>
            </section>

            {/* Live actuator test */}
            <section>
              <h3 className="text-sm font-medium text-text-primary mb-3">{tr("actuatorTest")}</h3>
              <Px4ActuatorTest connected={connected} />
            </section>

            {/* Save / Flash */}
            <div className="flex gap-2 pt-2">
              <Button size="sm" disabled={!hasDirty || saving} loading={saving} onClick={handleSave}>
                <Save size={14} className="mr-1" /> <SaveBarLabel k="saveToFc" />
              </Button>
              <Button size="sm" variant="secondary" disabled={!hasRamWrites || flashing} loading={flashing} onClick={handleFlash}>
                <HardDrive size={14} className="mr-1" /> <SaveBarLabel k="writeToFlash" />
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
    </ArmedWarningBanner>
  );
}
