"use client";

/**
 * @module FcSessionBridge
 * @description Mounts the flight-controller links: the supervisor that keeps a
 * session open to every vehicle this GCS reaches (`lib/fc/session`), and the
 * connect on load. Renders nothing.
 * @license GPL-3.0-only
 */

import { useAutoConnect } from "@/hooks/use-auto-connect";
import { useFcSessions } from "@/hooks/use-fc-sessions";

export function FcSessionBridge() {
  useFcSessions();
  useAutoConnect();
  return null;
}
