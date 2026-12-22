"use client";

import { useTranslations } from "next-intl";
import { useState, useEffect, useRef } from "react";
import { Card } from "@/components/ui/card";
import { Toggle } from "@/components/ui/toggle";
import { AlertTriangle } from "lucide-react";
import type { DroneProtocol } from "@/lib/protocol/types";
import { Slider } from "@/components/ui/slider";
import { ServoCommandCoalescer } from "./servo-command-coalescer";

const OUTPUT_COUNT = 16;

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
  const [servoTestEnabled, setServoTestEnabled] = useState(false);
  const [servoTestValues, setServoTestValues] = useState<number[]>(
    () => Array.from({ length: OUTPUT_COUNT }, () => 1500),
  );

  useEffect(() => {
    if (isHardBlocked) setServoTestEnabled(false);
  }, [isHardBlocked]);

  const senderRef = useRef<ServoCommandCoalescer | null>(null);
  useEffect(() => {
    if (!protocol) return;
    const sender = new ServoCommandCoalescer((output, pwm) => protocol.setServo(output, pwm));
    senderRef.current = sender;
    return () => {
      sender.dispose();
      if (senderRef.current === sender) senderRef.current = null;
    };
  }, [protocol]);

  return (
    <Card title={tr("servoTest")} className="h-auto">
      <p className="mb-2 flex gap-2 rounded-md bg-status-warning/10 px-3 py-2 text-xs text-status-warning">
        <AlertTriangle size={14} className="mt-px shrink-0" aria-hidden />
        {tr("servoTestSendsLivePWM")}
      </p>
      <Toggle label={tr("enableServoTestSafetyMaster")} checked={servoTestEnabled} onChange={setServoTestEnabled} disabled={isHardBlocked} />
      {isHardBlocked && <p className="mt-2 text-xs text-status-warning">{hardBlockMessage}</p>}
      {servoTestEnabled && outputs.map((n) => (
        <div key={n} className="flex items-center gap-3">
          <span className="w-5 text-right font-mono text-xs text-text-secondary">{n}</span>
          <Slider
            label={tr("servoN", { n })}
            min={1000}
            max={2000}
            value={servoTestValues[n - 1] ?? 1500}
            onChange={(us) => {
              setServoTestValues((prev) => prev.with(n - 1, us));
              senderRef.current?.request(n, us);
            }}
          />
          <span className="w-16 shrink-0 text-right font-mono text-xs tabular-nums text-text-primary">{servoTestValues[n - 1]} µs</span>
        </div>
      ))}
    </Card>
  );
}
