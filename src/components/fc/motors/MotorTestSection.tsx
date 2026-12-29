"use client";

import { useState, useCallback, useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { Zap, AlertTriangle, Square } from "lucide-react";
import type { DroneProtocol } from "@/lib/protocol/types";
import type { MotorTestPlan, MotorTestTarget } from "./motor-test-plan";

/** Highest throttle a bench motor test may command, percent. */
export const MOTOR_TEST_MAX_THROTTLE = 20;
/** After a test ends, how long until the vehicle has said that it is disarmed again: two heartbeats and a slow link. */
const DISARM_REPORT_MS = 3000;
/** MAV_TYPE_SURFACE_BOAT: the same firmware as a rover, with a propeller in place of wheels. */
const SURFACE_BOAT = 11;

interface MotorTestSectionProps {
  protocol: DroneProtocol | null;
  /** The motors of this vehicle, each with the position that spins it. */
  plan: MotorTestPlan;
  /** A changed frame has not taken effect: the names are the new frame's, the motors still the old one's. */
  frameWaits?: boolean;
  /**
   * Hard-block flag. Motor test is genuinely unsafe in flight — never
   * allow it while armed regardless of user override.
   */
  isHardBlocked: boolean;
  hardBlockMessage: string;
}

export function MotorTestSection({ protocol, plan, frameWaits = false, isHardBlocked, hardBlockMessage }: MotorTestSectionProps) {
  const tr = useTranslations("fcPanels.motorTestSection");
  const tBf = useTranslations("fcPanels.bfMotorTest");
  const [propsOff, setPropsOff] = useState(false);
  const { toast } = useToast();
  const t = useTranslations("fcToasts.motors");
  const [motorTestEnabled, setMotorTestEnabled] = useState(false);
  /** The position picked; the first motor until then. */
  const [picked, setPicked] = useState<number | null>(null);
  const [testThrottle, setTestThrottle] = useState(5);
  const [testDuration, setTestDuration] = useState(3);
  const [motorTesting, setMotorTesting] = useState(false);
  // The position a test was started on, until its duration runs out or Stop is
  // pressed. Stop ends this one, not whatever the select shows now.
  const [running, setRunning] = useState<number | null>(null);
  const runningTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  // Rover arms itself for as long as a test runs. That is this card's own
  // doing, so it keeps what the operator confirmed; any other arming clears it.
  const [armedByTest, setArmedByTest] = useState(false);
  const armedTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const expectArmedFor = useCallback((seconds: number | null) => {
    clearTimeout(armedTimer.current);
    setArmedByTest(seconds !== null);
    if (seconds !== null) armedTimer.current = setTimeout(() => setArmedByTest(false), seconds * 1000 + DISARM_REPORT_MS);
  }, []);
  useEffect(() => () => {
    clearTimeout(runningTimer.current);
    clearTimeout(armedTimer.current);
  }, []);

  useEffect(() => {
    if (isHardBlocked && !armedByTest) {
      setMotorTestEnabled(false);
      setPropsOff(false);
    }
  }, [isHardBlocked, armedByTest]);

  const target = plan.targets.find((o) => o.position === picked) ?? plan.targets.at(0);
  const nameOf = (o: MotorTestTarget): string =>
    "motor" in o ? tr("motorAt", { n: o.motor, place: tr(`place.${o.place}`) })
      : "drive" in o ? tr(`drive.${o.drive}`)
        : tr("positionN", { n: o.position });

  const runMotorTest = async () => {
    if (!protocol || !target || !motorTestEnabled || !propsOff || isHardBlocked) return;
    const motor = nameOf(target);
    setMotorTesting(true);
    setRunning(target.position);
    clearTimeout(runningTimer.current);
    runningTimer.current = setTimeout(() => setRunning(null), testDuration * 1000);
    expectArmedFor(testDuration);
    try {
      // The FC can refuse (armed, wrong mode, safety switch) or never answer;
      // both resolve with success=false rather than throwing.
      const result = await protocol.motorTest(
        target.position,
        Math.min(testThrottle, MOTOR_TEST_MAX_THROTTLE),
        testDuration,
      );
      if (result.success) {
        toast(t("motorTestRunning", { motor }), "info");
      } else {
        clearTimeout(runningTimer.current);
        setRunning(null);
        expectArmedFor(null);
        toast(t("motorTestNotRun", { motor, reason: result.message || t("motorTestNoReason") }), "error");
      }
    } catch {
      toast(t("motorTestFailed"), "error");
    } finally {
      setMotorTesting(false);
    }
  };

  // Zero throttle with a one-second hold ends any test still spinning.
  const stopPosition = running ?? target?.position;
  const stopMotorTest = useCallback(() => {
    if (!protocol || stopPosition === undefined) return;
    void protocol.motorTest(stopPosition, 0, 1).catch(() => undefined);
    clearTimeout(runningTimer.current);
    setRunning(null);
    expectArmedFor(1);
  }, [protocol, stopPosition, expectArmedFor]);
  const testRunning = motorTesting || running !== null;

  if (plan.kind === "none") return null;
  if (!target) {
    return (
      <Card title={tr("motorTest")} className="h-auto">
        <p className="text-xs text-text-secondary">{tr("notOnThisFirmware")}</p>
      </Card>
    );
  }
  const onWheels = plan.kind === "drives" && protocol?.getVehicleInfo()?.vehicleType !== SURFACE_BOAT;
  return (
    <Card title={tr("motorTest")} className="h-auto">
      <p className="mb-2 flex gap-2 rounded-md bg-status-error/10 px-3 py-2 text-xs text-status-error">
        <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
        {tr(onWheels ? "liftWheelsBeforeTestingMotors" : "removePropellersBeforeTestingMotors")}
      </p>
      <Toggle label={tr("enableMotorTestSafetyMaster")} checked={motorTestEnabled} onChange={setMotorTestEnabled} disabled={isHardBlocked} />
      {isHardBlocked && !armedByTest && <p className="mt-2 text-xs text-status-warning">{hardBlockMessage}</p>}
      {motorTestEnabled && (
        <div className="mt-2 flex flex-col gap-2">
          <label className="flex items-center gap-2 text-ui text-text-primary">
            <input type="checkbox" className="accent-accent-primary" checked={propsOff} onChange={(e) => setPropsOff(e.target.checked)} />
            {onWheels ? tr("confirmWheelsLifted") : tBf("iConfirmAllPropellersHave")}
          </label>
          <Select
            label={tr("motor")}
            options={plan.targets.map((o) => ({ value: String(o.position), label: nameOf(o) }))}
            value={String(target.position)}
            onChange={(value) => setPicked(Number(value))}
            disabled={testRunning}
          />
          {plan.kind === "positions" && <p className="text-xs text-text-tertiary">{tr("positionsHelp")}</p>}
          {frameWaits && <p className="text-xs text-status-warning">{tr("frameWaits")}</p>}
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
      {(motorTestEnabled || running !== null) && (
        <div className="mt-2 flex gap-2">
          {motorTestEnabled && (
            <Button variant="danger" size="sm" icon={<Zap size={12} />} loading={motorTesting} disabled={!propsOff || isHardBlocked} onClick={() => void runMotorTest()}>
              {tr("startTest")}
            </Button>
          )}
          <Button variant="secondary" size="sm" icon={<Square size={12} />} onClick={stopMotorTest}>{tr("stop")}</Button>
        </div>
      )}
    </Card>
  );
}
