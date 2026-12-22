/**
 * @module McBrakingPanel
 * @description iNav multicopter braking configuration.
 * Controls aggressive position hold on high-speed maneuvers by tuning
 * brake engage speed, disengage speed, timeout, and boost parameters.
 * @license GPL-3.0-only
 */

"use client";

import { useInavPlatformType } from "./use-inav-platform";
import { useLinkRead } from "@/hooks/use-link-read";
import { useTranslations } from "next-intl";
import { useCallback, useState } from "react";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import { PanelHeader } from "../shared/PanelHeader";
import { ParamNumberInput } from "../shared/ParamNumberInput";
import { Button } from "@/components/ui/button";
import { Braces, Upload } from "lucide-react";
import type { INavMcBraking } from "@/lib/protocol/types/inav";
import { MC_BRAKING_RANGES, clampMcBraking } from "./mc-braking-ranges";

// platformType 0 = MULTIROTOR. MC braking applies only to multirotors.
const PLATFORM_MULTIROTOR = 0;

// ── Default ───────────────────────────────────────────────────

const DEFAULT: INavMcBraking = {
  speedThreshold: 150,
  disengageSpeed: 75,
  timeout: 2000,
  boostFactor: 100,
  boostTimeout: 750,
  boostSpeedThreshold: 150,
  boostDisengage: 75,
  bankAngle: 40,
};

// ── Component ─────────────────────────────────────────────────

export function McBrakingPanel() {
  const tr = useTranslations("fcPanels.mcBrakingPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const connected = !!selectedProtocol;

  const [loading, setLoading] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [braking, setBraking] = useState<INavMcBraking>(DEFAULT);
  const platformType = useInavPlatformType();

  const { isArmed, lockMessage } = useArmedLock();

  function update<K extends keyof INavMcBraking>(key: K, value: INavMcBraking[K]) {
    setBraking((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
  }

  const handleRead = useLinkRead(async ({ isCurrent }) => {
    const protocol = selectedProtocol;
    if (!protocol?.facets.inav) { setError("MC braking config not supported"); return; }
    setLoading(true); setError(null);
    try {
      const data = await protocol.facets.inav.getMcBraking();
      if (!isCurrent()) return;
      setBraking(data); setHasLoaded(true); setDirty(false);
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
  });

  const handleWrite = useCallback(async (): Promise<boolean> => {
    let ok = false;
    const protocol = selectedProtocol;
    if (!protocol?.facets.inav) { setError("MC braking write not supported"); return false; }
    // Values outside the firmware range would wrap on the wire (bank angle 300
    // arrives as 44), so they are brought into range and shown before writing.
    const { value, adjusted } = clampMcBraking(braking);
    if (adjusted.length > 0) {
      setBraking(value);
      setError(`Adjusted to the flight controller's range: ${adjusted.join(", ")}. Review and write again.`);
      return false;
    }
    setLoading(true); setError(null);
    try {
      const result = await protocol.facets.inav.setMcBraking(value);
      if (!result.success) { setError(result.message); return false; }
      setDirty(false);
      ok = true;
    } catch (err) {
      setError(String(err));
    } finally {
      setLoading(false);
    }
    return ok;
  }, [selectedProtocol, braking]);

  const fields: Array<{ key: keyof INavMcBraking; label: string; unit: string }> = [
    { key: "speedThreshold", label: "Engage speed", unit: "cm/s" },
    { key: "disengageSpeed", label: "Disengage speed", unit: "cm/s" },
    { key: "timeout", label: "Brake timeout", unit: "ms" },
    { key: "bankAngle", label: "Max bank angle", unit: "deg" },
    { key: "boostFactor", label: "Boost factor", unit: "%" },
    { key: "boostTimeout", label: "Boost timeout", unit: "ms" },
    { key: "boostSpeedThreshold", label: "Boost engage speed", unit: "cm/s" },
    { key: "boostDisengage", label: "Boost disengage speed", unit: "cm/s" },
  ];

  const isNonMultirotor = platformType !== null && platformType !== PLATFORM_MULTIROTOR;

  useUnsavedGuard({
    panelId: "inav-mc-braking",
    count: dirty ? 1 : 0,
    save: async () => ({ ok: await handleWrite() }),
    discard: () => setDirty(false),
  });

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <div className="max-w-2xl space-y-4">
        {isNonMultirotor && (
          <p className="text-[11px] text-text-tertiary border border-border-default rounded px-3 py-2 bg-bg-secondary">
            {tr("thisPanelAppliesToMultirotor")}
          </p>
        )}
        <PanelHeader
          title={tr("mcBraking")}
          subtitle={tr("multicopterPositionHoldBrakingParameters")}
          icon={<Braces size={16} />}
          loading={loading}
          loadProgress={null}
          hasLoaded={hasLoaded}
          onRead={handleRead}
          connected={connected}
          error={error}
        >
          {hasLoaded && (
            <Button
              variant="primary"
              size="sm"
              icon={<Upload size={12} />}
              loading={loading}
              disabled={!connected || loading || isArmed}
              title={isArmed ? lockMessage : undefined}
              onClick={handleWrite}
            >
              {tr("writeToFC")}
            </Button>
          )}
        </PanelHeader>

        {dirty && !isNonMultirotor && (
          <p className="text-[10px] font-mono text-status-warning">
            {tr("unsavedChangesUseWriteTo")}
          </p>
        )}

        {hasLoaded && !isNonMultirotor && (
          <div className="grid grid-cols-2 gap-3">
            {fields.map(({ key, label, unit }) => (
              <label key={key} className="flex flex-col gap-1">
                <span className="text-[10px] text-text-tertiary font-mono">
                  {label} ({unit})
                </span>
                <ParamNumberInput
                  min={MC_BRAKING_RANGES[key].min}
                  max={MC_BRAKING_RANGES[key].max}
                  value={braking[key]} integer
                  onStage={(v) => update(key, v)}
                  className="bg-bg-tertiary border border-border-default rounded px-2 py-1 text-xs font-mono text-text-primary focus:outline-none focus:border-accent-primary"
                />
              </label>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
