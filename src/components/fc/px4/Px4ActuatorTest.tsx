/**
 * @module Px4ActuatorTest
 * @description Live single-output actuator test for PX4 (MAV_CMD_ACTUATOR_TEST).
 * Runs one motor or servo at a chosen value for a short, bounded timeout after
 * which the FC restores the output; the FC also rejects the command while
 * armed.
 * @license GPL-3.0-only
 */

"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import { useDroneManager, selectSelectedProtocol } from "@/stores/drone-manager";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { useToast } from "@/components/ui/toast";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { AlertTriangle, Play, Square } from "lucide-react";

/** Test runs for at most this long; the FC auto-restores the output afterwards. */
const TEST_TIMEOUT_S = 2;

// ACTUATOR_OUTPUT_FUNCTION codes: Motor1=1..16, Servo1=33..48.
const OUTPUT_OPTIONS = [
  ...Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: `Motor ${i + 1}` })),
  ...Array.from({ length: 8 }, (_, i) => ({ value: String(33 + i), label: `Servo ${i + 1}` })),
];

const isMotor = (fn: number) => fn >= 1 && fn <= 16;

export function Px4ActuatorTest() {
  const tr = useTranslations("fcPanels.px4ActuatorTest");
  const selectedProtocol = useDroneManager(selectSelectedProtocol);
  const connected = selectedProtocol !== null;
  const { isHardBlocked } = useArmedLock();
  const { toast } = useToast();
  const t = useTranslations("fcToasts.px4");
  const [propsRemoved, setPropsRemoved] = useState(false);
  const [fn, setFn] = useState("1");
  const [pct, setPct] = useState(0);
  const [busy, setBusy] = useState(false);

  const func = parseInt(fn, 10);
  const motor = isMotor(func);
  const min = motor ? 0 : -100;

  // True only when the FC acknowledged the command. A NACK, timeout or
  // dropped link is toasted with the FC's reason, never reported as running.
  const send = useCallback(
    async (value: number, timeoutS: number) => {
      const protocol = selectedProtocol;
      if (!protocol?.actuatorTest) {
        toast(t("actuatorTestUnavailable"), "error");
        return false;
      }
      if (isHardBlocked) {
        toast(t("disarmToTestActuators"), "error");
        return false;
      }
      setBusy(true);
      try {
        const result = await protocol.actuatorTest(func, value, timeoutS);
        if (!result.success) {
          toast(t("actuatorTestRefused", { reason: result.message || t("noAcknowledgement") }), "error");
        }
        return result.success;
      } catch (err) {
        toast(t("actuatorTestFailed", { error: err instanceof Error ? err.message : String(err) }), "error");
        return false;
      } finally {
        setBusy(false);
      }
    },
    [selectedProtocol, isHardBlocked, toast, t, func],
  );

  const selectFn = (v: string) => {
    setFn(v);
    setPct(0); // reset value when switching output (motor 0..100 vs servo -100..100)
  };

  const run = async () => {
    const value = Math.max(min, Math.min(100, pct)) / 100;
    if (await send(value, TEST_TIMEOUT_S)) {
      toast(t("actuatorTesting", { output: OUTPUT_OPTIONS.find((o) => o.value === fn)?.label ?? fn, seconds: TEST_TIMEOUT_S }), "warning");
    }
  };
  // NaN stops the output immediately. The FC restores it after the timeout
  // anyway, but a refused Stop must still be visible.
  const stop = async () => {
    if (await send(NaN, 0)) toast(t("actuatorTestStopped"), "info");
  };

  const disabled = !connected || isHardBlocked || busy || !propsRemoved;

  return (
    <Card title={tr("title")} help={tr("testExplain", { seconds: TEST_TIMEOUT_S })} className="mb-3 h-auto">
      <p className="mb-2 flex gap-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
        <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
        {tr("removePropellers")}
      </p>
      <label className="flex cursor-pointer items-center gap-2 text-ui text-text-primary">
        <input type="checkbox" checked={propsRemoved} onChange={(e) => setPropsRemoved(e.target.checked)} className="accent-accent-primary" />
        {tr("iConfirmAllPropellersHave")}
      </label>
      {isHardBlocked && <p className="mt-2 text-xs text-status-warning">{tr("disarmToTestActuators")}</p>}
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <div className="w-36">
          <Select label={tr("output")} options={OUTPUT_OPTIONS} value={fn} onChange={selectFn} disabled={disabled} searchable />
        </div>
        <div className="min-w-48 flex-1">
          <span className="flex justify-between text-xs text-text-secondary">
            {motor ? tr("throttle") : tr("position")}
            <span className="font-mono tabular-nums">{pct}%</span>
          </span>
          <Slider label={motor ? tr("throttle") : tr("position")} min={min} max={100} value={pct} onChange={setPct} disabled={disabled} />
        </div>
        <Button variant="secondary" icon={<Play size={12} />} disabled={disabled} onClick={run}>{tr("runSeconds", { seconds: TEST_TIMEOUT_S })}</Button>
        <Button variant="danger" icon={<Square size={12} />} disabled={!connected || busy} onClick={stop}>{tr("stop")}</Button>
      </div>
    </Card>
  );
}
