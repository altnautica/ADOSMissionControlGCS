/**
 * @module use-fc-sessions
 * @description Mounts the flight-controller session supervisor and tells the
 * operator about the direct links it dials again. Mounted once, by the shell.
 * @license GPL-3.0-only
 */

"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/ui/toast";
import { startFcSessions, stopRedialling, type DirectLinkNotice } from "@/lib/fc/session";

export function useFcSessions(): void {
  const { toast } = useToast();
  const t = useTranslations("fleet.reconnecting");
  // Read through a ref: a locale change must not restart the supervisor.
  const notifyRef = useRef<(notice: DirectLinkNotice) => void>(() => {});
  useEffect(() => {
    notifyRef.current = ({ type, id, name }) => {
      if (type === "reconnected") toast(t("reconnected", { name }), "success");
      else if (type === "needsOperator") toast(t("bleLost", { name }), "warning");
      else {
        toast(t("disconnectedReconnecting", { name }), "warning", {
          action: { label: t("stop"), onClick: () => stopRedialling(id) },
        });
      }
    };
  }, [toast, t]);

  useEffect(() => startFcSessions((notice) => notifyRef.current(notice)), []);
}
