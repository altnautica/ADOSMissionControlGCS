"use client";

/**
 * @module DistributedRxPanel
 * @description The distributed-receive half of a mesh node: a relay shows
 * what it forwards and to whom; a receiver shows its pairing window, the
 * combined stream and the relays feeding it. Shown only for those two roles.
 * @license GPL-3.0-only
 */

import { useTranslations } from "next-intl";
import { Card } from "@/components/ui/card";
import { CardPairs } from "@/components/command/nodes/CardPairs";
import { useGroundStationStore } from "@/stores/ground-station-store";
import { RelayCard } from "./RelayCard";
import { ReceiverCard } from "./ReceiverCard";
import { PairingStatusCard } from "./PairingStatusCard";
import { CombinedStreamStats } from "./CombinedStreamStats";

export function DistributedRxPanel({ role }: { role: "relay" | "receiver" }) {
  const t = useTranslations("hardware.distributedRx");
  const error = useGroundStationStore((s) => s.distributedRx.error);
  const relays = useGroundStationStore((s) => s.distributedRx.receiverRelays);
  return (
    <>
      {error && (
        <p role="alert" className="text-xs text-status-error">
          {error}
        </p>
      )}
      <CardPairs>
        {role === "relay" ? (
          <ReceiverCard />
        ) : (
          <>
            <PairingStatusCard />
            <CombinedStreamStats />
            <Card
              title={relays === null ? t("relays") : `${t("relays")} (${relays.length})`}
              state={relays === null ? "stale" : relays.length === 0 ? "empty" : "ready"}
              emptyText={t("noRelays")}
              bodyClassName="gap-2"
            >
              {relays === null ? (
                <p className="text-xs text-text-tertiary">{t("staleSnapshot")}</p>
              ) : (
                relays.map((relay) => <RelayCard key={relay.mac} relay={relay} />)
              )}
            </Card>
          </>
        )}
      </CardPairs>
    </>
  );
}
