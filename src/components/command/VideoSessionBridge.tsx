"use client";

/**
 * @module VideoSessionBridge
 * @description Shell-wide upkeep of the shared video session: it keeps the
 * clock offset of the drone whose video is shown, whichever surface shows it,
 * and tells the operator when a recording is interrupted, resumed or lost.
 * Renders null.
 *
 * @license GPL-3.0-only
 */

import { useEffect, useEffectEvent } from "react";
import { useTranslations } from "next-intl";

import { useToast } from "@/components/ui/toast";
import { useDroneClockOffset } from "@/hooks/use-drone-clock-offset";
import { setRecordingNotifier, type RecordingEvent } from "@/lib/video/webrtc/recording";

const STATUS = { interrupted: "warning", resumed: "info", failed: "error" } as const;

export function VideoSessionBridge() {
  useDroneClockOffset();

  const t = useTranslations("toast.recording");
  const { toast } = useToast();
  const announce = useEffectEvent((event: RecordingEvent) => toast(t(event), STATUS[event]));
  useEffect(() => setRecordingNotifier((event) => announce(event)), []);

  return null;
}
