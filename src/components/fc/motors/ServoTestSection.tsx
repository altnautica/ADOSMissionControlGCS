"use client";

import { useTranslations } from "next-intl";
import { useState, useEffect, useRef } from "react";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { useToast } from "@/components/ui/toast";
import { AlertTriangle } from "lucide-react";
import type { DroneProtocol } from "@/lib/protocol/types";
import { Slider } from "@/components/ui/slider";
import { ServoCommandCoalescer } from "./servo-command-coalescer";

const CENTRE_US = 1500;

interface ServoTestSectionProps {
  protocol: DroneProtocol | null;
  /** Hard-block flag — servo test is unsafe in flight. */
  isHardBlocked: boolean;
  hardBlockMessage: string;
  /** The outputs that may be driven, by the flight controller's own numbers. */
  outputs: readonly number[];
}

export function ServoTestSection({ protocol, isHardBlocked, hardBlockMessage, outputs }: ServoTestSectionProps) {
  const tr = useTranslations("fcPanels.servoTestSection");
  const t = useTranslations("fcToasts.motors");
  const { toast } = useToast();
  const [servoTestEnabled, setServoTestEnabled] = useState(false);
  /** Pulse asked for, by output number. */
  const [asked, setAsked] = useState<ReadonlyMap<number, number>>(new Map());

  useEffect(() => {
    if (isHardBlocked) setServoTestEnabled(false);
  }, [isHardBlocked]);

  // One drag sends many commands; a refusal of the first is news, the rest is not.
  const refusalTold = useRef(false);
  const newMove = () => { refusalTold.current = false; };

  const senderRef = useRef<ServoCommandCoalescer | null>(null);
  useEffect(() => {
    if (!protocol) return;
    const sender = new ServoCommandCoalescer(
      (output, pwm) => protocol.setServo(output, pwm),
      (output, reason) => {
        if (refusalTold.current) return;
        refusalTold.current = true;
        toast(t("servoRefused", { n: output, reason: reason || t("motorTestNoReason") }), "error");
      },
    );
    senderRef.current = sender;
    return () => {
      sender.dispose();
      if (senderRef.current === sender) senderRef.current = null;
    };
  }, [protocol, toast, t]);

  return (
    <Card title={tr("servoTest")} className="h-auto">
      <p className="mb-2 flex gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
        <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
        {tr("servoTestSendsLivePWM")}
      </p>
      <p className="mb-2 text-xs text-text-tertiary">{tr(outputs.length > 0 ? "onlyFreeOutputs" : "noFreeOutputs")}</p>
      {outputs.length > 0 && (
        <Toggle label={tr("enableServoTestSafetyMaster")} checked={servoTestEnabled} onChange={setServoTestEnabled} disabled={isHardBlocked} />
      )}
      {isHardBlocked && <p className="mt-2 text-xs text-status-warning">{hardBlockMessage}</p>}
      {servoTestEnabled && outputs.map((n) => (
        <div key={n} className="flex items-center gap-3" onPointerDown={newMove} onKeyDown={(e) => { if (!e.repeat) newMove(); }}>
          <span className="w-5 text-right font-mono text-xs text-text-secondary">{n}</span>
          <Slider
            label={tr("servoN", { n })}
            min={1000}
            max={2000}
            value={asked.get(n) ?? CENTRE_US}
            onChange={(us) => {
              setAsked((prev) => new Map(prev).set(n, us));
              senderRef.current?.request(n, us);
            }}
          />
          <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-text-primary">{asked.get(n) ?? CENTRE_US} µs</span>
        </div>
      ))}
    </Card>
  );
}
