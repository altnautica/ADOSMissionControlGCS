"use client";

/**
 * @module CellularSection
 * @description 4G modem card with Configure button. Shows the configured
 * legs (enabled, APN, data cap) and whatever connectivity the agent reports
 * (state, signal, operator, interface, IP); a leg the agent has not probed
 * reads as a dash rather than as a value. A data-usage bar appears once
 * the data-cap tracker reports usage against a configured cap. The configure
 * modal lives in the parent.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Meter } from "@/components/ui/meter";
import { StatRow } from "@/components/ui/stat";
import type { ModemView } from "@/lib/api/ground-station/types";
import { dataCapFromModem } from "@/stores/ground-station/uplink-ws";

interface Props {
  modem: ModemView | null;
  onConfigure: () => void;
}

export function CellularSection({ modem, onConfigure }: Props) {
  const tk = useTranslations("hardware.cellularSection");
  const dataCap = dataCapFromModem(modem);
  return (
    <Card
      className="@container"
      title={tk("title")}
      help={tk("capsApplyTo4GOnly")}
      state={modem ? "ready" : "loading"}
      trailing={
        <Button variant="secondary" size="sm" onClick={onConfigure} disabled={!modem}>
          {tk("configure")}
        </Button>
      }
    >
      {modem && (
        <div className="flex flex-col gap-3">
          <div className="grid gap-x-6 @min-[420px]:grid-cols-2">
            <StatRow label={tk("enabled")} value={modem.enabled ? tk("yes") : tk("no")} />
            <StatRow label={tk("state")} value={modem.state} />
            <StatRow
              label={tk("signal")}
              value={modem.signal_quality}
              unit="%"
            />
            <StatRow label={tk("operator")} value={modem.operator} />
            <StatRow label="APN" value={modem.apn} />
            <StatRow label={tk("interface")} value={modem.iface} />
            <StatRow label="IP" value={modem.ip} />
            <StatRow
              label={tk("dataCap")}
              value={modem.cap_mb !== null ? `${modem.cap_mb} MB` : tk("noCap")}
            />
          </div>

          {dataCap && dataCap.cap_mb > 0 ? (
            <Meter
              label={tk("dataUsage")}
              value={(dataCap.used_mb / dataCap.cap_mb) * 100}
              warn={80}
              crit={95}
              detail={tk("usedOf", {
                used: (dataCap.used_mb / 1024).toFixed(2),
                cap: (dataCap.cap_mb / 1024).toFixed(2),
              })}
            />
          ) : null}
        </div>
      )}
    </Card>
  );
}
