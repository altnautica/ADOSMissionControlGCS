"use client";

/**
 * @module app/popout
 * @description One drone's video in a window of its own. `AppShell` draws no
 * navigation around it and opens no vehicle links for it.
 * @license GPL-3.0-only
 */

import { useParams } from "next/navigation";
import { VideoPopout } from "@/components/video/VideoPopout";

export default function PopoutPage() {
  const { deviceId } = useParams<{ deviceId: string }>();
  return <VideoPopout deviceId={decodeURIComponent(deviceId)} />;
}
