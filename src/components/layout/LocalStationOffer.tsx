"use client";

/**
 * @module layout/LocalStationOffer
 * @description Offers to connect to the ground station on this very computer.
 * Asked once when Mission Control starts, only where asking is free: a plain
 * http page served from this computer, or the desktop app. Nothing answering is
 * the usual case and says nothing. Accepting opens the ordinary Add-a-node
 * dialog on that station; a dismissed station is not offered again.
 * @license GPL-3.0-only
 */

import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Laptop } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useDemoMode } from "@/hooks/use-demo-mode";
import { LOCAL_GROUND_STATION_URL, shouldAutoProbeLocal } from "@/lib/agent/local-station";
import { probeAgent } from "@/lib/agent/local-pair/probe";
import { isPageSecure } from "@/lib/nodes/target-reach";
import { isElectron } from "@/lib/utils";
import { useLocalNodesStore } from "@/stores/local-nodes-store";
import { usePairDialogStore } from "@/stores/pair-dialog-store";
import { useSettingsStore } from "@/stores/settings-store";
import { ShellBanner } from "./ShellBanner";

/** A station on this computer answers at once or not at all. */
const PROBE_TIMEOUT_MS = 2500;
const DISMISSED_KEY = "localStationOffer.dismissed";

function dismissedStation(): string | null {
  try {
    return window.localStorage.getItem(DISMISSED_KEY);
  } catch {
    // Storage is blocked: the offer comes back with the next start.
    return null;
  }
}

export function LocalStationOffer() {
  const t = useTranslations("shell.localStation");
  const demo = useDemoMode();
  const hydrated = useSettingsStore((s) => s._hasHydrated);
  const nodes = useLocalNodesStore((s) => s.nodes);
  const [station, setStation] = useState<{ deviceId: string; name: string } | null>(null);

  const mayAsk = hydrated && !demo;
  useEffect(() => {
    if (!mayAsk || !shouldAutoProbeLocal() || (isPageSecure() && !isElectron())) return;
    const leave = new AbortController();
    probeAgent(LOCAL_GROUND_STATION_URL, AbortSignal.any([leave.signal, AbortSignal.timeout(PROBE_TIMEOUT_MS)])).then(
      ({ deviceId, name, profile }) => {
        if (leave.signal.aborted || profile !== "ground-station" || dismissedStation() === deviceId) return;
        setStation({ deviceId, name });
      },
      () => undefined,
    );
    return () => leave.abort();
  }, [mayAsk]);

  if (!station || demo || nodes.some((n) => n.deviceId === station.deviceId)) return null;

  const dismiss = () => {
    setStation(null);
    try {
      window.localStorage.setItem(DISMISSED_KEY, station.deviceId);
    } catch {
      // Storage is blocked: dismissed for this page only.
    }
  };

  return (
    <ShellBanner
      tone="info"
      icon={<Laptop size={14} />}
      testId="local-station-offer"
      onDismiss={dismiss}
      dismissLabel={t("dismiss")}
      actions={
        <Button size="sm" onClick={() => usePairDialogStore.getState().openDialog(LOCAL_GROUND_STATION_URL)}>
          {t("connect")}
        </Button>
      }
    >
      {t("found", { name: station.name })}
    </ShellBanner>
  );
}
