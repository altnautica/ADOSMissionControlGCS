"use client";

import { useState, useCallback, useMemo, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { Zap, AlertTriangle, Square } from "lucide-react";
import type { DroneProtocol } from "@/lib/protocol/types";

/** Highest throttle a bench motor test may command, percent. */
export const MOTOR_TEST_MAX_THROTTLE = 20;

interface MotorTestSectionProps {
  protocol: DroneProtocol | null;
  /**
   * Hard-block flag. Motor test is genuinely unsafe in flight — never
   * allow it while armed regardless of user override.
   */
  isHardBlocked: boolean;
  hardBlockMessage: string;
}

export function MotorTestSection({ protocol, isHardBlocked, hardBlockMessage }: MotorTestSectionProps) {
  const tr = useTranslations("fcPanels.motorTestSection");
  const tBf = useTranslations("fcPanels.bfMotorTest");
  const [propsOff, setPropsOff] = useState(false);
  const { toast } = useToast();
  const t = useTranslations("fcToasts.motors");
  const [motorTestEnabled, setMotorTestEnabled] = useState(false);
  const [testMotor, setTestMotor] = useState("1");
  const [testThrottle, setTestThrottle] = useState(5);
  const [testDuration, setTestDuration] = useState(3);
  const [motorTesting, setMotorTesting] = useState(false);
  // The motor a test was started on, until its duration runs out or Stop is
  // pressed. Stop targets this motor, not whatever the select shows now.
  const [runningMotor, setRunningMotor] = useState<number | null>(null);
  const runningTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(runningTimer.current), []);

  useEffect(() => {
    if (isHardBlocked) {
      setMotorTestEnabled(false);
      setPropsOff(false);
    }
  }, [isHardBlocked]);

  const runMotorTest = useCallback(async () => {
    if (!protocol || !motorTestEnabled || !propsOff) return;
    const motor = Number(testMotor);
    setMotorTesting(true);
    setRunningMotor(motor);
    clearTimeout(runningTimer.current);
    runningTimer.current = setTimeout(() => setRunningMotor(null), testDuration * 1000);
    try {
      // The FC can refuse (armed, wrong mode, safety switch) or never answer;
      // both resolve with success=false rather than throwing.
      const result = await protocol.motorTest(
        motor,
        Math.min(testThrottle, MOTOR_TEST_MAX_THROTTLE),
        testDuration,
      );
      if (result.success) {
        toast(t("motorTestRunning", { motor }), "info");
      } else {
        clearTimeout(runningTimer.current);
        setRunningMotor(null);
        toast(t("motorTestNotRun", { motor, reason: result.message || t("motorTestNoReason") }), "error");
      }
    } catch {
      toast(t("motorTestFailed"), "error");
    } finally {
      setMotorTesting(false);
    }
  }, [protocol, motorTestEnabled, propsOff, testMotor, testThrottle, testDuration, toast, t]);

  // Zero throttle with a one-second hold ends any test still spinning.
  const stopMotorTest = useCallback(() => {
    if (!protocol) return;
    void protocol.motorTest(runningMotor ?? Number(testMotor), 0, 1).catch(() => undefined);
    clearTimeout(runningTimer.current);
    setRunningMotor(null);
  }, [protocol, runningMotor, testMotor]);
  const testRunning = motorTesting || runningMotor !== null;

  const motorOptions = useMemo(
    () => Array.from({ length: 8 }, (_, i) => ({ value: String(i + 1), label: tr("motorN", { n: i + 1 }) })),
    [tr],
  );

  return (
    <Card title={tr("motorTest")} className="h-auto">
      <p className="mb-2 flex gap-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
        <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
        {tr("removePropellersBeforeTestingMotors")}
      </p>
      <Toggle label={tr("enableMotorTestSafetyMaster")} checked={motorTestEnabled} onChange={setMotorTestEnabled} disabled={isHardBlocked} />
      {isHardBlocked && <p className="mt-2 text-xs text-status-warning">{hardBlockMessage}</p>}
      {motorTestEnabled && (
        <div className="mt-2 flex flex-col gap-2">
          <label className="flex items-center gap-2 text-ui text-text-primary">
            <input type="checkbox" className="accent-accent-primary" checked={propsOff} onChange={(e) => setPropsOff(e.target.checked)} />
            {tBf("iConfirmAllPropellersHave")}
          </label>
          <Select label={tr("motor")} options={motorOptions} value={testMotor} onChange={setTestMotor} disabled={testRunning} />
          <div>
            <span className="text-xs text-text-secondary">{tr("throttleLabel", { value: testThrottle, max: MOTOR_TEST_MAX_THROTTLE })}</span>
            <Slider label={tr("throttle")} min={0} max={MOTOR_TEST_MAX_THROTTLE} value={testThrottle} onChange={setTestThrottle} />
          </div>
          <div>
            <span className="text-xs text-text-secondary">{tr("durationLabel", { value: testDuration })}</span>
            <Slider label={tr("duration")} min={1} max={10} value={testDuration} onChange={setTestDuration} />
          </div>
        </div>
      )}
      {/* Stop stays reachable while a test may be spinning, even after the
          safety toggle goes off. */}
      {(motorTestEnabled || runningMotor !== null) && (
        <div className="mt-2 flex gap-2">
          {motorTestEnabled && (
            <Button variant="danger" size="sm" icon={<Zap size={12} />} loading={motorTesting} disabled={!propsOff} onClick={runMotorTest}>
              {tr("testMotorN", { n: testMotor })}
            </Button>
          )}
          <Button variant="secondary" size="sm" icon={<Square size={12} />} onClick={stopMotorTest}>{tr("stop")}</Button>
        </div>
      )}
    </Card>
  );
}
