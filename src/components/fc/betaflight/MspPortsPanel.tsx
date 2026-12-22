/**
 * @module MspPortsPanel
 * @description Serial-port configuration over MSP, shared by Betaflight and
 * iNav: the per-UART function bitmask and baud indices, read and written back
 * as a whole. The firmwares give the bits and baud indices different meanings,
 * so each passes its own tables.
 * @license GPL-3.0-only
 */

"use client";

import { useLinkRead } from "@/hooks/use-link-read";
import { useOptionLabels } from "@/lib/i18n/option-labels";
import { useTranslations } from "next-intl";
import { useCallback, useMemo, useState } from "react";
import { Cable, Upload } from "lucide-react";
import { PanelHeader } from "../shared/PanelHeader";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useUnsavedGuard } from "@/hooks/use-unsaved-guard";
import type { MspSerialPort } from "@/lib/protocol/types";
import { bfPortLabel } from "./bf-ports-constants";

interface SerialFunction { bit: number; label: string }

interface MspPortsPanelProps {
  panelId: string;
  subtitle: string;
  /** Functions of the 16-bit mask every firmware answers. */
  functions: readonly SerialFunction[];
  /** Functions above bit 15, offered only when the link carries the 32-bit mask. */
  extendedFunctions: readonly SerialFunction[];
  /** Baud rate by the index the firmware stores. */
  baudRates: readonly string[];
}

/** Baud fields shown per port, in wire order. */
const BAUD_FIELDS: ReadonlyArray<{ key: keyof MspSerialPort; label: string }> = [
  { key: "mspBaudRate", label: "MSP" },
  { key: "gpsBaudRate", label: "GPS" },
  { key: "telemetryBaudRate", label: "Telemetry" },
  { key: "blackboxBaudRate", label: "Blackbox" },
];

export function MspPortsPanel({ panelId, subtitle, functions, extendedFunctions, baudRates }: MspPortsPanelProps) {
  const baudOptions = useMemo(() => baudRates.map((label, i) => ({ value: String(i), label })), [baudRates]);
  const ol = useOptionLabels();
  const tr = useTranslations("fcPanels.bfPortsPanel");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const connected = !!selectedProtocol;
  const { isArmed, lockMessage } = useArmedLock();

  const [ports, setPorts] = useState<MspSerialPort[]>([]);
  const [baseline, setBaseline] = useState("");
  const [extended, setExtended] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [hasLoaded, setHasLoaded] = useState(false);
  /** Saved to EEPROM this session; ports are only reconfigured at boot. */
  const [needsReboot, setNeedsReboot] = useState(false);

  const read = useLinkRead(async ({ auto, isCurrent }) => {
    const protocol = selectedProtocol;
    if (!protocol?.facets.msp) {
      setError("Serial-port config is not available on this connection");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const p = await protocol.facets.msp.getSerialConfig();
      if (!isCurrent()) return;
      setPorts(p);
      setBaseline(JSON.stringify(p));
      setExtended(protocol.facets.msp?.serialConfigExtended() ?? false);
      setHasLoaded(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  });

  const write = useCallback(async (): Promise<boolean> => {
    let ok = false;
    const protocol = selectedProtocol;
    if (!protocol?.facets.msp) return false;
    setLoading(true);
    setError(null);
    try {
      const r = await protocol.facets.msp.setSerialConfig(ports);
      if (r.success) { setBaseline(JSON.stringify(ports)); setNeedsReboot(true); ok = true; }
      else setError(r.message);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
    return ok;
  }, [selectedProtocol, ports]);

  const updatePort = useCallback((idx: number, patch: Partial<MspSerialPort>) => {
    setPorts((prev) => prev.map((p, i) => (i === idx ? { ...p, ...patch } : p)));
  }, []);

  const toggleFunction = useCallback((idx: number, bit: number, on: boolean) => {
    setPorts((prev) => prev.map((p, i) => {
      if (i !== idx) return p;
      const functions = on ? p.functions | (1 << bit) : p.functions & ~(1 << bit);
      return { ...p, functions };
    }));
  }, []);

  const dirty = hasLoaded && JSON.stringify(ports) !== baseline;
  const disabled = loading || isArmed;
  const serialFunctions = ol(extended ? [...functions, ...extendedFunctions] : functions);

  useUnsavedGuard({
    panelId,
    count: dirty ? 1 : 0,
    save: async () => ({ ok: await write() }),
    discard: () => setPorts(JSON.parse(baseline) as MspSerialPort[]),
  });

  return (
    <div className="flex-1 overflow-y-auto p-6">
      <PanelHeader
        title={tr("ports")}
        subtitle={subtitle}
        icon={<Cable size={16} />}
        loading={loading}
        loadProgress={null}
        hasLoaded={hasLoaded}
        onRead={read}
        connected={connected}
        error={error}
      >
        {hasLoaded && (
          <Button
            variant="primary" size="sm" icon={<Upload size={12} />} loading={loading}
            disabled={!connected || !dirty || disabled}
            title={isArmed ? lockMessage : undefined}
            onClick={write}
          >
            {tr("writeToFC")}
          </Button>
        )}
      </PanelHeader>

      {dirty && (
        <p className="text-[10px] font-mono text-status-warning py-1">{tr("unsavedChangesUseWriteTo")}</p>
      )}
      {!dirty && needsReboot && (
        <p className="text-[10px] font-mono text-status-warning py-1">{tr("savedTheFlightControllerApplies")}</p>
      )}

      {hasLoaded && (
        <div className="space-y-3 mt-2">
          {ports.map((port, idx) => (
            <div key={port.identifier} className="border border-border-default p-3">
              <div className="text-xs font-mono font-semibold text-text-primary mb-2">{bfPortLabel(port.identifier)}</div>
              <div className="flex flex-wrap gap-x-4 gap-y-1 mb-3">
                {serialFunctions.map((fn) => (
                  <label key={fn.bit} className="flex items-center gap-1.5 text-[11px] text-text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      disabled={disabled}
                      checked={(port.functions & (1 << fn.bit)) !== 0}
                      onChange={(e) => toggleFunction(idx, fn.bit, e.target.checked)}
                    />
                    {fn.label}
                  </label>
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {BAUD_FIELDS.map((f) => (
                  <div key={f.key} className="flex flex-col gap-1">
                    <span className="text-[10px] text-text-tertiary font-mono">{f.label} baud</span>
                    <Select
                      options={baudOptions}
                      value={String(port[f.key])}
                      onChange={(v) => updatePort(idx, { [f.key]: parseInt(v, 10) })}
                      disabled={disabled}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
