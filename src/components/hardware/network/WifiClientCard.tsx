"use client";

/**
 * @module WifiClientCard
 * @description The ground station's Wi-Fi client link on the network page:
 * signal, address and gateway, with scan and leave.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { StatRow } from "@/components/ui/stat";
import type { WifiClientStatus } from "@/lib/api/ground-station/types";

interface Props {
  wifiClient: WifiClientStatus | undefined;
  onScan: () => void;
  onLeave: () => void;
}

export function WifiClientCard({ wifiClient, onScan, onLeave }: Props) {
  const tk = useTranslations("hardware.wifiSection");
  return (
    <Card
      className="@container"
      title={tk("wifiClient")}
      trailing={
        <>
          {wifiClient?.connected && (
            <Button variant="ghost" size="sm" onClick={onLeave}>
              {tk("leave")}
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={onScan}>
            {tk("scanNetworks")}
          </Button>
        </>
      }
    >
      {!wifiClient?.available ? (
        <div className="text-xs text-text-tertiary">{tk("wifiClientNotAvailableOn")}</div>
      ) : wifiClient.connected ? (
        <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
          <StatRow label="SSID" value={wifiClient.ssid} />
          {/* The node reports link quality, 0 to 100, not a level in dBm. */}
          <StatRow label={tk("signal")} value={wifiClient.signal} unit="%" />
          <StatRow label="IP" value={wifiClient.ip} />
          <StatRow label={tk("gateway")} value={wifiClient.gateway} />
        </div>
      ) : (
        <div className="text-xs text-text-tertiary">{tk("notConnectedToAnyNetwork")}</div>
      )}
    </Card>
  );
}
