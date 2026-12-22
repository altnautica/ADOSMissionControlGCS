"use client";

/**
 * @module fc/motors/MotorBench
 * @description Bench test of the motors over MSP, and Betaflight's DShot commands. Both
 * wait for the operator to say the propellers are off, and stop when the page
 * closes or the aircraft arms.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, Play, Square } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { Slider } from "@/components/ui/slider";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import type { FcVisualProps } from "@/components/fc/workbench/page-spec";
import { useArmedLock } from "@/hooks/use-armed-lock";
import { selectSelectedProtocol, useDroneManager } from "@/stores/drone-manager";
import { DSHOT_ALL_MOTORS, DSHOT_CMD, DSHOT_COMMAND_TYPE } from "./dshot-commands";
import { useMotorTestController } from "./use-motor-test-controller";


export function MotorBench({ values }: FcVisualProps) {
  const t = useTranslations("fcTables");
  const [propsOff, setPropsOff] = useState(false);
  return (
    <Card title={t("bench")} help={t("benchHelp")} className="h-auto" bodyClassName="flex flex-col gap-4">
      <Toggle label={t("propsOff")} checked={propsOff} onChange={setPropsOff} className="self-start gap-3" />
      {propsOff && <MotorTest />}
      {propsOff && isDshot(values.get("BF_MOTOR_PWM_PROTOCOL")) && <DshotCommands />}
    </Card>
  );
}

/** DShot150, 300 and 600 carry the special commands. */
export const isDshot = (protocol: number | undefined) => protocol !== undefined && protocol >= 5 && protocol <= 7;

function MotorTest() {
  const t = useTranslations("fcTables");
  const { toast } = useToast();
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const test = useMotorTestController();
  useEffect(() => {
    if (test.error) toast(test.error, "error");
  }, [test.error, toast]);

  if (!test.supported) return <p className="text-xs text-text-tertiary">{t("benchUnavailable")}</p>;
  const count = test.motorCount ?? 0;
  const driven = test.commanded.slice(0, count);
  const all = driven.length > 0 && driven.every((v) => v === driven[0]) ? driven[0] : null;
  return (
    <section className="flex flex-col gap-2">
      <div className="flex items-center gap-3">
        {test.active ? (
          <Button variant="danger" icon={<Square size={13} />} onClick={test.stop}>{t("stopMotors")}</Button>
        ) : (
          <Button variant="primary" icon={<Play size={13} />} disabled={isHardBlocked || test.motorCount === null} title={isHardBlocked ? hardBlockMessage : undefined}
            onClick={() => { if (!test.enable()) toast(t("benchArmed"), "error"); }}>
            {t("startTest")}
          </Button>
        )}
        {test.motorCount === null && <span className="text-xs text-text-tertiary">{t("waitingForMotors")}</span>}
      </div>
      <div className="grid gap-x-8 @min-[620px]:grid-cols-2">
        {driven.map((commanded, i) => {
          const label = t("motor", { n: i + 1 });
          const reported = test.reported[i];
          return (
            <div key={i} className="flex min-h-9 items-center gap-3 text-xs">
              <span className="w-16 shrink-0 text-text-secondary">{label}</span>
              <Slider label={label} value={commanded} min={0} max={100} valueText={`${commanded}%`} disabled={!test.active} onChange={(v) => test.setMotor(i, v)} />
              {/* What the flight controller reports, not what was asked. */}
              <span className={`w-12 shrink-0 text-right font-mono tabular-nums ${reported ? "text-status-warning" : "text-text-tertiary"}`}>{reported === null ? "—" : `${reported}%`}</span>
            </div>
          );
        })}
      </div>
      {count > 0 && (
        <div className="flex min-h-9 items-center gap-3 text-xs">
          <span className="w-16 shrink-0 text-text-primary">{t("allMotors")}</span>
          <Slider label={t("allMotors")} value={all ?? 0} min={0} max={100} valueText={all === null ? t("mixed") : `${all}%`} disabled={!test.active} onChange={test.setAll} />
          <span className="w-12 shrink-0 text-right font-mono tabular-nums text-text-tertiary">{all === null ? t("mixed") : `${all}%`}</span>
        </div>
      )}
    </section>
  );
}

function DshotCommands() {
  const t = useTranslations("fcTables");
  const { toast } = useToast();
  const { isHardBlocked, hardBlockMessage } = useArmedLock();
  const protocol = useDroneManager(selectSelectedProtocol);
  const [motor, setMotor] = useState(String(DSHOT_ALL_MOTORS));
  const [busy, setBusy] = useState(false);

  // An ESC does not answer a DShot command; the flight controller only says it took the request.
  const send = async (type: number, index: number, commands: number[]) => {
    const msp = protocol?.facets.msp;
    if (!msp || isHardBlocked) return;
    setBusy(true);
    try {
      for (const command of commands) {
        const result = await msp.sendDshotCommand(type, index, [command]);
        if (!result.success) return toast(result.message, "error");
      }
      toast(t("dshotSent"), "info");
    } catch (err) {
      toast(err instanceof Error ? err.message : String(err), "error");
    } finally {
      setBusy(false);
    }
  };
  const store = (index: number, command: number) => void send(DSHOT_COMMAND_TYPE.BLOCKING, index, [command, DSHOT_CMD.SAVE_SETTINGS]);
  const button = { variant: "secondary" as const, disabled: busy || isHardBlocked, title: isHardBlocked ? hardBlockMessage : undefined };
  const motors = [{ value: String(DSHOT_ALL_MOTORS), label: t("allMotors") }, ...Array.from({ length: 8 }, (_, i) => ({ value: String(i), label: t("motor", { n: i + 1 }) }))];
  return (
    <section className="flex flex-wrap items-center gap-2 border-t border-border-default pt-4">
      <Button {...button} icon={<Bell size={13} />} onClick={() => void send(DSHOT_COMMAND_TYPE.INLINE, DSHOT_ALL_MOTORS, [DSHOT_CMD.BEACON1])}>{t("beep")}</Button>
      <div className="ml-4 w-32"><Select ariaLabel={t("spinMotor")} options={motors} value={motor} onChange={setMotor} disabled={button.disabled} /></div>
      <Button {...button} onClick={() => store(Number(motor), DSHOT_CMD.SPIN_DIRECTION_NORMAL)}>{t("spinNormal")}</Button>
      <Button {...button} onClick={() => store(Number(motor), DSHOT_CMD.SPIN_DIRECTION_REVERSED)}>{t("spinReversed")}</Button>
      <span className="ml-4 text-xs text-text-secondary">{t("threeD")}</span>
      <Button {...button} onClick={() => store(DSHOT_ALL_MOTORS, DSHOT_CMD.THREED_MODE_ON)}>{t("on")}</Button>
      <Button {...button} onClick={() => store(DSHOT_ALL_MOTORS, DSHOT_CMD.THREED_MODE_OFF)}>{t("off")}</Button>
    </section>
  );
}
